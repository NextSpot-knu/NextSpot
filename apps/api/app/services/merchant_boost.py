"""머천트 랭킹 연동(2단계) — 데이터 레이어 오버레이.

배경: score.py(가중치·산식)와 packages/shared-types 는 이 스코프에서 절대 수정하지 않는다
(정본 불변). 사장님이 발행한 셀프 타임세일/좌석 상태 방송을 추천 랭킹에 반영하려면,
score.py 가 이미 읽고 있는 입력값(facility["coupon_rate"], 라우터가 넘기는 '현재 혼잡')을
스코어링 '이전'에 실측·최신값으로 바꿔치기하면 된다 — 이 모듈이 그 오버레이 레이어다.
(merchant.py 도입 당시 주석: "랭킹 연동은 미구현 2단계" — 이 파일이 그 2단계다.)

제공하는 오버레이 2종(apply_merchant_boosts 가 한 번에 적용):
  1) 타임세일: merchant_timesales 에서 지금 활성인 행을 시설 id 목록으로 **한 번의 쿼리**로 조회해
     facility_id→최댓값 rate 맵을 만들고, effective = max(coupon_rate or 0, timesale rate) 로
     facility["coupon_rate"] 를 교체한다. score.py 의 coupon_term(=min(1, coupon_rate/CAP))이
     자동으로 타임세일을 반영한다(score.py 무변경). 타임세일이 알려진 쿠폰율보다 클 때만
     facility["timesale_rate"] 를 배지 표기용으로 별도로 남긴다.
  2) 좌석 상태: features.seat_status={level, updated_at} 이 30분 이내로 신선하면, 사장님이 방금
     확인한 실측 혼잡으로 라우터의 '현재 혼잡' 을 대체한다. 매핑: low=0.15, mid=0.5, full=0.9.
     30분을 넘긴 값은 오래된 방송으로 사용자를 오도할 수 있어 무시한다. 오버레이 값은
     facility["_merchant_congestion_override"](내부 전용 키 — 응답 직전에 각 라우터가 벗겨낸다)에
     싣고, 프런트 배지용으로 facility["seat_status_fresh"]={level, minutes_ago} 를 별도 표기한다.

실패 원칙: 테이블 부재/쿼리 오류/잘못된 features 형태 등 어떤 예외도 추천 플로우 자체를
막아서는 안 된다 — 조용히 원본을 그대로 반환하고 warning 로그만 남긴다(무해 폴백).
"""
from datetime import datetime, timezone
import asyncio

import structlog

logger = structlog.get_logger()

# 좌석 상태 레벨 → 혼잡도(0~1) 매핑. merchant.py 좌석 방송 API 가 받는 값과 동일 집합을 소비한다.
SEAT_LEVEL_CONGESTION = {"low": 0.15, "mid": 0.5, "full": 0.9}

# 좌석 상태 신선도 기준(분) — 이보다 오래된 방송은 무시한다(오래된 값으로 오도 금지).
SEAT_STATUS_FRESH_MINUTES = 30

# 내부 전용 오버레이 키 — 응답 payload 로 나가기 전 각 호출측 라우터가 벗겨낸다.
CONGESTION_OVERRIDE_KEY = "_merchant_congestion_override"


async def apply_merchant_boosts(client, facilities: list[dict]) -> list[dict]:
    """타임세일·좌석 상태 오버레이를 한 번에 적용한 새 리스트를 반환한다.

    원본 dict/list 는 변경하지 않는다(얕은 복사 후 오버레이) — 호출측이 들고 있는
    all_facilities/candidates 원본 리스트가 공유 참조로 오염되는 것을 막기 위함이다.
    facilities 가 비어 있으면 그대로 반환(쿼리 스킵).
    """
    if not facilities:
        return facilities

    overlaid = [dict(f) for f in facilities]
    overlaid = await _apply_timesale_boost(client, overlaid)
    overlaid = _apply_seat_status_boost(overlaid)
    return overlaid


# in.(...) 한 조각에 실을 id 수. availability_service._AVAILABILITY_ID_CHUNK 와 같은 값이다
# (같은 PostgREST URL 길이 한계를 상대한다).
_TIMESALE_ID_CHUNK = 150
# PostgREST 단일 응답 행수 캡. id 없는 한 번 조회가 여기에 닿으면 잘렸을 수 있어 조각 방식으로 되돌아간다.
_TIMESALE_PAGE_CAP = 1000


