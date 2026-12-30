"""내 쿠폰함(인센티브 지갑) 라우터 — SPOT w3 인센티브(facilities.coupon_rate)를 고객에게 노출.

배경: SPOT 점수는 이미 제휴 할인율(coupon_rate)을 w3 인센티브 항으로 소비하지만
(services/spot/score.py), 그 값이 고객에게는 보이지 않았다. 분산 추천을 '수락'하면 실제
쿠폰이 지갑에 발급된다(발급은 services/coupon_service.py). 이 라우터는 목록과 사용 처리만 맡는다.

- 인증: get_current_user(Supabase JWT) — 본인 쿠폰만 접근(IDOR 는 user_id = 토큰 주체로 강제).
- DB: service_role(supabase_admin) — user_coupons RLS 는 사용자에게 SELECT 만 허용하고
  발급(INSERT/UPDATE)은 이 신뢰 경로 전용이다(20260710130000_add_user_coupons.sql).
- 예외 원문은 서버 로그로만 남기고 클라이언트에는 일반 메시지를 준다.
"""
import asyncio
from datetime import datetime, timezone

import structlog
from fastapi import APIRouter, Depends, HTTPException

from app.core.region import PUBLIC_REGION, arun_region_scoped
from app.core.supabase import supabase_admin, get_current_user

logger = structlog.get_logger()
router = APIRouter(prefix="/api/v1/coupons", tags=["coupons"])


def _coupon_is_expired(row: dict, *, now: datetime | None = None) -> bool:
    """발급됐지만(사용 전) 만료시각이 지난 쿠폰인지 판정한다.

    - status=='used' 는 만료 대상이 아니다(이미 소진). expires_at 미설정/비정형이면 만료 아님(보수적).
    - 만료 판정은 애플리케이션 파생이며 DB status CHECK(issued/used)는 불변으로 둔다.
    """
    if row.get("status") == "used":
        return False
    exp = row.get("expires_at")
    if not exp:
        return False
    try:
        ts = datetime.fromisoformat(str(exp).replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return False
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    return ts < (now or datetime.now(timezone.utc))


# /mine 의 임베드 별칭(facility)의 region 칸 — 지역 필터를 거는 자리.
_FACILITY_REGION = "facility.region"


@router.get("/mine")
async def list_my_coupons(current_user: dict = Depends(get_current_user)):
    """현재 사용자의 쿠폰 목록 — 시설명/유형을 조인해 반환(발급 최신순)."""
    user_id = current_user["id"]

    def _read(with_region: bool) -> list[dict]:
        # 공개 지역(경주) 시설의 쿠폰만 — !inner 임베드의 region 칸에 지역을 건다(쿼리 안에서 거른다).
        # user_coupons.facility_id 는 NOT NULL + ON DELETE CASCADE 라 !inner 가 경주 행을 빼지 않는다.
        if with_region:
            query = supabase_admin.table("user_coupons").select("*, facility:facilities!inner(name, type)")
            query = query.eq(_FACILITY_REGION, PUBLIC_REGION)
        else:  # region 컬럼이 아직 없는 DB — 모든 시설이 경주다
            query = supabase_admin.table("user_coupons").select("*, facility:facilities(name, type)")
        return query.eq("user_id", user_id).order("issued_at", desc=True).execute().data or []

    try:
        rows = await arun_region_scoped(_read, region=PUBLIC_REGION)
    except Exception as e:
        logger.error("coupons_list_failed", user_id=user_id, error=str(e))
        raise HTTPException(status_code=500, detail="쿠폰 목록 조회에 실패했습니다.")

    coupons = []
    for row in rows:
        # 조인된 facility 는 dict/list 어느 형태로 와도 안전 추출(PostgREST 임베딩 편차 대비).
        f = row.get("facility")
        if isinstance(f, list):
            f = f[0] if f else None
        f = f if isinstance(f, dict) else {}
        # 만료는 애플리케이션 파생 — 발급됐지만 만료시각이 지난(미사용) 쿠폰은 'expired' 로 노출한다.
        status = "expired" if _coupon_is_expired(row) else row.get("status")
        coupons.append({
            "id": row.get("id"),
            "facility_id": row.get("facility_id"),
            "facility_name": f.get("name"),
            "facility_type": f.get("type"),
            "coupon_rate": row.get("coupon_rate"),
            "status": status,
            "issued_at": row.get("issued_at"),
            "expires_at": row.get("expires_at"),
            "used_at": row.get("used_at"),
        })
    return coupons


@router.post("/{coupon_id}/use")
async def use_coupon(coupon_id: str, current_user: dict = Depends(get_current_user)):
    """쿠폰 사용 처리 — 본인 소유의 'issued' 쿠폰을 'used'(used_at=now)로 전환한다.

    소유권(IDOR) 가드: 대상 쿠폰의 user_id 가 토큰 주체와 일치해야 한다.
    멱등: 이미 'used' 인 쿠폰은 상태를 바꾸지 않고 그대로 반환한다(중복 탭/재요청 안전).
    """
    user_id = current_user["id"]

    # 1) 대상 쿠폰 조회 + 소유권/상태 확인
    try:
        res = await asyncio.to_thread(
            supabase_admin.table("user_coupons").select("*").eq("id", coupon_id).limit(1).execute
        )
    except Exception as e:
        logger.error("coupon_use_fetch_failed", coupon_id=coupon_id, error=str(e))
        raise HTTPException(status_code=500, detail="쿠폰 조회에 실패했습니다.")

    if not res.data:
        raise HTTPException(status_code=404, detail="해당 쿠폰을 찾을 수 없습니다.")
    coupon = res.data[0]
    if coupon.get("user_id") != user_id:
        raise HTTPException(status_code=403, detail="본인 쿠폰만 사용할 수 있습니다.")
    if coupon.get("status") == "used":
        # 이미 사용됨 — 멱등 반환(에러 아님).
        return {"id": coupon.get("id"), "status": "used", "used_at": coupon.get("used_at")}

    # 1-1) 만료 쿠폰(발급됐지만 유효기간 경과)은 사용 거부(409). 상태는 DB 상 'issued' 그대로 둔다.
    if _coupon_is_expired(coupon):
        raise HTTPException(status_code=409, detail="만료된 쿠폰입니다.")

    # 2) 'issued' → 'used' 전환(user_id 조건으로 이중 방어). 두 기기가 동시에 누르면 먼저 온 쪽만 바꾼다.
    try:
        upd = await asyncio.to_thread(
            supabase_admin.table("user_coupons")
            .update({"status": "used", "used_at": datetime.now(timezone.utc).isoformat()})
            .eq("id", coupon_id)
            .eq("user_id", user_id)
            .eq("status", "issued")
            .execute
        )
        if not upd.data:  # 다른 기기가 먼저 썼다 — 그때 저장된 사용 시각을 그대로 돌려준다
            upd = await asyncio.to_thread(
                supabase_admin.table("user_coupons").select("*").eq("id", coupon_id).limit(1).execute
            )
    except Exception as e:
        logger.error("coupon_use_failed", coupon_id=coupon_id, user_id=user_id, error=str(e))
        raise HTTPException(status_code=500, detail="쿠폰 사용 처리에 실패했습니다.")

    if not upd.data:
        raise HTTPException(status_code=404, detail="해당 쿠폰을 찾을 수 없습니다.")
    row = upd.data[0]
    logger.info("coupon_used", coupon_id=coupon_id, user_id=user_id)
    return {"id": row.get("id"), "status": row.get("status"), "used_at": row.get("used_at")}