async def _apply_timesale_boost(client, facilities: list[dict]) -> list[dict]:
    """활성 타임세일(now ∈ [starts_at, ends_at], canceled_at is null)을 한 번의 쿼리로 반영."""
    ids = [f["id"] for f in facilities if f.get("id")]
    if not ids:
        return facilities

    now_iso = datetime.now(timezone.utc).isoformat()

    # id 를 나눠 싣는다. PostgREST 의 in.(...) 는 URL 에 들어가므로 후보가 많으면 길이 한계에
    # 걸린다. 예전에는 한 번에 다 실었는데, 타입 필터가 먼저 걸리는 by-type 경로에서는 후보가
    # 수십 곳이라 드러나지 않았다. 메인 추천이 이 오버레이를 타게 되면서(타입 필터 없이 1km
    # bbox 전체) 후보가 수백 곳이 될 수 있고, 그때 요청이 실패하면 아래 except 가 삼켜
    # **부스트만 조용히 빠진다** — 장애로 보이지 않아서 더 나쁘다.
    # 조각 크기는 availability_service._AVAILABILITY_ID_CHUNK 와 같은 150 이다.
    chunks = [ids[i:i + _TIMESALE_ID_CHUNK] for i in range(0, len(ids), _TIMESALE_ID_CHUNK)]

    def _fetch(chunk: list[str]):
        return (
            client.table("merchant_timesales")
            .select("facility_id, rate, starts_at, ends_at, canceled_at")
            .in_("facility_id", chunk)
            .is_("canceled_at", "null")
            .lte("starts_at", now_iso)
            .gte("ends_at", now_iso)
            .execute()
        )

    def _fetch_all_active():
        # _fetch 와 같은 활성 조건·컬럼, id 목록(in_)만 없다.
        return (
            client.table("merchant_timesales")
            .select("facility_id, rate, starts_at, ends_at, canceled_at")
            .is_("canceled_at", "null")
            .lte("starts_at", now_iso)
            .gte("ends_at", now_iso)
            .execute()
        )

    rows: list[dict] | None = None
    if len(chunks) > 1:
        # 조각이 둘 이상이면(메인 추천 ≤391곳, 식당·카페 by-type) 순차 왕복 2~3번 대신 **id 목록 없이 한 번**
        # 지금 활성인 타임세일 전부를 받고 요청 id 로 거른다(활성 타임세일은 손에 꼽는다). in_ 은 순수 필터라
        # 아래 id 거르기가 정확히 대신하고, 최댓값 환산(엄격한 >)은 행 순서와 무관하다 — 결과가 같다.
        # 조각 하나(코스 후보 풀·관광지·쿠폰 발급)는 오늘의 쿼리 그대로 탄다.
        try:
            res = await asyncio.to_thread(_fetch_all_active)
        except Exception as e:
            # 조각 방식에서 한 조각이 실패했을 때와 같다 — 부스트 없이 원본 그대로.
            logger.warning("merchant_boost_timesale_fetch_failed", error=str(e), candidates=len(ids))
            return facilities
        data = res.data or []
        if len(data) >= _TIMESALE_PAGE_CAP:
            # PostgREST 응답 행수 캡에 닿았다 — 잘렸을 수 있으니 이번 호출만 조각 방식으로 되돌아간다(안전망).
            logger.warning("merchant_boost_timesale_single_query_capped", rows=len(data), candidates=len(ids))
        else:
            idset = {str(i) for i in ids}
            rows = [r for r in data if str(r.get("facility_id")) in idset]

    if rows is None:
        rows = []
        try:
            # 순차로 돈다. 동시 요청을 늘리면 Supabase 커넥션이 끊겨 503 이 나는 것을 이미 겪었다
            # (courses 간헐 실패, 2026-08-28). 조각이 몇 개 안 되므로 순차로 충분하다.
            for chunk in chunks:
                res = await asyncio.to_thread(_fetch, chunk)
                rows.extend(res.data or [])
        except Exception as e:
            # 테이블 미존재(마이그레이션 미적용)/네트워크 오류 등 — 무해 폴백(원본 그대로).
            logger.warning("merchant_boost_timesale_fetch_failed", error=str(e), candidates=len(ids))
            return facilities

    # facility_id → 활성 타임세일 중 최댓값 rate(동시 다건이면 가장 후한 할인만 의미 있음).
    max_rate_by_id: dict[str, float] = {}
    for row in rows:
        fid = row.get("facility_id")
        rate = row.get("rate")
        if fid is None or rate is None:
            continue
        try:
            rate = float(rate)
        except (TypeError, ValueError):
            continue
        if rate > max_rate_by_id.get(fid, 0.0):
            max_rate_by_id[fid] = rate

    if not max_rate_by_id:
        return facilities

    for f in facilities:
        ts_rate = max_rate_by_id.get(f.get("id"))
        if ts_rate is None:
            continue
        base_rate = float(f.get("coupon_rate") or 0.0)
        f["coupon_rate"] = max(base_rate, ts_rate)
        # 타임세일이 기본 쿠폰율보다 클 때만 배지 표기(기본율이 더 후하면 이미 반영돼 있어 무표기).
        if ts_rate > base_rate:
            f["timesale_rate"] = ts_rate
    return facilities


def _apply_seat_status_boost(facilities: list[dict]) -> list[dict]:
    """features.seat_status 가 30분 이내 신선하면 사장 확인 혼잡값으로 오버레이."""
    now = datetime.now(timezone.utc)
    for f in facilities:
        try:
            features = f.get("features") or {}
            if not isinstance(features, dict):
                continue
            seat_status = features.get("seat_status")
            if not isinstance(seat_status, dict):
                continue

            level = seat_status.get("level")
            updated_at_raw = seat_status.get("updated_at")
            if level not in SEAT_LEVEL_CONGESTION or not updated_at_raw:
                continue

            updated_at = datetime.fromisoformat(str(updated_at_raw).replace("Z", "+00:00"))
            if updated_at.tzinfo is None:
                updated_at = updated_at.replace(tzinfo=timezone.utc)
            minutes_ago = (now - updated_at).total_seconds() / 60.0

            # 미래 시각(시계 오차)이거나 30분 초과면 무시 — 오래된 방송으로 오도하지 않는다.
            if minutes_ago < 0 or minutes_ago > SEAT_STATUS_FRESH_MINUTES:
                continue

            f[CONGESTION_OVERRIDE_KEY] = SEAT_LEVEL_CONGESTION[level]
            f["seat_status_fresh"] = {
                "level": level,
                "minutes_ago": round(minutes_ago),
                "updated_at": updated_at.isoformat(),
            }
        except Exception as e:
            logger.warning("merchant_boost_seat_status_failed", facility_id=f.get("id"), error=str(e))
            continue
    return facilities
