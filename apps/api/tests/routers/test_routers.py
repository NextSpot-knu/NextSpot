# FastAPI 라우터 통합 테스트 — 실제 DB/네트워크 없이 라우터 계층(인증 가드·검증·직렬화)을 검증한다.
#  · 인증: get_current_user 는 dependency_overrides 로 대체(워커 경로),
#         관리자 가드(require_role(ROLE_ADMIN))는 실제 JWT 검증 경로(conftest 의 admin_headers)를 그대로 태운다.
#  · DB: 라우터 헬퍼(fetch_user 등)는 AsyncMock 으로, supabase 클라이언트는 체이닝을 흡수하는
#        FakeSupabase(canned 데이터) 로 대체 — PostgREST 호출이 전혀 발생하지 않는다.
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from tests.conftest import (
    ADMIN_USER_ID,  # noqa: F401 — 하위 테스트에서 참조
    admin_headers as conftest_admin_headers,
)
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import settings
from app.core.supabase import get_current_user
from app.services.preference_vector_service import preference_vector_service
from app.routers.recommendations import resolve_congestion_evidence
from app.routers.infrastructures import (
    _SIMULATE_INSERT_CHUNK,
    _SIMULATE_NORMAL_RATIO,
    _SIMULATE_RELAXED_RATIO,
    _exact_current_count,
)
from app.routers import reports
from app.services.spot.travel import WalkingRoute, calculate_haversine_distance

# --- 공통 상수 (경주 황리단길 좌표 기준 — 기존 서비스 테스트와 통일) ---
BASE_LAT, BASE_LNG = 35.8360, 129.2100
AUTH_USER_ID = "u-1"
BREAKDOWN_KEYS = (
    "preference", "wait_time", "travel_time", "incentive", "incentive_coupon", "incentive_relief",
    "original_wait_time",  # 분산 효과 집계용 스냅샷(원본 예상대기) — /admin/impact 가 소비
)


@pytest.mark.asyncio
async def test_measured_congestion_remains_visible_without_trained_model():
    log = {
        "level": 0.2,
        "source": "user_report",
        "evidence_tier": "corroborated",
        "is_stale": False,
        "timestamp": "2026-08-20T03:00:00+00:00",
    }
    with patch("app.routers.recommendations.get_model_info", return_value={"trained": False}):
        evidence = await resolve_congestion_evidence({"type": "cafe"}, log)
    assert evidence["source"] == "measured"
    assert evidence["level"] == pytest.approx(0.2)
    assert evidence["log_source"] == "user_report"
    assert evidence["evidence_tier"] == "corroborated"


def test_qualitative_reports_never_expose_estimated_headcount():
    """체감 단계는 보여주되 capacity 환산값을 실제 인원으로 내보내지 않는다."""
    assert _exact_current_count({"source": "user_report", "current_count": 40}) is None
    assert _exact_current_count({"source": "merchant_report", "current_count": 20}) is None
    assert _exact_current_count({"source": "event", "current_count": 30}) is None
    assert _exact_current_count({"source": "traffic_cctv", "current_count": 17}) == 17


def _admin_headers(sub: str | None = None) -> dict:
    # 관리자 판정은 JWT + users.role 이다(공유 토큰 가드는 폐지).
    # sub 를 넘기면 그 사용자의 역할로 평가된다 — 권한 없는 계정 테스트에 쓴다.
    return conftest_admin_headers(sub)


# --- 재사용 Fake: supabase 쿼리 빌더 체이닝(.select().eq().order().limit()...)을 전부 흡수 ---
class _FakeResult:
    def __init__(self, data):
        self.data = data


class FakeTable:
    """어떤 체이닝 메서드 호출이든 self 를 반환하고, execute() 에서 canned 데이터를 준다.

    예외가 둘 있다 — `.range()` 와 **1,000행 캡**은 흡수하지 않고 실제로 흉내 낸다.
    흡수해 버리면 이 페이크는 PostgREST 가 절대 하지 않는 일(단일 응답으로 전량 반환)을
    하게 되고, 그러면 **절단 결함이 있는 라우터도 테스트를 통과한다.** 실제로 그랬다:
    시설 1,200곳으로 도는 simulate-peak 테스트 두 건이 초록이었지만, 프로덕션(1,664곳)에서
    라우터가 실제로 받는 것은 1,000곳뿐이었다.
    """

    CAP = 1000  # PostgREST 단일 응답 상한 — 오류가 아니라 조용히 잘린 200 이 온다.

    def __init__(self, data):
        self._data = data
        self._range: tuple[int, int] | None = None

    def range(self, start, end):
        self._range = (start, end)
        return self

    def __getattr__(self, _name):
        def _chain(*_args, **_kwargs):
            return self

        return _chain

    def execute(self):
        rows = self._data
        if self._range is not None:
            start, end = self._range
            rows = rows[start : end + 1]
        return _FakeResult(rows[: self.CAP])


class FakeSupabase:
    """table(name) → 해당 테이블의 canned 데이터를 돌려주는 FakeTable."""

    def __init__(self, tables: dict):
        self._tables = tables

    def table(self, name: str) -> FakeTable:
        return FakeTable(self._tables.get(name, []))


# --- 클라이언트 픽스처 ---
@pytest.fixture
def client():
    # 인증 없는 원본 앱 클라이언트(가드 자체를 검증할 때 사용)
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth_client():
    # 워커(JWT) 인증 우회: get_current_user 를 고정 사용자로 대체
    app.dependency_overrides[get_current_user] = lambda: {
        "id": AUTH_USER_ID,
        "email": "tourist@example.com",
        "role": "authenticated",
    }
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.pop(get_current_user, None)


# --- 테스트 데이터 헬퍼 ---
# 추천·코스 라우터의 후보 자격 판정은 **도착 시각**에 의존한다:
#   · 도착 후 30분 안에 닫히면 제외(closing_soon)
#   · 심야(22:00~06:00 KST)에는 영업 미확인 식당·카페를 제외
# 실행 시각에 따라 결과가 달라지면 CI 가 간헐 실패한다(실측 2026-08-27 23:26 KST:
# 코스 3건이 빈 배열, 추천이 5개 대신 2~4개 — 실행마다 숫자가 달랐다).
# 그래서 라우터가 읽는 datetime.now 를 낮 시각으로 고정한다.
_FROZEN_UTC = datetime(2026, 8, 27, 3, 0, tzinfo=timezone.utc)  # = 12:00 KST


def _frozen_datetime():
    """now() 만 고정한 datetime 대체 클래스. timedelta·timezone 사용부는 그대로 동작한다."""

    class _Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return _FROZEN_UTC.astimezone(tz) if tz else _FROZEN_UTC.replace(tzinfo=None)

    return _Frozen


@pytest.fixture(autouse=True)
def _freeze_router_clock():
    """추천·코스 라우터의 now() 를 낮 12:00 KST 로 고정한다.

    이 파일의 테스트는 후보 자격 판정(closing_soon·심야 규칙)을 거치므로 실행 시각에 따라
    결과가 달라진다. 고정하지 않으면 CI 가 밤에만 깨진다.
    """
    frozen = _frozen_datetime()
    with patch("app.routers.courses.datetime", frozen),          patch("app.routers.recommendations.datetime", frozen):
        yield


def _facility(fid: str, ftype: str, lat_offset: float, coupon_rate: float = 0.0) -> dict:
    return {
        "id": fid,
        "name": f"시설-{fid}",
        "type": ftype,
        "latitude": BASE_LAT + lat_offset,
        "longitude": BASE_LNG,
        "capacity": 50,
        "features": {"average_processing_time": 10},
        "coupon_rate": coupon_rate,
        # 추천 테스트의 카페·식당은 영업이 확인된 후보라는 계약을 명시한다.
        # ⚠️ 이 표기만으로는 실행 시각 독립이 되지 않는다 — 어떤 24시간 표기를 써도
        #    '도착 후 30분 내 마감'(closing_soon) 규칙에 걸리는 구간이 반드시 생긴다
        #    (실측: 00:00~23:59 는 23:29~23:59 도착에서 closing_soon 이 되어 전부 탈락).
        #    그래서 시각 자체를 _frozen_now 로 고정한다. 아래 _FROZEN_UTC 참조.
        "operating_hours": {"open": "00:00~23:59, 23:58~00:01", "closed": "연중무휴"},
    }


def _cong(level: float, *, source: str = "seed", is_stale: bool = False) -> dict:
    """fetch_congestion_map / fetch_latest_congestion_for_all 의 로그 info 계약
    (CONGESTION_TRUST_SPEC — 로그 없는 시설은 맵에서 누락, 0.0 합성 금지)."""
    return {
        "level": level,
        "current_count": round(level * 50),
        "timestamp": "2026-07-18T00:00:00+00:00",
        "source": source,
        "is_stale": is_stale,
    }


USER_ROW = {"id": AUTH_USER_ID, "preferred_categories": ["cafe", "restaurant"]}
ORIGIN_ROW = _facility("orig-1", "restaurant", 0.0)
UNIT_VECTOR = [1.0 / (8 ** 0.5)] * 8  # 정규화된 8차원 선호 벡터


# =========================================================================
# 1. 헬스체크
# =========================================================================

def test_health_check(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert body["project"] == settings.PROJECT_NAME


def test_health_reports_the_deployed_commit_and_service(client, monkeypatch):
    """배포 확인(deploy-verify.yml)이 읽는 칸 — Render 기본 환경변수에서 커밋 앞 12자리와 서비스 이름. 없으면 null."""
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)
    monkeypatch.delenv("RENDER_SERVICE_NAME", raising=False)
    assert client.get("/health").json()["deploy"] == {"commit": None, "service": None}

    monkeypatch.setenv("RENDER_GIT_COMMIT", "3a6130064ae24b2c3c767d782a7025d65652e44a")
    monkeypatch.setenv("RENDER_SERVICE_NAME", "nextspot-t2ib")
    assert client.get("/health").json()["deploy"] == {"commit": "3a6130064ae2", "service": "nextspot-t2ib"}


# =========================================================================
# 2. 추천(POST /api/v1/recommendations) — 인증·IDOR 가드·행복 경로
# =========================================================================

def _reco_body(user_id: str = AUTH_USER_ID) -> dict:
    return {
        "user_id": user_id,
        "original_facility_id": "orig-1",
        "user_lat": BASE_LAT,
        "user_lng": BASE_LNG,
    }


def test_recommendations_requires_auth(client):
    # 인증 헤더 없음 → 401 (get_current_user 실경로)
    res = client.post("/api/v1/recommendations", json=_reco_body())
    assert res.status_code == 401


def test_recommendations_idor_guard(auth_client):
    # 본문 user_id ≠ 토큰 주체 → 403 (타인 선호벡터 조회/이력 INSERT 차단)
    res = auth_client.post("/api/v1/recommendations", json=_reco_body(user_id="someone-else"))
    assert res.status_code == 403


def test_recommendation_explain_uses_owned_snapshot(auth_client):
    recommendation_id = "11111111-1111-1111-1111-111111111111"
    row = {
        "id": recommendation_id,
        "user_id": AUTH_USER_ID,
        "recommendation_snapshot": {
            "facility_name": "첨성대", "spot_score": 0.91, "rank": 1,
            "breakdown": {"travel_time": 8, "wait_time": 3}, "tourapi_facts": {},
        },
    }
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"recommendations": [row]})), \
         patch("app.routers.recommendations.explain_snapshot", new=AsyncMock(return_value=("고정 설명", ["SPOT 근거 설명"], "disabled"))):
        res = auth_client.post(
            f"/api/v1/recommendations/{recommendation_id}/explain", json={"question": "why_first"}
        )
    assert res.status_code == 200
    assert res.json() == {"answer": "고정 설명", "source_labels": ["SPOT 근거 설명"], "llm_status": "disabled"}


def test_recommendation_explain_rejects_other_owner(auth_client):
    recommendation_id = "11111111-1111-1111-1111-111111111111"
    row = {"id": recommendation_id, "user_id": "other-user", "recommendation_snapshot": {}}
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"recommendations": [row]})):
        res = auth_client.post(
            f"/api/v1/recommendations/{recommendation_id}/explain", json={"question": "why_first"}
        )
    assert res.status_code == 403


def test_recommendation_explain_rejects_freeform_question(auth_client):
    recommendation_id = "11111111-1111-1111-1111-111111111111"
    res = auth_client.post(
        f"/api/v1/recommendations/{recommendation_id}/explain",
        json={"question": "새 점수로 순위를 바꿔줘"},
    )
    assert res.status_code == 422


def test_recommendations_happy_path(auth_client):
    # 반경 150m 이내 후보 6개(쿠폰 제휴 1개 포함) + 반경 밖 1개 → 상위 5개 추천
    near = [
        _facility("f-1", "cafe", 0.0002),
        _facility("f-2", "restaurant", 0.0004),
        _facility("f-3", "cafe", 0.0006, coupon_rate=0.2),  # 20% 제휴 → 쿠폰강도 만점
        _facility("f-4", "attraction", 0.0008),
        _facility("f-5", "cafe", 0.0010),
        _facility("f-6", "restaurant", 0.0012),
    ]
    far = [_facility("f-far", "cafe", 0.01)]  # 약 1.1km — 150m 컷오프에서 제외돼야 함
    congestion_map = {f["id"]: _cong(0.1 * (i + 1)) for i, f in enumerate(near)}

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=[ORIGIN_ROW] + near + far)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value=congestion_map)), \
         patch("app.routers.recommendations.get_model_info", return_value={"trained": True}), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))), \
         patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
        res = auth_client.post("/api/v1/recommendations", json=_reco_body())

    assert res.status_code == 200
    items = res.json()
    # 후보 6개 중 상위 5개만 응답(반경 밖 f-far 는 후보에서 제외)
    assert len(items) == 5
    assert all(item["total_candidates"] == 6 for item in items)
    assert all(item["facility"]["id"] != "f-far" for item in items)

    # 점수 내림차순 정렬 + rank 1..5 연속
    scores = [item["spot_score"] for item in items]
    assert scores == sorted(scores, reverse=True)
    assert [item["rank"] for item in items] == [1, 2, 3, 4, 5]

    for item in items:
        # 인센티브 성분(incentive_coupon/incentive_relief) 포함한 breakdown 구조 검증
        for key in BREAKDOWN_KEYS:
            assert key in item["breakdown"]
        # 후보 eligibility는 150m 직선 반경이고, 응답 distance_m은 OSM 실제 보행로라
        # 도로 형태에 따라 200m도 넘을 수 있다. 선정 반경 자체를 좌표로 검증한다.
        facility = item["facility"]
        straight_distance = calculate_haversine_distance(
            BASE_LAT, BASE_LNG, facility["latitude"], facility["longitude"]
        )
        assert straight_distance <= 150.0
        assert item["distance_m"] >= straight_distance
        assert item["reason"] == "사유"
        assert item["reason_source"] == "template"
        assert item["recommendation_id"] == "rec-1"  # _persist 가 INSERT 결과 id 를 매핑
        # 혼잡 단계는 표시하지만 정성/seed 로그의 환산 인원은 실제 잔여석으로 노출하지 않는다.
        fid = item["facility"]["id"]
        assert item["congestion_source"] == "measured"
        assert item["congestion_level"] == pytest.approx(congestion_map[fid]["level"])
        assert item["congestion_log_source"] == "seed"
        assert item["congestion_is_stale"] is False
        assert item["facility"]["current_count"] is None


def test_discovery_recommendations_keep_reference_but_limit_alternative_type(auth_client):
    candidates = [
        _facility("cafe-1", "cafe", 0.0002),
        _facility("attraction-1", "attraction", 0.0003),
        _facility("culture-1", "culture", 0.0004),
    ]
    candidates[0]["features"]["category"] = "한옥 카페"
    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=[ORIGIN_ROW] + candidates)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))):
        body = {
            **_reco_body(),
            "candidate_types": ["cafe"],
            "discovery_theme": "hanok_cafe",
            "preference_intent": "한옥 감성 카페 디저트",
        }
        response = auth_client.post("/api/v1/recommendations", json=body)

    assert response.status_code == 200
    items = response.json()
    assert [item["facility"]["id"] for item in items] == ["cafe-1"]
    assert items[0]["facility"]["type"] == "cafe"


def test_discovery_recommendations_reject_unknown_theme(auth_client):
    response = auth_client.post("/api/v1/recommendations", json={
        **_reco_body(), "candidate_types": ["cafe"], "discovery_theme": "made_up"
    })
    assert response.status_code == 422


def test_recommendations_no_log_untrained_model_reports_none(auth_client):
    # 혼잡 로그 0건 + 모델 미학습(0.5 평탄 폴백): 0.0/0.5 를 실측·예측처럼 팔지 않는다 —
    # congestion_source='none', current_count=None, 사유에 혼잡 수치(%) 없음(CONGESTION_TRUST_SPEC).
    near = [_facility("f-1", "cafe", 0.0002), _facility("f-2", "restaurant", 0.0004)]

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=[ORIGIN_ROW] + near)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
         patch("app.routers.recommendations.predict_congestion_detailed", return_value=(0.5, "default")), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
        res = auth_client.post("/api/v1/recommendations", json=_reco_body())

    assert res.status_code == 200
    items = res.json()
    assert len(items) == 2
    for item in items:
        assert item["congestion_source"] == "none"
        assert item["congestion_level"] is None
        assert item["congestion_log_source"] is None
        assert item["facility"]["current_count"] is None  # '잔여석=정원 전체' 합성 금지


def test_recommendations_no_log_trained_model_reports_predicted(auth_client):
    # 혼잡 로그 0건 + 모델이 실제로 학습됨: AI 예측으로 정직 표시 —
    # congestion_source='predicted', 예측값 동봉, current_count=None, 사유에 'AI 예측' 명시.
    near = [_facility("f-1", "cafe", 0.0002)]

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=[ORIGIN_ROW] + near)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
         patch("app.routers.recommendations.predict_congestion_detailed", return_value=(0.42, "registry")), \
         patch("app.routers.recommendations.get_model_info", return_value={"trained": True}), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
        res = auth_client.post("/api/v1/recommendations", json=_reco_body())

    assert res.status_code == 200
    items = res.json()
    assert len(items) == 1
    item = items[0]
    assert item["congestion_source"] == "predicted"
    assert item["congestion_level"] == pytest.approx(0.42)
    assert item["facility"]["current_count"] is None
    assert "AI 예측" in item["reason"]
    assert "예상 혼잡도 42%" in item["reason"]


# --- 2-1. 사장님 오버레이(머천트 랭킹 연동)가 메인 추천에도 걸리는지 -------------------
# 배경: apply_merchant_boosts 호출부가 by-type/코스/쿠폰 발급 3곳에만 있어서, 사장님이 건
# 타임세일이 **메인 분산 추천(POST /recommendations) 랭킹에는 전혀 반영되지 않았다**.
# 아래 두 테스트가 그 회귀를 잠근다 — 오버레이가 '점수 계산 전에' 걸려야만 통과한다.


def _timesale_row(facility_id: str, rate: float) -> dict:
    """merchant_timesales 의 활성 세일 1행.

    활성 판정(now ∈ [starts_at, ends_at] · canceled_at is null)은 PostgREST 필터로 나가고
    FakeSupabase 는 그 체이닝을 전부 흡수하므로, 여기서는 facility_id·rate 만 의미가 있다.
    """
    return {
        "facility_id": facility_id,
        "rate": rate,
        "starts_at": "2026-08-27T00:00:00+00:00",
        "ends_at": "2026-08-28T00:00:00+00:00",
        "canceled_at": None,
    }


def _run_main_reco(auth_client, facilities: list[dict], tables: dict, congestion_map: dict) -> dict:
    """메인 추천을 1회 호출하고 시설 id → 응답 항목 맵을 돌려준다."""
    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=[ORIGIN_ROW] + facilities)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value=congestion_map)), \
         patch("app.routers.recommendations.get_model_info", return_value={"trained": True}), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))), \
         patch("app.routers.recommendations.supabase_client", new=FakeSupabase(tables)):
        res = auth_client.post("/api/v1/recommendations", json=_reco_body())
    assert res.status_code == 200
    return {item["facility"]["id"]: item for item in res.json()}


def test_main_recommendations_apply_active_timesale_boost(auth_client):
    """활성 타임세일이 메인 추천의 점수·응답 쿠폰율에 반영된다(같은 후보로 유/무 2회 비교).

    쿠폰율은 score.py 의 인센티브 항 입력이므로, 오버레이가 스코어링 **전에** 걸려야만
    spot_score 가 올라간다. 점수 계산 뒤에 얹으면 coupon_rate 표기만 바뀌고 점수는 그대로다.
    """
    near = [_facility("c-1", "cafe", 0.0002), _facility("c-2", "cafe", 0.0004)]
    congestion_map = {f["id"]: _cong(0.2) for f in near}
    recommendations_table = {"recommendations": [{"id": "rec-1"}]}

    baseline = _run_main_reco(
        auth_client, near, {**recommendations_table, "merchant_timesales": []}, congestion_map
    )
    boosted = _run_main_reco(
        auth_client, near,
        {**recommendations_table, "merchant_timesales": [_timesale_row("c-2", 0.25)]},
        congestion_map,
    )

    assert set(baseline) == set(boosted) == {"c-1", "c-2"}
    # 세일을 건 시설만 유효 쿠폰율이 갈아끼워지고 배지용 timesale_rate 가 붙는다.
    assert baseline["c-2"]["facility"]["coupon_rate"] == pytest.approx(0.0)
    assert boosted["c-2"]["facility"]["coupon_rate"] == pytest.approx(0.25)
    assert boosted["c-2"]["facility"]["timesale_rate"] == pytest.approx(0.25)
    # 점수에 실제로 반영된다(= 스코어링 전에 얹혔다).
    assert boosted["c-2"]["spot_score"] > baseline["c-2"]["spot_score"]
    assert boosted["c-2"]["breakdown"]["incentive_coupon"] > baseline["c-2"]["breakdown"]["incentive_coupon"]
    # 세일 없는 이웃은 점수·쿠폰율 모두 그대로 — 오버레이가 후보 전체를 물들이지 않는다.
    assert boosted["c-1"]["spot_score"] == pytest.approx(baseline["c-1"]["spot_score"])
    assert "timesale_rate" not in boosted["c-1"]["facility"]
    # 랭킹까지 뒤집힌다: c-2 는 c-1 보다 멀지만(거리 항 손해) 25% 세일이 그 손해를 넘어선다.
    # baseline 에서는 가까운 c-1 이 1위였다 — 즉 이 뒤집힘 자체가 '세일이 랭킹에 반영됨'의 증거다.
    assert baseline["c-1"]["rank"] == 1
    assert boosted["c-2"]["rank"] == 1


def test_main_recommendations_use_fresh_seat_status_as_measured_congestion(auth_client):
    """30분 이내 좌석 상태 방송은 메인 추천에서도 '실측'으로 쓰이고, 내부 키는 새지 않는다.

    by-type 의 _score 와 동일한 근거 dict(source=measured / log_source=merchant_seat)를 만들어야
    두 추천 경로가 같은 혼잡 근거를 말한다. 내부 전용 오버레이 키는 응답에 노출되면 안 된다.
    """
    fresh = _facility("seat-1", "cafe", 0.0002)
    # merchant_boost 는 실제 시각으로 신선도를 재므로(라우터 시계 고정과 무관) 실시간 기준 5분 전.
    fresh["features"] = {
        **fresh["features"],
        "seat_status": {
            "level": "full",
            "updated_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
        },
    }
    plain = _facility("seat-2", "cafe", 0.0004)

    items = _run_main_reco(
        auth_client, [fresh, plain],
        {"recommendations": [{"id": "rec-1"}], "merchant_timesales": []},
        {},  # 혼잡 로그 0건 — 오버레이가 없으면 congestion_source='none' 이 된다
    )

    assert items["seat-1"]["congestion_source"] == "measured"
    assert items["seat-1"]["congestion_log_source"] == "merchant_seat"
    assert items["seat-1"]["congestion_level"] == pytest.approx(0.9)  # full
    assert items["seat-1"]["congestion_is_stale"] is False
    assert items["seat-1"]["facility"]["seat_status_fresh"]["level"] == "full"
    # 방송이 없는 이웃은 종전대로 '근거 없음'
    assert items["seat-2"]["congestion_source"] == "none"
    # 내부 전용 오버레이 키는 응답 payload 에 실리지 않는다.
    assert all("_merchant_congestion_override" not in item["facility"] for item in items.values())


# =========================================================================
# 3. 타입별 추천(POST /api/v1/recommendations/by-type)
# =========================================================================

def test_recommend_by_type_happy_path(auth_client):
    cafes = [
        _facility("c-1", "cafe", 0.0002),
        _facility("c-2", "cafe", 0.0004, coupon_rate=0.1),
        _facility("c-3", "cafe", 0.0006),
        _facility("c-4", "cafe", 0.0008),
    ]
    others = [_facility("r-1", "restaurant", 0.0003), _facility("a-1", "attraction", 0.0005)]
    congestion_map = {f["id"]: _cong(0.2) for f in cafes}

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes + others)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value=congestion_map)), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))):
        res = auth_client.post("/api/v1/recommendations/by-type", json={
            "user_id": AUTH_USER_ID,
            "facility_type": "cafe",
            "user_lat": BASE_LAT,
            "user_lng": BASE_LNG,
        })

    assert res.status_code == 200
    items = res.json()
    assert len(items) == 4  # cafe 후보 전부(기본 limit 5 이내)
    # 요청한 타입만 + DB 저장 실패 시 명시적 추적 불가 ID
    assert all(item["facility"]["type"] == "cafe" for item in items)
    assert all(item["recommendation_id"] == "mock-rec-id" for item in items)
    scores = [item["spot_score"] for item in items]
    assert scores == sorted(scores, reverse=True)
    assert [item["rank"] for item in items] == [1, 2, 3, 4]


def test_recommend_by_type_assumed_time_reopens_night_empty_state(auth_client):
    """데모 '가정 시각' 시뮬레이터: 심야에도 낮 시각을 가정하면 빈 상태가 다시 채워진다.

    심야(22:30 KST)엔 낮에만 영업하는 카페가 '도착 시 마감'으로 전부 걸러져 빈 목록이 된다.
    assumed_at(가정 낮 시각)을 주면 그 시각 기준으로 영업여부를 판정해 다시 채워지고,
    잘못된 값은 무시하고 종전과 동일하게(500 없이) 동작해야 한다.
    """
    day_only = {"open": "09:00~18:00"}  # 낮에만 영업 — 심야 도착이면 closed_confirmed
    cafes = [
        {**_facility("day-a", "cafe", 0.0004), "operating_hours": day_only},
        {**_facility("day-b", "cafe", 0.0006), "operating_hours": day_only},
    ]

    class _Night(datetime):
        @classmethod
        def now(cls, tz=None):
            base = datetime(2026, 8, 27, 13, 30, tzinfo=timezone.utc)  # = 22:30 KST(심야)
            return base.astimezone(tz) if tz else base.replace(tzinfo=None)

    def _run(body_extra: dict):
        with patch("app.routers.recommendations.datetime", _Night), \
             patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
             patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes)), \
             patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
             patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
             patch("app.routers.recommendations.generate_reason_with_source",
                   new=AsyncMock(return_value=("사유", "template"))), \
             patch("app.routers.recommendations.supabase_client",
                   new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
            return auth_client.post("/api/v1/recommendations/by-type", json={
                "user_id": AUTH_USER_ID, "facility_type": "cafe",
                "user_lat": BASE_LAT, "user_lng": BASE_LNG, **body_extra,
            })

    # 1) 가정 시각 없음 → 심야라 낮 영업 카페가 전부 '도착 시 마감'으로 걸러져 빈 목록.
    empty = _run({})
    assert empty.status_code == 200
    assert empty.json() == []

    # 2) 잘못된 assumed_at → 무시하고 종전과 동일(여전히 빈 목록). 500/422 없이 200.
    bad = _run({"assumed_at": "not-a-datetime"})
    assert bad.status_code == 200
    assert bad.json() == []

    # 3) 가정 낮 시각(11:00 KST) → 그 시각 기준 영업여부로 다시 채워지고 도착 상태 open_expected.
    filled = _run({"assumed_at": "2026-08-27T02:00:00+00:00"})
    assert filled.status_code == 200
    items = filled.json()
    assert {it["facility"]["id"] for it in items} == {"day-a", "day-b"}
    assert all(it["open_status_at_arrival"] == "open_expected" for it in items)


def test_recommend_by_type_predicted_baseline_moves_with_assumed_time(auth_client):
    """가정 시각을 바꾸면 카드 혼잡도 함께 바뀐다(기능이 죽은 것처럼 보이던 버그의 회귀 방지).

    실측 로그도 학습 모델도 추정도 없는 카페 후보다. 예전에는 이 자리가 늘 congestion_source
    ='none' 이라, 심사위원이 가정 시각을 바꿔 순위가 움직여도 카드 혼잡은 그대로였다. 이제는
    업종 예측 기준선이 'predicted'(화면 '예측' 라벨)로 얹히고, 그 값이 가정 시각(KST 시각·요일)에
    따라 실제로 달라진다. 실측/모델/추정이 있으면 여전히 그것들이 이긴다(우선순위 보존).

    conftest 는 이 예측 기준선을 기본으로 꺼 두므로(다른 테스트의 'none' 계약 보호), 이 테스트는
    실제 함수로 되돌려 패치한 뒤 두 가정 시각으로 각각 호출한다.
    """
    from app.services.spot.industry_baseline import (
        get_predicted_baseline_congestion as real_predicted_baseline,
    )

    cafes = [_facility("c-1", "cafe", 0.0002)]

    def _run(assumed_at: str):
        with patch("app.routers.recommendations.get_predicted_baseline_congestion",
                   new=real_predicted_baseline), \
             patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
             patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes)), \
             patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
             patch("app.routers.recommendations.get_model_info", return_value={"trained": False}), \
             patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
             patch("app.routers.recommendations.generate_reason_with_source",
                   new=AsyncMock(return_value=("사유", "template"))), \
             patch("app.routers.recommendations.supabase_client",
                   new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
            res = auth_client.post("/api/v1/recommendations/by-type", json={
                "user_id": AUTH_USER_ID, "facility_type": "cafe",
                "user_lat": BASE_LAT, "user_lng": BASE_LNG, "assumed_at": assumed_at,
            })
        assert res.status_code == 200, res.text
        items = res.json()
        assert len(items) == 1
        return items[0]

    # 같은 요일(2026-08-27 목)에 이른 아침(08:00 KST, 카페 한산) vs 오후 피크(15:00 KST).
    quiet = _run("2026-08-27T08:00:00+09:00")
    peak = _run("2026-08-27T15:00:00+09:00")

    # 정직 표기: 실측이 아니라 예측이다.
    assert quiet["congestion_source"] == "predicted"
    assert peak["congestion_source"] == "predicted"
    assert quiet["congestion_level"] is not None and peak["congestion_level"] is not None
    # 핵심: 가정 시각이 바뀌면 카드 혼잡도 실제로 달라진다(한산 < 피크).
    assert quiet["congestion_level"] < peak["congestion_level"]
    # 예측은 '지금' 을 말할 자격이 있어 카드가 '예측 · 지금' 으로 그린다(마지막 관측이 아니다).
    assert peak["congestion_is_current"] is True
    # 예측은 인원수를 지어내지 않는다.
    assert peak["facility"]["current_count"] is None
    # 순위 근거는 여전히 무근거(degraded) — 예측 기준선은 카드 표시 전용이고 점수에 들어가지 않는다.
    assert peak["scoring_mode"] == "degraded_rules"


def test_recommend_by_type_returns_persisted_uuid_not_synthetic_id(auth_client):
    # by-type 브라우즈는 노출을 recommendations 에 INSERT 하고 **실제 UUID** 를 돌려준다.
    # 이 계약이 무너져 다시 합성 id("bytype-…")를 돌려주면, 브라우즈 랭킹에서 수락한 추천이
    # /feedback 에서 404 로 막혀 쿠폰 발급·선호 학습이 통째로 죽는다.
    # (라우터·서비스 주석이 단언하는 내용 = 이 테스트. 주석만으로는 다시 썩는다.)
    persisted_id = "11111111-2222-4333-8444-555555555555"
    cafes = [_facility("c-1", "cafe", 0.0002), _facility("c-2", "cafe", 0.0004)]

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes)), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))), \
         patch("app.routers.recommendations.supabase_client",
               new=FakeSupabase({"recommendations": [{"id": persisted_id}]})):
        res = auth_client.post("/api/v1/recommendations/by-type", json={
            "user_id": AUTH_USER_ID,
            "facility_type": "cafe",
            "user_lat": BASE_LAT,
            "user_lng": BASE_LNG,
        })

    assert res.status_code == 200
    items = res.json()
    assert items, "by-type 후보가 비면 계약을 검증할 수 없다"
    assert all(item["recommendation_id"] == persisted_id for item in items)
    assert not any(item["recommendation_id"].startswith("bytype-") for item in items)


def test_no_source_file_generates_synthetic_bytype_ids():
    # 위 계약의 반대편: 저장소 어디에도 'bytype-' 를 만드는(또는 특별취급하는) 코드가 없어야 한다.
    # 이 전제가 깨진 채로 남아 있던 주석들이 "브라우즈 수락은 쿠폰 경로가 아니다"라는 거짓 서술을
    # 낳았다(2026-09 감사) — 사실이 바뀌면 여기서 먼저 걸린다.
    app_dir = Path(__file__).resolve().parents[2] / "app"
    offenders = [
        str(path.relative_to(app_dir))
        for path in app_dir.rglob("*.py")
        if "bytype" in path.read_text(encoding="utf-8")
    ]
    assert offenders == [], f"'bytype-' 서술/생성이 남아 있다: {offenders}"


def test_recommend_by_type_never_falls_back_outside_walk_limit(auth_client):
    cafes = [_facility("inside", "cafe", 0.0002), _facility("outside", "cafe", 0.0004)]
    fetch_all = AsyncMock(return_value=cafes)
    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities", new=fetch_all), \
         patch("app.routers.recommendations.get_walking_routes", new=AsyncMock(return_value=[
             WalkingRoute(4.0, 260.0, "estimated"), WalkingRoute(6.0, 400.0, "estimated"),
         ])), \
         patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))):
        res = auth_client.post("/api/v1/recommendations/by-type", json={
            "user_id": AUTH_USER_ID, "facility_type": "cafe", "user_lat": BASE_LAT, "user_lng": BASE_LNG,
            "context": {"max_walk_minutes": 5},
        })

    assert res.status_code == 200
    assert [item["facility"]["id"] for item in res.json()] == ["inside"]
    assert fetch_all.await_count == 1


def test_recommend_by_type_fills_from_weaker_tier_only_below_the_limit(auth_client):
    """영업 근거 등급 채움(P1-4) — 요청이 청하고(fill_weaker_tiers) 확인 등급이 limit 보다 적을 때만 다음 등급에서
    채우고, 정렬은 등급이 먼저다.

    예전에는 가장 강한 등급만 남겨, 영업시간이 확인된 곳이 하나라도 있으면 영업시간이 빈 곳이 통째로 빠졌다
    (모두가 같은 소수 가게로 몰렸다). 'weaker' 는 가장 가까워 점수로만 줄 세우면 1위인 곳이다 — 그래도 확인된
    두 곳 뒤에 서야 하고, 자기 등급('영업 확인 필요')을 달고 나와야 한다. 플래그가 없으면(배포된 구 번들 — 응답을
    점수로 다시 줄 세운다) 종전처럼 확인 등급만 돌려준다.
    """
    cafes = [
        _facility("verified-a", "cafe", 0.0002),
        _facility("verified-b", "cafe", 0.0004),
        _facility("weaker", "cafe", 0.0006),
    ]
    tier_by_id = {"verified-a": 0, "verified-b": 0, "weaker": 2}

    def _run(limit: int, fill: bool | None):
        body = {
            "user_id": AUTH_USER_ID,
            "facility_type": "cafe",
            "user_lat": BASE_LAT,
            "user_lng": BASE_LNG,
            "limit": limit,
        }
        if fill is not None:
            body["fill_weaker_tiers"] = fill
        with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
             patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes)), \
             patch("app.routers.recommendations.get_walking_routes", new=AsyncMock(return_value=[
                 WalkingRoute(2.0, 130.0, "osm_pedestrian"),
                 WalkingRoute(3.0, 195.0, "osm_pedestrian"),
                 WalkingRoute(1.0, 65.0, "osm_pedestrian"),
             ])), \
             patch(
                 "app.routers.recommendations.recommendation_eligibility_tier",
                 side_effect=lambda facility, _arrival, _source: tier_by_id[facility["id"]],
             ), \
             patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value={})), \
             patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
             patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=("사유", "template"))):
            response = auth_client.post("/api/v1/recommendations/by-type", json=body)
        assert response.status_code == 200
        return response.json()

    # 확인 등급 2곳 < limit 3, 채움을 청함 → 모자란 한 자리를 다음 등급에서 채운다.
    filled = _run(3, True)
    assert [item["facility"]["id"] for item in filled] == ["verified-a", "verified-b", "weaker"]
    assert [item["rank"] for item in filled] == [1, 2, 3]
    assert [item["eligibility_tier"] for item in filled] == [
        "verified_open_route", "verified_open_route", "hours_confirmation_required_route",
    ]
    assert [item["information_confidence"] for item in filled] == ["verified", "verified", "unknown"]
    # 등급이 점수보다 먼저다: 더 가까운 'weaker' 가 점수는 높아도 확인된 곳을 앞지르지 못한다.
    # 같은 등급 안에서는 종전처럼 점수 순이다.
    assert filled[2]["spot_score"] > filled[1]["spot_score"]
    assert filled[0]["spot_score"] >= filled[1]["spot_score"]

    # 확인 등급만으로 limit 을 채우면 다음 등급은 데려오지 않는다(종전과 같다).
    exact = _run(2, True)
    assert [item["facility"]["id"] for item in exact] == ["verified-a", "verified-b"]
    assert all(item["eligibility_tier"] == "verified_open_route" for item in exact)

    # 플래그가 없거나 false 면(구 번들) limit 이 남아도 채우지 않는다 — 종전 그대로 확인 등급만.
    for fill in (None, False):
        legacy = _run(3, fill)
        assert [item["facility"]["id"] for item in legacy] == ["verified-a", "verified-b"]
        assert all(item["eligibility_tier"] == "verified_open_route" for item in legacy)


def test_solar_state_never_changes_candidates_scores_or_rank(auth_client):
    cafes = [
        _facility("solar-a", "cafe", 0.0002),
        _facility("solar-b", "cafe", 0.0004, coupon_rate=0.1),
        _facility("solar-c", "cafe", 0.0006),
    ]
    congestion_map = {facility["id"]: _cong(0.2) for facility in cafes}
    request = {
        "user_id": AUTH_USER_ID,
        "facility_type": "cafe",
        "user_lat": BASE_LAT,
        "user_lng": BASE_LNG,
    }

    def run(reason_result):
        with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
             patch("app.routers.recommendations.fetch_all_facilities", new=AsyncMock(return_value=cafes)), \
             patch("app.routers.recommendations.fetch_congestion_map", new=AsyncMock(return_value=congestion_map)), \
             patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
             patch("app.routers.recommendations.generate_reason_with_source", new=AsyncMock(return_value=reason_result)):
            response = auth_client.post("/api/v1/recommendations/by-type", json=request)
        assert response.status_code == 200
        return response.json()

    disabled = run(("결정적 템플릿", "template"))
    enabled = run(("Solar가 다듬은 문장", "llm"))
    timeout = run(("타임아웃 폴백", "template"))

    def ranking(items):
        return [(item["facility"]["id"], item["spot_score"], item["rank"]) for item in items]

    assert ranking(disabled) == ranking(enabled) == ranking(timeout)
    assert [item["reason_source"] for item in disabled] == ["template"] * 3
    assert [item["reason_source"] for item in enabled] == ["llm"] * 3
    assert [item["reason_source"] for item in timeout] == ["template"] * 3


# =========================================================================
# 4. 피드백(POST /api/v1/feedback) — 소유권 가드·입력 검증·액션별 학습 계약
# =========================================================================

REC_ID = "99999999-9999-4999-8999-999999999999"
FEEDBACK_FACILITY = _facility("f-1", "cafe", 0.0002)


def _rec_row(user_id: str = AUTH_USER_ID) -> dict:
    return {
        "id": REC_ID,
        "user_id": user_id,
        "recommended_facility_id": FEEDBACK_FACILITY["id"],
        "recommended_facility": FEEDBACK_FACILITY,
    }


def _feedback_db(user_feedback: list[dict] | None = None, user_id: str = AUTH_USER_ID) -> FakeSupabase:
    return FakeSupabase({
        "recommendations": [_rec_row(user_id)],
        "user_feedback": user_feedback or [],
    })


def _decision_row(action: str, **overrides) -> dict:
    """이미 존재하는 결정 행(부분 UNIQUE 인덱스상 추천당 1개) — 멱등 경로 검증용."""
    row = {
        "id": "fb-existing",
        "user_id": AUTH_USER_ID,
        "recommendation_id": REC_ID,
        "action": action,
        "reason_status": "none",
        "learning_scope": "none",
        "learning_applied_at": None,
    }
    row.update(overrides)
    return row


def _post_feedback(client, action: str, db: FakeSupabase):
    with patch("app.routers.recommendations.supabase_client", new=db), \
         patch("app.routers.recommendations.issue_coupon_if_partner", new=AsyncMock(return_value={"coupon_issued": False})):
        return client.post("/api/v1/feedback", json={"recommendation_id": REC_ID, "action": action})


def test_feedback_ownership_guard(auth_client):
    # 타인 user_id 의 추천 기록에 피드백 → 403 (선호벡터 오염 차단)
    # recommendation_id 는 실제로 uuid 컬럼이므로 유효 UUID 를 쓴다(비-UUID 는 형식 가드로 404 처리).
    db = _feedback_db(user_id="other-user")
    res = _post_feedback(auth_client, "accepted_visit_intent", db)
    assert res.status_code == 403


@pytest.mark.parametrize(
    "bad_id",
    [
        "mock-rec-id",  # by-type INSERT 실패분의 명시적 강등 id — DB 행이 없다
        "bytype-f1000000-0000-0000-0000-000000000001",  # 구버전 프런트가 보관 중인 옛 합성 id
    ],
)
def test_feedback_non_uuid_recommendation_id_404(auth_client, bad_id):
    # 비-UUID recommendation_id 는 uuid 컬럼 캐스팅 500 대신 깔끔한 404.
    # (by-type 브라우즈는 이제 노출을 전부 저장하고 실제 UUID 를 돌려주므로 정상 흐름은
    #  이 가드에 걸리지 않는다 — 저장 실패분의 "mock-rec-id" 만 남는다.)
    res = auth_client.post(
        "/api/v1/feedback",
        json={"recommendation_id": bad_id, "action": "accepted_visit_intent"},
    )
    assert res.status_code == 404


def test_feedback_invalid_action_422(auth_client):
    # action 은 신규 어휘 Literal — 목록 밖 값은 라우터 진입 전 422
    res = auth_client.post("/api/v1/feedback", json={"recommendation_id": REC_ID, "action": "loved"})
    assert res.status_code == 422


@pytest.mark.parametrize("legacy_action", ["accepted", "ignored"])
def test_feedback_rejects_legacy_actions_422(auth_client, legacy_action):
    # legacy 어휘는 기존 행 보존용으로 DB CHECK 에만 남는다 — API 입력에서는 제외.
    res = auth_client.post("/api/v1/feedback", json={"recommendation_id": REC_ID, "action": legacy_action})
    assert res.status_code == 422


def test_feedback_action_literal_matches_service_vocabulary():
    # 라우터 Literal ↔ feedback_service.API_ACTIONS 패리티 — 한쪽만 바뀌면 즉시 실패한다.
    from typing import get_args

    from app.routers.recommendations import FeedbackRequest
    from app.services import feedback_service as fs

    literal = set(get_args(FeedbackRequest.model_fields["action"].annotation))
    assert literal == set(fs.API_ACTIONS)


def test_feedback_accepted_visit_intent_learns_and_issues_coupon(auth_client):
    db = _feedback_db()
    adjust = AsyncMock()
    coupon = AsyncMock(return_value={"coupon_issued": True})
    with patch("app.routers.recommendations.supabase_client", new=db), \
         patch("app.routers.recommendations.issue_coupon_if_partner", new=coupon), \
         patch.object(preference_vector_service, "adjust_user_vector_on_feedback", new=adjust):
        res = auth_client.post(
            "/api/v1/feedback", json={"recommendation_id": REC_ID, "action": "accepted_visit_intent"}
        )

    assert res.status_code == 200
    assert res.json()["updated_vector"] is True
    # 실제 방문 수락만 쿠폰을 현물화하고, 벡터는 강화(+10%) 방향으로 움직인다.
    coupon.assert_awaited_once()
    assert adjust.await_count == 1
    assert adjust.await_args.kwargs["action"] == "accepted"


def test_feedback_decision_is_idempotent(auth_client):
    # 같은 추천·같은 액션 재요청: 결정 행이 이미 있으면 재학습하지 않는다(중복 학습 금지).
    db = _feedback_db([_decision_row("accepted_visit_intent", learning_applied_at="2026-07-15T00:00:00+00:00")])
    adjust = AsyncMock()
    with patch.object(preference_vector_service, "adjust_user_vector_on_feedback", new=adjust):
        res = _post_feedback(auth_client, "accepted_visit_intent", db)

    assert res.status_code == 200
    assert res.json()["updated_vector"] is False
    adjust.assert_not_awaited()


def test_feedback_rejected_defers_learning_to_lab(auth_client):
    # 명시 거절은 pending 으로만 적재된다 — 왜 싫었는지 모르는 채로 취향을 깎지 않는다.
    db = _feedback_db()
    adjust = AsyncMock()
    with patch.object(preference_vector_service, "adjust_user_vector_on_feedback", new=adjust):
        res = _post_feedback(auth_client, "rejected", db)

    assert res.status_code == 200
    body = res.json()
    assert body["reason_status"] == "pending"
    assert body["updated_vector"] is False
    adjust.assert_not_awaited()


@pytest.mark.parametrize("action", ["skipped", "dismissed_batch", "unsaved"])
def test_feedback_non_learning_actions_never_touch_vector(auth_client, action):
    # '다음'/'다른 대안 보기'/저장 해제는 취향 표명이 아니다 — 기존 일괄 -5% 오학습의 진원지.
    db = _feedback_db()
    adjust = AsyncMock()
    with patch.object(preference_vector_service, "adjust_user_vector_on_feedback", new=adjust):
        res = _post_feedback(auth_client, action, db)

    assert res.status_code == 200
    assert res.json()["updated_vector"] is False
    adjust.assert_not_awaited()


@pytest.mark.parametrize("action", ["helpful", "not_helpful"])
def test_feedback_quality_signal_touches_nothing(auth_client, action):
    # 만족도는 품질 신호 전용 — 쿠폰·수락 지표·벡터 어느 것도 건드리지 않는다.
    db = _feedback_db()
    adjust = AsyncMock()
    coupon = AsyncMock(return_value={"coupon_issued": True})
    with patch("app.routers.recommendations.supabase_client", new=db), \
         patch("app.routers.recommendations.issue_coupon_if_partner", new=coupon), \
         patch.object(preference_vector_service, "adjust_user_vector_on_feedback", new=adjust):
        res = auth_client.post("/api/v1/feedback", json={"recommendation_id": REC_ID, "action": action})

    assert res.status_code == 200
    assert res.json()["updated_vector"] is False
    adjust.assert_not_awaited()
    coupon.assert_not_awaited()


# =========================================================================
# 5. 관리자 가드(require_role(ROLE_ADMIN)) — Supabase JWT + users.role 단일 경로
# =========================================================================

def test_admin_inquiries_no_header_401(client):
    res = client.get("/api/v1/admin/inquiries")
    assert res.status_code == 401


def test_admin_inquiries_plain_authorization_header_401(client):
    # 일반 Authorization 헤더 폴백은 제거됨 — 올바른 토큰이라도 401
    res = client.get(
        "/api/v1/admin/inquiries",
        headers={"Authorization": f"Bearer {settings.ADMIN_API_TOKEN}"},
    )
    assert res.status_code == 401


@pytest.mark.parametrize("method, path, body", [
    ("GET", "/api/v1/admin/inquiries", None),
    ("PUT", "/api/v1/admin/settings", {"notice_text": "x"}),
    ("DELETE", "/api/v1/admin/facilities/f1", None),
])
def test_admin_non_admin_account_403(client, method, path, body):
    """로그인은 됐지만 role 이 admin 이 아니면 403(401 이 아니다 — 인증 자체는 성공했다)."""
    res = client.request(
        method, path, json=body,
        headers=_admin_headers("00000000-0000-4000-8000-000000000000"),  # tourist
    )
    assert res.status_code == 403


def test_admin_inquiries_ok(client):
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"inquiries": []})):
        res = client.get("/api/v1/admin/inquiries", headers=_admin_headers())
    assert res.status_code == 200
    assert res.json() == []


def test_admin_simulate_peak_no_header_401(client):
    # infrastructures 라우터의 관리자 엔드포인트도 동일 가드로 보호된다
    res = client.post("/api/v1/admin/simulate-peak")
    assert res.status_code == 401


# --- 5-1. 피크타임 모의 발생(POST /api/v1/admin/simulate-peak) — 비율 배정·배치 INSERT ---
# 배경: 구간 배정이 절대 인덱스(idx<15 여유 / idx<30 보통 / 나머지 혼잡)였다. 시설이 40곳이던
# 시절엔 균형 잡힌 시연 그림이었지만 2026-09-03 실측 1,660곳에서는 1,630곳(98%)이 혼잡으로
# 찍혔다. 아래 테스트가 '시설 수가 늘어도 비율이 유지된다'를 잠근다.


class _RecordingAdminSupabase:
    """congestion_logs INSERT 를 청크 단위 그대로 기록하는 fake service_role 클라이언트."""

    def __init__(self):
        self.chunks: list[list[dict]] = []
        self._pending: list[dict] = []

    def table(self, name: str):
        assert name == "congestion_logs"  # simulate_peak 이 쓰는 유일한 쓰기 테이블
        return self

    def insert(self, rows):
        self._pending = list(rows)
        self.chunks.append(self._pending)
        return self

    def execute(self):
        # 라우터가 삽입 건수를 res.data 길이로 센다 — INSERT 반환 계약을 그대로 흉내 낸다.
        return _FakeResult(self._pending)


def _sim_facilities(count: int) -> list[dict]:
    return [{"id": f"sim-{i}", "name": f"시설-{i}", "type": "cafe", "capacity": 50} for i in range(count)]


def _sim_band(level: float) -> str:
    """혼잡 레벨을 구간 이름으로 되돌린다(세 구간의 값 범위는 서로 겹치지 않는다)."""
    if level <= 0.28:
        return "relaxed"   # 0.05 ~ 0.28
    if level <= 0.65:
        return "normal"    # 0.35 ~ 0.65
    return "crowded"       # 0.72 ~ 0.95


def _run_simulate_peak(client, facility_count: int) -> _RecordingAdminSupabase:
    admin_client = _RecordingAdminSupabase()
    with patch("app.routers.infrastructures.supabase_client", new=FakeSupabase({"facilities": _sim_facilities(facility_count)})), \
         patch("app.routers.infrastructures.supabase_admin", new=admin_client):
        res = client.post("/api/v1/admin/simulate-peak", headers=_admin_headers())
    assert res.status_code == 200
    return admin_client


def _band_counts(admin_client: _RecordingAdminSupabase) -> dict:
    counts = {"relaxed": 0, "normal": 0, "crowded": 0}
    for chunk in admin_client.chunks:
        for row in chunk:
            counts[_sim_band(row["congestion_level"])] += 1
    return counts


def test_simulate_peak_splits_bands_by_ratio_not_absolute_index(client):
    # 100곳 → 40/35/25. 옛 절대 인덱스였다면 15/15/70 이 됐다.
    counts = _band_counts(_run_simulate_peak(client, 100))
    assert counts == {"relaxed": 40, "normal": 35, "crowded": 25}


def test_simulate_peak_keeps_ratio_as_facility_count_grows(client):
    # 시설이 12배로 늘어도 비율은 그대로다(= 혼잡이 전체를 삼키지 않는다).
    total = 1200
    counts = _band_counts(_run_simulate_peak(client, total))
    assert counts["relaxed"] == int(total * _SIMULATE_RELAXED_RATIO)
    assert counts["normal"] == int(total * _SIMULATE_NORMAL_RATIO)
    assert counts["crowded"] == total - counts["relaxed"] - counts["normal"]
    # 혼잡 비중이 사실상 전부였던 회귀를 직접 잠근다(옛 코드에서는 1,170/1,200 = 97.5%).
    assert counts["crowded"] / total == pytest.approx(0.25, abs=0.01)


def test_simulate_peak_inserts_in_large_batches(client):
    # 1,200행이 10행씩이면 순차 120 왕복이다. Render 무료 인스턴스에서 그 왕복이 비용의 전부라
    # 굵은 배치로 묶는다 — 청크당 상한은 지키되(_SIMULATE_INSERT_CHUNK) 왕복은 3회로 준다.
    admin_client = _run_simulate_peak(client, 1200)
    assert len(admin_client.chunks) == 3
    assert [len(chunk) for chunk in admin_client.chunks] == [500, 500, 200]
    assert all(len(chunk) <= _SIMULATE_INSERT_CHUNK for chunk in admin_client.chunks)


def test_simulate_peak_survives_tiny_facility_count(client):
    # 시연용 소규모 환경(시설 3곳)에서도 인덱스가 깨지지 않고 세 구간이 하나씩 나온다.
    assert _band_counts(_run_simulate_peak(client, 3)) == {"relaxed": 1, "normal": 1, "crowded": 1}
    # 1곳뿐이어도 500 에러가 아니라 로그 1건이 나간다(경계식이 음수/역전되지 않는다).
    single = _run_simulate_peak(client, 1)
    assert sum(len(chunk) for chunk in single.chunks) == 1


# =========================================================================
# 6. 관리자 시설 CRUD — 입력 검증
# =========================================================================

def test_admin_facility_create_invalid_type_422(client):
    res = client.post(
        "/api/v1/admin/facilities",
        headers=_admin_headers(),
        json={"name": "새 시설", "type": "factory", "capacity": 10, "latitude": BASE_LAT, "longitude": BASE_LNG},
    )
    assert res.status_code == 422


def test_admin_facility_update_no_fields_422(client):
    res = client.patch("/api/v1/admin/facilities/f-1", headers=_admin_headers(), json={})
    assert res.status_code == 422


def test_admin_facility_update_coupon_rate_out_of_range_422(client):
    # coupon_rate 는 DB CHECK 와 동일한 0~1 범위 — 초과 값은 라우터 진입 전 422
    res = client.patch(
        "/api/v1/admin/facilities/f-1", headers=_admin_headers(), json={"coupon_rate": 1.5}
    )
    assert res.status_code == 422


def test_admin_facility_update_coupon_rate_ok(client):
    # 개입 폐루프: 쿠폰 정책 패널이 coupon_rate 만 단독 PATCH 한다(0.0 도 유효한 '제휴 해제').
    updated = {"id": "f-1", "name": "시설-f-1", "coupon_rate": 0.15}
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"facilities": [updated]})):
        res = client.patch(
            "/api/v1/admin/facilities/f-1", headers=_admin_headers(), json={"coupon_rate": 0.15}
        )
    assert res.status_code == 200
    assert res.json()["coupon_rate"] == 0.15


# =========================================================================
# 6-1. 관리자 수동 혼잡도 설정(POST /api/v1/admin/facilities/{id}/congestion)
# =========================================================================

def test_admin_congestion_override_no_header_401(client):
    # 관리자 가드(require_role(ROLE_ADMIN)) — 인증 헤더 없으면 401
    res = client.post("/api/v1/admin/facilities/f-1/congestion", json={"level": 0.8})
    assert res.status_code == 401


def test_admin_congestion_override_invalid_level_422(client):
    # level 은 DB CHECK 와 동일한 0~1 범위 — 초과 값은 라우터 진입 전 422
    res = client.post(
        "/api/v1/admin/facilities/f-1/congestion", headers=_admin_headers(), json={"level": 1.5}
    )
    assert res.status_code == 422


def test_admin_congestion_override_facility_404(client):
    # 존재하지 않는 시설 → 404 (유령 로그/FK 위반 방지)
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"facilities": []})):
        res = client.post(
            "/api/v1/admin/facilities/ghost/congestion", headers=_admin_headers(), json={"level": 0.8}
        )
    assert res.status_code == 404


def test_admin_congestion_override_happy_path(client):
    # capacity(50)×level(0.8)=40 으로 congestion_logs 1행 기록 후 그 행 반환.
    # ⚠️ FakeSupabase 는 체이닝 인자를 버리므로 이 테스트가 보는 것은 **canned 응답을 되비춘
    #    값**이지 라우터가 실제로 쓴 payload 가 아니다. 무엇을 썼는지는 아래
    #    test_admin_congestion_override_is_not_training_ground_truth 가 기록형 페이크로 본다.
    facility = _facility("f-1", "cafe", 0.0002)  # capacity=50
    inserted = {
        "id": "log-1",
        "facility_id": "f-1",
        "congestion_level": 0.8,
        "current_count": 40,
        "source": "admin_override",
        "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch(
        "app.routers.admin.supabase_admin",
        new=FakeSupabase({"facilities": [facility], "congestion_logs": [inserted]}),
    ):
        res = client.post(
            "/api/v1/admin/facilities/f-1/congestion", headers=_admin_headers(), json={"level": 0.8}
        )
    assert res.status_code == 200
    body = res.json()
    assert body["congestion_level"] == 0.8
    assert body["current_count"] == 40
    assert body["source"] == "admin_override"  # 응답은 삽입 행을 그대로 돌려준다


# --- 관리자 오버라이드가 학습 정답으로 들어가지 않는지 --------------------------------
class _RecordingSupabase:
    """insert 페이로드를 붙잡아 두는 페이크.

    공용 FakeSupabase 는 체이닝 인자를 전부 버리기 때문에 '무엇을 썼는지' 를 볼 수 없다
    (그래서 기존 해피패스 테스트는 페이크가 돌려준 canned 행만 검사한다). 이 테스트가 지키려는
    계약이 바로 그 payload 라서 여기서만 기록형 페이크를 쓴다.
    """

    def __init__(self, facility: dict):
        self._facility = facility
        self.inserted: list[dict] = []

    def table(self, name: str):
        return _RecordingTable(self, name)


class _RecordingTable:
    def __init__(self, parent: "_RecordingSupabase", name: str):
        self._parent = parent
        self._name = name
        self._payload = None

    def __getattr__(self, _name):
        def _chain(*_args, **_kwargs):
            return self

        return _chain

    def insert(self, payload):
        self._payload = payload
        self._parent.inserted.append(payload)
        return self

    def execute(self):
        if self._payload is not None:
            return _FakeResult([{**self._payload, "id": "log-1"}])
        return _FakeResult([self._parent._facility] if self._name == "facilities" else [])


def test_admin_congestion_override_is_not_training_ground_truth(client):
    """관리자가 슬라이더로 넣은 값은 **측정이 아니다** — 모델 학습 정답이 되면 안 된다.

    apps/api/scripts/train.py 의 collect_rows 는 evidence_tier ∈ TRUSTED_TIERS 인 행을 그대로
    학습 데이터로 넣는다. 예전에는 이 오버라이드가 verified 라, 관리자가 데모나 보정으로
    슬라이더를 한 번 움직일 때마다 측정된 적 없는 숫자가 정답으로 들어가는 구조였다.

    TRUSTED_TIERS 를 직접 참조하는 이유: 라우터가 되돌아가도, 누가 TRUSTED_TIERS 를 넓혀도
    같은 한 줄이 잡아낸다. 두 파일이 따로 놀면 이 계약은 소리 없이 깨진다.
    """
    from scripts.train import TRUSTED_TIERS

    fake = _RecordingSupabase(_facility("f-1", "cafe", 0.0002))
    with patch("app.routers.admin.supabase_admin", new=fake):
        res = client.post(
            "/api/v1/admin/facilities/f-1/congestion", headers=_admin_headers(), json={"level": 0.8}
        )
    assert res.status_code == 200, res.text
    assert len(fake.inserted) == 1, "congestion_logs 에 정확히 한 행을 써야 한다"
    payload = fake.inserted[0]
    assert payload["source"] == "admin_override", (
        "관리자 개입이 'event'(운영 검증 소스)와 같은 이름으로 남으면 로그에서 골라낼 수 없다"
    )
    assert payload["evidence_tier"] == "single_report", payload
    assert payload["evidence_tier"] not in TRUSTED_TIERS, (
        "관리자 수동 개입이 모델 학습 정답으로 들어간다 — train.py collect_rows 참조"
    )
    # 표시에는 그대로 반영돼야 한다(synthetic 이면 지도·추천의 '지금 혼잡' 후보에서 빠진다).
    assert payload["evidence_tier"] != "synthetic"


# =========================================================================
# 7. 관리자 시스템 설정(PUT /api/v1/admin/settings)
# =========================================================================

SETTINGS_BODY = {
    "maintenance_mode": False,
    "notice_text": "점검 없음",
    "congestion_threshold": 70,
    "coldstart_weight": 50,
}


def test_admin_settings_put_ok(client):
    updated_row = {"id": 1, **SETTINGS_BODY}
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"system_settings": [updated_row]})):
        res = client.put("/api/v1/admin/settings", headers=_admin_headers(), json=SETTINGS_BODY)
    assert res.status_code == 200
    assert res.json()["congestion_threshold"] == 70


def test_admin_settings_put_404_when_no_row(client):
    # UPDATE 가 0행이면 404 (마이그레이션 미적용 환경 안내)
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"system_settings": []})):
        res = client.put("/api/v1/admin/settings", headers=_admin_headers(), json=SETTINGS_BODY)
    assert res.status_code == 404


# =========================================================================
# 7-1. 분산 효과 집계(GET /api/v1/admin/impact) — 절감 대기시간 산식
# =========================================================================

def test_admin_impact_no_header_401(client):
    res = client.get("/api/v1/admin/impact")
    assert res.status_code == 401


def test_admin_impact_invalid_since_422(client):
    res = client.get("/api/v1/admin/impact?since=not-a-date", headers=_admin_headers())
    assert res.status_code == 422


def test_admin_impact_aggregation(client):
    # 재배치 3건(수락 · 원본 ≠ 목적지 · 도착 확인 — 2026-10-31 정의):
    # 실측(original_wait_time) 1건 + 레거시 근사(incentive_relief×15분) 1건 + 데이터 없음 1건
    accepted_rows = [
        {"id": "r-1", "accepted": True, "original_facility_id": "f-hot", "recommended_facility_id": "f-alt-1",
         "created_at": "2026-07-09T01:00:00+00:00",
         "score_breakdown": {"original_wait_time": 20.0, "wait_time": 5.0}},   # 절감 15.0분(실측)
        {"id": "r-2", "accepted": True, "original_facility_id": "f-hot", "recommended_facility_id": "f-alt-2",
         "created_at": "2026-07-09T02:00:00+00:00",
         "score_breakdown": {"incentive_relief": 0.4, "wait_time": 3.0}},      # 절감 0.4×15=6.0분(근사)
        {"id": "r-3", "accepted": True, "original_facility_id": "f-hot", "recommended_facility_id": "f-alt-3",
         "created_at": "2026-07-09T03:00:00+00:00", "score_breakdown": {}},    # 절감 산정 불가 — 건수만 집계
    ]
    arrivals = [
        {"recommendation_id": rid, "created_at": "2026-07-09T04:00:00+00:00",
         "arrival_confirmed_at": "2026-07-09T04:00:00+00:00"}
        for rid in ("r-1", "r-2", "r-3")
    ]
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase(
        {"recommendations": accepted_rows, "recommendation_outcomes": arrivals}
    )):
        res = client.get("/api/v1/admin/impact?since=2026-07-09T00:00:00Z", headers=_admin_headers())

    assert res.status_code == 200
    body = res.json()
    assert body["relocations"] == 3
    assert body["saved_wait_minutes"] == 21.0
    assert body["measured"] == 1
    assert body["estimated"] == 1


# --- 이 테스트 전용 '필터 인지' 가짜 ---
# 공유 FakeTable 은 .eq/.gte 를 흡수만 해 accepted·since 필터 회귀를 못 잡는다(집계 산술만 검증).
# 아래 가짜는 .eq/.gte 인자를 기록했다가 execute()에서 canned 행에 파이썬으로 실제 적용한다.
# (공유 FakeSupabase/FakeTable 은 손대지 않아 나머지 테스트가 그대로 통과한다.)
def _as_dt(value):
    # ISO8601 문자열을 비교용 datetime 으로 변환. router 가 since 를 fromisoformat 로
    # 정규화해 넘기고 canned created_at 도 동일 형식이라 파싱이 안전하다.
    return datetime.fromisoformat(str(value).replace("Z", "+00:00"))


class FilteringFakeTable:
    """.eq/.gte 를 기록해 execute()에서 실제로 필터링하는 FakeTable(이 테스트 전용).

    - eq(col, val)  : row.get(col) == val 인 행만 통과
    - gte(col, val) : _as_dt(row.get(col)) >= _as_dt(val) 인 행만 통과
    - 그 외 체이닝(select/limit 등)은 흡수(self 반환) — 필터와 무관.
    """

    def __init__(self, data):
        self._data = data
        self._eq = []   # [(column, value), ...]
        self._neq = []  # [(column, value), ...]
        self._gte = []  # [(column, value), ...]

    def eq(self, column, value):
        self._eq.append((column, value))
        return self

    def gte(self, column, value):
        self._gte.append((column, value))
        return self

    def neq(self, column, value):
        self._neq.append((column, value))
        return self

    def __getattr__(self, _name):
        def _chain(*_args, **_kwargs):
            return self

        return _chain

    def execute(self):
        rows = list(self._data)
        for column, value in self._eq:
            rows = [r for r in rows if r.get(column, "gyeongju" if column == "region" else None) == value]  # S3: region 칸이 없는 픽스처 행은 컬럼 기본값 'gyeongju'
        for column, value in self._neq:
            rows = [r for r in rows if r.get(column, "spot") != value]
        for column, value in self._gte:
            rows = [r for r in rows if _as_dt(r.get(column)) >= _as_dt(value)]
        return _FakeResult(rows)


class FilteringFakeSupabase:
    """table(name) → FilteringFakeTable. (공유 FakeSupabase 와 분리)"""

    def __init__(self, tables: dict):
        self._tables = tables

    def table(self, name: str) -> FilteringFakeTable:
        return FilteringFakeTable(self._tables.get(name, []))


def test_admin_metrics_excludes_browse_from_acceptance_denominator(client):
    now = datetime.now(timezone.utc).isoformat()
    rows = [
        {"source": "spot", "accepted": True, "created_at": now},
        {"source": "browse", "accepted": False, "created_at": now},
    ]
    with patch("app.routers.admin.supabase_admin", new=FilteringFakeSupabase({"recommendations": rows})):
        res = client.get("/api/v1/admin/metrics", headers=_admin_headers())
    assert res.status_code == 200
    assert res.json()["recommendations"] == [{"source": "spot", "accepted": True, "created_at": now}]


def test_admin_impact_filters_accepted_and_since(client):
    # 필터 회귀 방지: /impact 의 .eq("accepted",True)·.gte("created_at",since) 가 실제로 동작해
    # accepted=False 행과 since 이전 행이 집계에서 제외되는지 검증한다.
    # 네 행 모두 '원본 ≠ 목적지 · 도착 확인' 을 갖춰, 필터가 빠지면 재배치로 잘못 세이게 해 둔다.
    def _moved(rid, accepted, created_at, breakdown):
        return {"id": rid, "accepted": accepted, "original_facility_id": "f-hot",
                "recommended_facility_id": f"f-alt-{rid}", "created_at": created_at,
                "score_breakdown": breakdown}

    rows = [
        # 포함(실측): accepted & since 이후 → 절감 15.0분
        _moved("r-1", True, "2026-07-09T01:00:00+00:00", {"original_wait_time": 20.0, "wait_time": 5.0}),
        # 포함(근사): accepted & since 이후 → 0.4×15=6.0분
        _moved("r-2", True, "2026-07-09T02:00:00+00:00", {"incentive_relief": 0.4, "wait_time": 3.0}),
        # 제외: accepted=False(미수락 추천) — 큰 값이라 잘못 포함되면 즉시 드러난다.
        _moved("r-3", False, "2026-07-09T04:00:00+00:00", {"original_wait_time": 99.0, "wait_time": 1.0}),
        # 제외: since 이전(윈도우 밖) — 역시 큰 값으로 회귀를 노출한다.
        _moved("r-4", True, "2026-07-08T23:00:00+00:00", {"original_wait_time": 88.0, "wait_time": 1.0}),
    ]
    # 결과 행도 같은 창(created_at ≥ since)으로 읽힌다 — 결과는 추천 뒤에 생기므로 모두 창 안이다.
    arrivals = [
        {"recommendation_id": rid, "created_at": "2026-07-09T05:00:00+00:00",
         "arrival_confirmed_at": "2026-07-09T05:00:00+00:00"}
        for rid in ("r-1", "r-2", "r-3", "r-4")
    ]
    with patch("app.routers.admin.supabase_admin",
               new=FilteringFakeSupabase({"recommendations": rows, "recommendation_outcomes": arrivals})):
        res = client.get("/api/v1/admin/impact?since=2026-07-09T00:00:00Z", headers=_admin_headers())

    assert res.status_code == 200
    body = res.json()
    # 4행 중 accepted & since 이후 2행만 집계 — 나머지 2행(미수락/윈도우 밖)은 제외.
    assert body["relocations"] == 2
    assert body["saved_wait_minutes"] == 21.0
    assert body["measured"] == 1
    assert body["estimated"] == 1


# =========================================================================
# 7-3. 오늘(KST) 혼잡 집계(GET /api/v1/admin/dashboard/today) — 서버측 집계 이관(최적화 #4)
# =========================================================================

def test_admin_dashboard_today_no_header_401(client):
    res = client.get("/api/v1/admin/dashboard/today")
    assert res.status_code == 401


def test_admin_dashboard_today_aggregation(client):
    # 시설 2곳의 오늘 로그(>=5건, 이상 피크 1건 포함). 공유 FakeSupabase 는 gte/lte 를 흡수하므로
    # 어제(변화율) 쿼리도 동일 canned 를 돌려주지만, shape/집계 검증에는 영향이 없다.
    # KST시 환산: 00:00Z→9시, 00:30Z→9시, 01:00Z→10시.
    logs = [
        {"congestion_level": 0.5, "current_count": 25, "timestamp": "2026-07-09T00:00:00+00:00",
         "facility": {"name": "황리단길", "type": "attraction"}},
        {"congestion_level": 0.6, "current_count": 30, "timestamp": "2026-07-09T00:30:00+00:00",
         "facility": {"name": "황리단길", "type": "attraction"}},
        {"congestion_level": 0.95, "current_count": 48, "timestamp": "2026-07-09T01:00:00+00:00",
         "facility": {"name": "황리단길", "type": "attraction"}},
        # 조인이 list 형태로 와도 안전 추출되는지 겸사겸사 검증(_joined_facility)
        {"congestion_level": 0.2, "current_count": 10, "timestamp": "2026-07-09T00:00:00+00:00",
         "facility": [{"name": "대릉원", "type": "culture"}]},
        {"congestion_level": 0.3, "current_count": 15, "timestamp": "2026-07-09T00:00:00+00:00",
         "facility": [{"name": "대릉원", "type": "culture"}]},
    ]
    with patch("app.routers.admin.supabase_admin", new=FakeSupabase({"congestion_logs": logs})):
        res = client.get("/api/v1/admin/dashboard/today", headers=_admin_headers())

    assert res.status_code == 200
    body = res.json()
    # 신규 키(sampleCount/latestObservedAt/fallback/sourceComposition)는 **추가만** 된 것 —
    # 구 키의 뜻은 그대로다. sourceComposition 은 이 하루의 값이 실측인지 추정
    # (parking_derived)인지 화면이 말할 수 있게 하는 키다.
    assert set(body) == {
        "hasLogs", "avgCongestion", "anomalyCount", "heatmap", "anomalies",
        "sampleCount", "latestObservedAt", "fallback", "sourceComposition",
        # 추정 모드(2026-09-20) — 주차 실측 + 관광 통계로 읽을 때 계산한 추정 집계. 실측과 별도 키.
        "estimated",
    }
    assert body["hasLogs"] is True
    assert body["sampleCount"] == 5
    # 오늘 관측이 있으면 폴백은 없다(폴백은 '오늘 구간이 빈 날' 전용이다).
    assert body["fallback"] is None
    # 평균 (0.5+0.6+0.95+0.2+0.3)/5 = 0.51, 이상(>=0.9) 1건
    assert body["avgCongestion"]["value"] == 0.51
    assert body["anomalyCount"] == 1

    # 히트맵 셀: 황리단길 9시 = (0.5+0.6)/2 = 0.55, 로그 없는 시간대(0시)는 null 센티넬
    cell = next(c for c in body["heatmap"] if c["facility"] == "황리단길" and c["hour"] == 9)
    assert cell["value"] == 0.55
    assert cell["facilityType"] == "attraction"
    empty_cell = next(c for c in body["heatmap"] if c["facility"] == "황리단길" and c["hour"] == 0)
    assert empty_cell["value"] is None

    # 이상 알림: 황리단길 0.95 피크 1건(시설별 최고 1건)
    assert len(body["anomalies"]) == 1
    anomaly = body["anomalies"][0]
    assert anomaly["facilityName"] == "황리단길"
    assert anomaly["congestionLevel"] == 0.95
    assert anomaly["durationMinutes"] == 30
    assert anomaly["id"] == "황리단길-2026-07-09T01:00:00+00:00"


# =========================================================================
# 7-4. 30일 분산 추이(GET /api/v1/admin/metrics/trend) — E3 지표 리얼리티
# =========================================================================

def test_admin_metrics_trend_no_header_401(client):
    res = client.get("/api/v1/admin/metrics/trend")
    assert res.status_code == 401


def test_admin_metrics_trend_aggregation(client):
    # KST 일 단위 버킷팅 검증 — 날짜 창이 '오늘' 기준 롤링이라 상대 타임스탬프로 생성한다.
    # 공유 FakeSupabase 는 gte 를 흡수하지만, daily 는 날짜 키 매칭이라 창 밖 행은 어차피 떨어진다.
    now = datetime.now(timezone.utc)
    t_today = now.isoformat()
    t_yesterday = (now - timedelta(days=1)).isoformat()
    logs = [
        {"congestion_level": 0.8, "timestamp": t_today},
        {"congestion_level": 0.6, "timestamp": t_today},
        {"congestion_level": 0.4, "timestamp": t_yesterday},
    ]
    recs = [
        {"accepted": True, "created_at": t_today},
        {"accepted": False, "created_at": t_today},
        {"accepted": True, "created_at": t_yesterday},
    ]
    with patch("app.routers.admin.supabase_admin",
               new=FakeSupabase({"congestion_logs": logs, "recommendations": recs})):
        res = client.get("/api/v1/admin/metrics/trend?days=7", headers=_admin_headers())

    assert res.status_code == 200
    body = res.json()
    assert body["days"] == 7
    assert len(body["daily"]) == 7
    assert body["truncated"] is False

    # 마지막 원소 = KST 오늘: 평균 (0.8+0.6)/2 = 0.7, 추천 2건 중 1건 수락
    today_kst = (now + timedelta(hours=9)).strftime("%Y-%m-%d")
    last = body["daily"][-1]
    assert last["date"] == today_kst
    assert last["avg_congestion"] == 0.7
    assert last["samples"] == 2
    assert last["rec_total"] == 2
    assert last["rec_accepted"] == 1

    # 직전 원소 = KST 어제: 단일 로그 0.4, 추천 1건 수락
    prev = body["daily"][-2]
    assert prev["avg_congestion"] == 0.4
    assert prev["rec_total"] == 1
    assert prev["rec_accepted"] == 1

    # 로그 없는 날은 null 센티넬(실측 0.0 과 구분) + 표본 0
    empty_day = body["daily"][0]
    assert empty_day["avg_congestion"] is None
    assert empty_day["samples"] == 0


# =========================================================================
# 7-2. 예측 모델 메타(GET /predict/model-info) — 정확도 배지 데이터
# =========================================================================

def test_predict_model_info(client):
    canned = {
        "trained": True, "version": "v1", "loaded_at": "2026-08-19T00:00:00+00:00",
        "real_data_count": 500, "training_started_at": "2026-01-01T00:00:00+00:00",
        "training_ended_at": "2026-08-10T00:00:00+00:00", "mae": 0.08,
        "baseline_improvement": 0.3, "fallback_state": None, "refresh_error": None,
    }
    with patch("app.routers.predict.get_model_info", return_value=canned):
        res = client.get("/predict/model-info")
    assert res.status_code == 200
    body = res.json()
    assert body["trained"] is True
    assert body["mae"] == 0.08
    assert body["version"] == "v1"


def test_predict_model_info_untrained(client):
    canned = {
        "trained": False, "version": None, "loaded_at": None, "real_data_count": 0,
        "training_started_at": None, "training_ended_at": None, "mae": None,
        "baseline_improvement": None, "fallback_state": "degraded_rules", "refresh_error": "no_active_model",
    }
    with patch("app.routers.predict.get_model_info", return_value=canned):
        res = client.get("/predict/model-info")
    assert res.status_code == 200
    assert res.json()["fallback_state"] == "degraded_rules"


# =========================================================================
# 8. 시설 목록(GET /api/v1/infrastructures) — 혼잡도 병합
# =========================================================================

def test_infrastructures_happy_path(client):
    facilities = [
        {**_facility("f-1", "cafe", 0.0002), "operating_hours": {"open": "09:00"}},
        {**_facility("f-2", "restaurant", 0.0004), "operating_hours": None},
    ]
    congestion = {
        # source/is_stale 는 _fetch_latest_one 이 채우는 신선도 메타(프런트 하위호환 필드 추가).
        "f-1": {"level": 0.4, "current_count": 20, "timestamp": "2026-07-07T09:00:00+00:00",
                "source": "seed", "is_stale": True},
        # f-2 는 혼잡 로그 없음 → congestion=None 이어야 함
    }
    with patch("app.routers.infrastructures.supabase_client", new=FakeSupabase({"facilities": facilities})), \
         patch("app.routers.infrastructures.fetch_latest_congestion_for_all", new=AsyncMock(return_value=congestion)):
        res = client.get("/api/v1/infrastructures")

    assert res.status_code == 200
    items = res.json()
    assert [item["id"] for item in items] == ["f-1", "f-2"]
    assert items[0]["congestion"] == {
        "level": 0.4, "current_count": 20, "timestamp": "2026-07-07T09:00:00+00:00",
        # is_current 는 모델 기본값(True) — 이 테스트는 조회 함수를 통째로 바꿔 끼우므로
        # 그 함수가 채우는 '지금' 판정이 없다. 실제 판정은 아래 전용 테스트가 잠근다.
        "source": "seed", "is_stale": True, "is_current": True,
    }
    assert items[1]["congestion"] is None


def test_infrastructures_detail_fields_passthrough(client):
    # TourAPI 상세 신규 필드(image_url/address/phone/homepage/barrier_free)는
    # DB 에 값이 있으면 그대로 통과, 없으면 None(지어내지 않음 — 프런트 조건부 렌더).
    # 소개글은 목록에 싣지 않는다 — 필드는 계약대로 남되 null 이고, 카드가 열릴 때 그 장소 한 행을 따로 읽는다.
    enriched = {
        **_facility("f-1", "cafe", 0.0002),
        "image_url": "https://tong.visitkorea.or.kr/cms/detail.jpg",
        "address": "경상북도 경주시 포석로 일대",
        "phone": "054-000-0000",
        "homepage": "https://hwangridan.example",
        "overview": "황리단길 대표 한옥카페입니다.",
        "features": {"source": "tourapi", "cat3": "A05020900", "overview_i18n": {"en": "A hanok cafe."}},
        "contentid": "126207",
        "barrier_free": True,
    }
    bare = _facility("f-2", "restaurant", 0.0004)  # 수동 시드 행 — 상세 필드 없음
    with patch("app.routers.infrastructures.supabase_client", new=FakeSupabase({"facilities": [enriched, bare]})), \
         patch("app.routers.infrastructures.fetch_latest_congestion_for_all", new=AsyncMock(return_value={})):
        res = client.get("/api/v1/infrastructures")

    assert res.status_code == 200
    first, second = res.json()
    assert first["image_url"] == "https://tong.visitkorea.or.kr/cms/detail.jpg"
    assert first["address"] == "경상북도 경주시 포석로 일대"
    assert first["phone"] == "054-000-0000"
    assert first["homepage"] == "https://hwangridan.example"
    assert "overview" in first and first["overview"] is None
    assert first["features"] == {"source": "tourapi", "cat3": "A05020900"}
    # 화면이 '소개가 있을 장소' 를 알아보는 값 — 이 둘이 빠지면 카드가 글을 읽으러 가지 않는다(apps/web/lib/placeTexts.ts).
    assert first["contentid"] == "126207"
    assert first["barrier_free"] is True
    for key in ("image_url", "address", "phone", "homepage", "overview", "barrier_free"):
        assert second[key] is None


# =========================================================================
# 8-1. 데이터 신선도(GET /api/v1/freshness) — 마커 → 추정 폴백 → 전부 null
# =========================================================================

# --- 이 테스트 전용 '.not_ 체이닝' 가짜 ---
# 공유 FakeTable 의 __getattr__ 는 메서드 호출만 흡수해, freshness 폴백 쿼리의
# `.not_.is_(...)` 프로퍼티 접근에서 깨진다 — 여기서만 not_ 을 프로퍼티로 열어준다.
# (공유 FakeSupabase/FakeTable 은 손대지 않아 나머지 테스트가 그대로 통과한다.)
class NotChainFakeTable(FakeTable):
    @property
    def not_(self):
        return self


class NotChainFakeSupabase(FakeSupabase):
    def table(self, name: str) -> NotChainFakeTable:
        return NotChainFakeTable(self._tables.get(name, []))


def test_freshness_event_marker(client):
    # ① app_events 동기화 마커(ingest_tourapi.py 가 적재 후 기록) → source='event' + written.
    marker = {"created_at": "2026-07-13T09:00:00+00:00", "props": {"written": 42, "total": 50}}
    with patch("app.routers.freshness.supabase_admin",
               new=NotChainFakeSupabase({"app_events": [marker]})):
        res = client.get("/api/v1/freshness")
    assert res.status_code == 200
    assert res.json() == {
        "last_tourapi_sync": "2026-07-13T09:00:00+00:00", "source": "event", "written": 42,
    }


def test_freshness_estimate_fallback(client):
    # ② 마커 0건 → TourAPI 적재분 facilities.updated_at 최대값으로 추정(source='estimate', written 없음).
    with patch("app.routers.freshness.supabase_admin", new=NotChainFakeSupabase({
        "app_events": [],
        "facilities": [{"updated_at": "2026-07-12T03:00:00+00:00"}],
    })):
        res = client.get("/api/v1/freshness")
    assert res.status_code == 200
    assert res.json() == {
        "last_tourapi_sync": "2026-07-12T03:00:00+00:00", "source": "estimate", "written": None,
    }


def test_freshness_no_data_all_null(client):
    # ③ 판단 근거 전무 → 전부 null(지어내지 않음) — 200 유지(프런트는 표기 자체를 숨김).
    with patch("app.routers.freshness.supabase_admin", new=NotChainFakeSupabase({})):
        res = client.get("/api/v1/freshness")
    assert res.status_code == 200
    assert res.json() == {"last_tourapi_sync": None, "source": None, "written": None}


# =========================================================================
# 9. 혼잡 제보(POST /api/v1/reports/congestion) — 인증 가드·라벨 매핑·행복 경로
# =========================================================================

# ── 문서화된 source 허용값이 실제 제약과 어긋나지 않게 한다 ──────────────────
# reports.py 는 congestion_logs.source CHECK 가 허용하는 값을 주석으로 적어 둔다. 그 목록은
# 마이그레이션이 네 번 늘려 왔고(seed·simulated → merchant_report → admin_override), 주석은
# 첫 목록 그대로 멈춰 있었다. 낡은 목록은 "이 값은 못 쓴다" 는 잘못된 판단의 근거가 된다 —
# 실제로 admin_override 는 이미 허용값인데 주석만 보면 아니다.
#
# 그래서 주석을 마이그레이션에 묶는다. 목록을 늘리는 마이그레이션이 들어오면 이 테스트가
# 먼저 깨져 주석을 같이 고치게 한다.
_MIGRATIONS_DIR = Path(__file__).resolve().parents[4] / "supabase" / "migrations"


def _allowed_congestion_sources() -> set[str]:
    """가장 나중 마이그레이션이 정의한 congestion_logs.source 허용값."""
    files = [
        path for path in _MIGRATIONS_DIR.glob("*.sql")
        if "ADD CONSTRAINT congestion_logs_source_check" in path.read_text(encoding="utf-8")
    ]
    assert files, f"{_MIGRATIONS_DIR} 에서 source CHECK 마이그레이션을 찾지 못했다"
    # 파일명이 타임스탬프로 시작하므로 이름 순서가 곧 적용 순서다.
    latest = max(files, key=lambda path: path.name)
    body = re.search(
        r"ADD CONSTRAINT congestion_logs_source_check\s*CHECK \(source IN \((.*?)\)\)",
        latest.read_text(encoding="utf-8"),
        re.S,
    )
    assert body, f"{latest.name} 의 CHECK 본문을 읽지 못했다"
    return set(re.findall(r"'([a-z_]+)'", body.group(1)))


def test_the_documented_source_list_matches_the_migration():
    """reports.py 의 주석이 적은 허용값이 실제 CHECK 제약과 같아야 한다.

    주석은 **값만 쉼표로 나열한 한 줄**이어야 한다(traffic_cctv 와 user_report 를 함께 담은
    줄 하나). 목록 줄과 설명 줄을 섞으면 이 테스트가 설명 속 단어까지 값으로 읽는다.
    """
    source_text = Path(reports.__file__).read_text(encoding="utf-8")
    listing = [
        line for line in source_text.splitlines()
        if "traffic_cctv" in line and "user_report" in line
    ]
    assert len(listing) == 1, f"허용값 목록 줄이 {len(listing)} 개다 — 한 줄로 유지한다"
    documented = set(re.findall(r"[a-z_]{4,}", listing[0]))
    assert documented == _allowed_congestion_sources(), (
        "reports.py 주석의 source 목록이 마이그레이션과 어긋난다"
    )
    assert reports._USER_REPORT_SOURCE in documented


def test_report_congestion_requires_auth(client):
    # 인증 헤더 없음 → 401 (get_current_user 실경로 — 익명 대량 조작 1차 차단)
    res = client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
    assert res.status_code == 401


def test_report_congestion_facility_not_found_404(auth_client):
    # 존재하지 않는 시설 → 404 (유령 로그/FK 위반 방지)
    with patch("app.routers.reports.supabase_admin", new=FakeSupabase({"facilities": []})):
        res = auth_client.post(
            "/api/v1/reports/congestion", json={"facility_id": "ghost", "level": "보통"}
        )
    assert res.status_code == 404


def test_report_congestion_invalid_label_422(auth_client):
    # 잘못된 라벨(3지선다·수치 아님)은 pydantic union 검증에서 422
    res = auth_client.post(
        "/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "매우혼잡"}
    )
    assert res.status_code == 422


def test_report_congestion_happy_path(auth_client):
    # '혼잡'(→0.9) 제보 → capacity(50)×0.9=45, source='user_report' 로 기록.
    # FakeSupabase 는 facilities 조회와 congestion_logs INSERT 둘 다 canned 로 응답.
    facility = _facility("f-1", "cafe", 0.0002)  # capacity=50
    inserted = {
        "id": "log-1",
        "facility_id": "f-1",
        "congestion_level": 0.9,
        "current_count": 45,
        "source": "user_report",
        "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch(
        "app.routers.reports.supabase_admin",
        new=FakeSupabase({"facilities": [facility], "congestion_logs": [inserted]}),
    ):
        res = auth_client.post(
            "/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"}
        )

    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["facility_id"] == "f-1"
    assert body["congestion_level"] == 0.9
    assert body["current_count"] is None
    assert body["source"] == "user_report"


def test_report_congestion_rate_limited_429(auth_client):
    # 같은 사용자·시설로 연속 제보 → 두 번째는 쿨다운(5분)으로 429 (스팸/조작 1차 차단).
    from app.routers.reports import _last_report_at
    _last_report_at.clear()  # 다른 테스트가 남긴 전역 쿨다운 상태 격리
    facility = _facility("f-1", "cafe", 0.0002)
    inserted = {
        "id": "log-1", "facility_id": "f-1", "congestion_level": 0.9,
        "current_count": 45, "source": "user_report", "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch(
        "app.routers.reports.supabase_admin",
        new=FakeSupabase({"facilities": [facility], "congestion_logs": [inserted]}),
    ):
        first = auth_client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
        second = auth_client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
    assert first.status_code == 200
    assert second.status_code == 429
    assert "Retry-After" in second.headers


# ── 게스트(익명 세션) 차단 · IP·시설당 한 계정 (2026-10-30, 보안 진단 '중') ─────────────
# SessionBootstrap 이 모든 방문자에게 익명 세션을 자동 발급하므로, 게스트 제보가 열려 있으면
# 세션을 갈아 끼우는 것만으로 사용자 쿨다운이 풀리고 게스트 둘의 맞장구가 corroborated 가 된다.
# 계정이 있어도 한 단말에서 계정을 돌리면 같은 일이 되므로, 교차검증 창(30분) 동안 IP·시설당 한 계정만 받는다.

_IP_A, _IP_B = "198.51.100.7", "198.51.100.8"
_REPORT_FACILITY = _facility("f-1", "cafe", 0.0002)
_REPORT_INSERTED = {
    "id": "log-1", "facility_id": "f-1", "congestion_level": 0.9,
    "current_count": 45, "source": "user_report", "timestamp": "2026-07-10T05:00:00+00:00",
}
_CONGESTION_URL = "/api/v1/reports/congestion"
_CONGESTION_BODY = {"facility_id": "f-1", "level": "혼잡"}


class _NoWriteSupabase:
    """게스트 거부는 DB 를 건드리기 전에 끝나야 한다 — 어떤 표·RPC 든 열면 실패."""

    def table(self, name):
        raise AssertionError(f"게스트 제보가 {name} 표에 닿았다")

    def rpc(self, name, _params):
        raise AssertionError(f"게스트 제보가 {name} RPC 를 불렀다")


def _as_user(user_id: str, *, anonymous: bool = False) -> None:
    app.dependency_overrides[get_current_user] = lambda: {
        "id": user_id,
        "email": None if anonymous else f"{user_id}@example.com",
        "role": "authenticated",
        "payload": {"is_anonymous": anonymous},
    }


def _post_as(c, user_id: str, ip: str, url: str = _CONGESTION_URL, body: dict | None = None):
    _as_user(user_id)
    return c.post(url, json=body or _CONGESTION_BODY, headers={"x-forwarded-for": ip})


def _age_report_slots(seconds: float) -> None:
    """쿨다운 표의 기록을 seconds 만큼 과거로 민다 — 시계를 건드리지 않고 시간 경과를 흉내 낸다."""
    for store in (reports._last_report_at, reports._last_availability_report_at):
        for key in store:
            store[key] -= seconds
    for store in (reports._last_report_by_ip, reports._last_availability_report_by_ip):
        for key, (user_id, at) in store.items():
            store[key] = (user_id, at - seconds)


@pytest.fixture
def report_client():
    try:
        with TestClient(app) as c, patch(
            "app.routers.reports.supabase_admin",
            new=FakeSupabase({"facilities": [_REPORT_FACILITY], "congestion_logs": [_REPORT_INSERTED]}),
        ):
            yield c
    finally:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.parametrize("path, body", [
    (_CONGESTION_URL, _CONGESTION_BODY),
    ("/api/v1/reports/availability", {"facility_id": "f-1", "status": "closed"}),
])
def test_reports_reject_guest_session_before_touching_db(path, body):
    from app.core import authz

    _as_user("guest-1", anonymous=True)
    try:
        with TestClient(app) as c, patch("app.routers.reports.supabase_admin", new=_NoWriteSupabase()):
            res = c.post(path, json=body)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert res.status_code == 403
    assert "게스트" in res.json()["detail"]
    # 프로필(users 표) 조회도 하지 않는다 — 조회 장애가 게스트 거부를 503 으로 바꾸지 않게.
    authz._load_profile.assert_not_awaited()


def test_report_congestion_one_account_per_ip_for_the_whole_corroboration_window(report_client):
    c = report_client
    assert _post_as(c, "u-a", _IP_A).status_code == 200

    # 같은 IP 의 다른 계정 — XFF 첫 값을 바꿔도 마지막 값(실제 피어)으로 묶인다.
    blocked = _post_as(c, "u-b", f"10.0.0.9, {_IP_A}")
    assert blocked.status_code == 429
    assert 1790 <= int(blocked.headers["Retry-After"]) <= 1800

    # 사용자 쿨다운(5분)이 지나도 교차검증 창(30분) 안이면 여전히 막힌다 — 5분 1초 뒤의 두 번째 계정이
    # corroborated 를 만들던 구멍(쿨다운 길이로만 걸었을 때)이 닫혔는지 본다.
    _age_report_slots(6 * 60)
    assert _post_as(c, "u-b", _IP_A).status_code == 429

    assert _post_as(c, "u-b", _IP_B).status_code == 200  # 다른 IP 의 같은 계정은 통과
    _age_report_slots(25 * 60)  # u-a 기준 31분 경과 — 창이 닫혔다
    assert _post_as(c, "u-c", _IP_A).status_code == 200


def test_report_congestion_user_cooldown_applies_across_ips(report_client):
    # IP 를 바꿔도 같은 계정의 5분 쿨다운은 그대로다(IP 규칙과 독립).
    assert _post_as(report_client, "u-a", _IP_A).status_code == 200
    again = _post_as(report_client, "u-a", _IP_B)
    assert again.status_code == 429
    assert 299 <= int(again.headers["Retry-After"]) <= 300


def test_report_congestion_reserves_slot_before_the_write_and_releases_it_on_failure():
    # 검사와 자리 잡기 사이에 await 가 없어야 동시에 온 두 계정이 함께 통과하지 못한다 — INSERT 시점에
    # 이미 자리가 잡혀 있는지 본다. 저장이 실패하면 그 자리는 되돌린다(재시도를 막지 않는다).
    seen: list[bool] = []

    class _FailingInsertTable:
        def insert(self, _row):
            return self

        def execute(self):
            seen.append(
                reports._last_report_at.get(("u-a", "f-1")) is not None
                and reports._last_report_by_ip.get((_IP_A, "f-1"), ("",))[0] == "u-a"
            )
            raise RuntimeError("supabase down")

    class _FailingInsert(FakeSupabase):
        def table(self, name):
            return _FailingInsertTable() if name == "congestion_logs" else super().table(name)

    try:
        with TestClient(app) as c, patch(
            "app.routers.reports.supabase_admin", new=_FailingInsert({"facilities": [_REPORT_FACILITY]})
        ):
            failed = _post_as(c, "u-a", _IP_A)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert failed.status_code == 503
    assert seen == [True]
    assert reports._last_report_at == {}
    assert reports._last_report_by_ip == {}


# =========================================================================
# 9-1. 제보 보상(reward 필드) — 누적 카운트·3배수 쿠폰 발급·다음 보상까지
# =========================================================================

def test_report_congestion_reward_counts_only(auth_client):
    # 누적 1건(3의 배수 아님) → 카운트만, 쿠폰 미발급, 다음 보상까지 2건.
    from app.routers.reports import _last_report_at
    _last_report_at.clear()
    facility = {**_facility("f-1", "restaurant", 0.0002, coupon_rate=0.2)}  # 제휴지만 배수 아님
    users_row = {"id": AUTH_USER_ID, "report_count": 0}  # 제보 후 → 1
    inserted = {
        "id": "log-1", "facility_id": "f-1", "congestion_level": 0.9,
        "current_count": 45, "source": "user_report", "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch("app.routers.reports.supabase_admin", new=FakeSupabase(
        {"facilities": [facility], "users": [users_row], "congestion_logs": [inserted]}
    )):
        res = auth_client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
    assert res.status_code == 200
    reward = res.json()["reward"]
    assert reward["report_count"] == 1
    assert reward["coupon_issued"] is False
    assert reward["next_reward_in"] == 2


def test_report_congestion_reward_issues_coupon_on_third(auth_client):
    # 누적 3건(3의 배수) + 제휴 시설(coupon_rate>0) → 쿠폰 발급, 다음 보상까지 3건.
    from app.routers.reports import _last_report_at
    _last_report_at.clear()
    facility = {**_facility("f-1", "restaurant", 0.0002, coupon_rate=0.2)}
    users_row = {"id": AUTH_USER_ID, "report_count": 2}  # 제보 후 → 3
    inserted = {
        "id": "log-1", "facility_id": "f-1", "congestion_level": 0.9,
        "current_count": 45, "source": "user_report", "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch("app.routers.reports.supabase_admin", new=FakeSupabase(
        {"facilities": [facility], "users": [users_row], "congestion_logs": [inserted],
         "user_coupons": [{"id": "c-1"}]}
    )):
        res = auth_client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
    assert res.status_code == 200
    reward = res.json()["reward"]
    assert reward["report_count"] == 3
    assert reward["coupon_issued"] is True
    assert reward["next_reward_in"] == 3


def test_report_congestion_reward_third_no_partner(auth_client):
    # 누적 3건이지만 비제휴(coupon_rate 0) → 카운트만, 쿠폰 미발급.
    from app.routers.reports import _last_report_at
    _last_report_at.clear()
    facility = {**_facility("f-1", "restaurant", 0.0002, coupon_rate=0.0)}
    users_row = {"id": AUTH_USER_ID, "report_count": 2}  # 제보 후 → 3
    inserted = {
        "id": "log-1", "facility_id": "f-1", "congestion_level": 0.9,
        "current_count": 45, "source": "user_report", "timestamp": "2026-07-10T05:00:00+00:00",
    }
    with patch("app.routers.reports.supabase_admin", new=FakeSupabase(
        {"facilities": [facility], "users": [users_row], "congestion_logs": [inserted]}
    )):
        res = auth_client.post("/api/v1/reports/congestion", json={"facility_id": "f-1", "level": "혼잡"})
    assert res.status_code == 200
    reward = res.json()["reward"]
    assert reward["report_count"] == 3
    assert reward["coupon_issued"] is False


# =========================================================================
# 9-2. 영업 상태 확인 — 사용자별 최신 1건은 DB RPC가 원자 처리하고 2명 일치 전엔 단일 제보다.
# =========================================================================

def test_report_availability_requires_auth(client):
    response = client.post(
        "/api/v1/reports/availability",
        json={"facility_id": "f-1", "status": "open"},
    )
    assert response.status_code == 401


def test_report_availability_returns_evidence_state(auth_client):
    from app.routers.reports import _last_availability_report_at

    _last_availability_report_at.clear()

    class AvailabilitySupabase(FakeSupabase):
        def rpc(self, name, params):
            assert name == "record_facility_availability_report"
            assert params["p_reporter_user_id"] == AUTH_USER_ID
            return FakeTable([{
                "facility_id": "f-1",
                "status": "open",
                "evidence_tier": "single_report",
                "corroborating_count": 1,
                "reported_at": "2026-08-25T03:00:00+00:00",
                "expires_at": "2026-08-25T03:30:00+00:00",
            }])

    with patch(
        "app.routers.reports.supabase_admin",
        new=AvailabilitySupabase({"facilities": [{"id": "f-1"}]}),
    ):
        response = auth_client.post(
            "/api/v1/reports/availability",
            json={"facility_id": "f-1", "status": "open"},
        )

    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "facility_id": "f-1",
        "status": "open",
        "evidence_tier": "single_report",
        "corroborating_count": 1,
        "reported_at": "2026-08-25T03:00:00+00:00",
        "expires_at": "2026-08-25T03:30:00+00:00",
    }


def test_report_availability_one_account_per_ip_for_the_whole_corroboration_window():
    # 영업 상태도 같은 단말에서 계정만 바꿔 '닫힘' 을 맞추지 못한다 — 2명 일치가 곧 60분 추천 제외다.
    # 사용자 쿨다운(1분)이 지나도 RPC 의 집계 창(최근 30분) 안이면 막힌다.
    calls: list[str] = []

    class AvailabilitySupabase(FakeSupabase):
        def rpc(self, _name, params):
            calls.append(params["p_reporter_user_id"])
            return FakeTable([{
                "facility_id": "f-1", "status": "closed", "evidence_tier": "single_report",
                "corroborating_count": 1, "reported_at": "2026-08-25T03:00:00+00:00",
                "expires_at": "2026-08-25T04:00:00+00:00",
            }])

    url = "/api/v1/reports/availability"
    body = {"facility_id": "f-1", "status": "closed"}
    try:
        with TestClient(app) as c, patch(
            "app.routers.reports.supabase_admin",
            new=AvailabilitySupabase({"facilities": [{"id": "f-1"}]}),
        ):
            first = _post_as(c, "u-a", _IP_A, url, body)
            same_ip = _post_as(c, "u-b", _IP_A, url, body)
            _age_report_slots(2 * 60)
            same_ip_later = _post_as(c, "u-b", _IP_A, url, body)
            other_ip = _post_as(c, "u-b", _IP_B, url, body)
    finally:
        app.dependency_overrides.pop(get_current_user, None)
    assert first.status_code == 200
    assert same_ip.status_code == 429
    assert same_ip_later.status_code == 429
    assert int(same_ip_later.headers["Retry-After"]) > 60
    assert other_ip.status_code == 200
    assert calls == ["u-a", "u-b"]  # 막힌 시도는 RPC 까지 가지 않는다


# =========================================================================
# 10. 추천 수락(POST /api/v1/recommendations/accept) — 인증·404·쿠폰 발급
# =========================================================================

def test_accept_recommendation_requires_auth(client):
    res = client.post("/api/v1/recommendations/accept", json={"facility_id": "f-1"})
    assert res.status_code == 401


def test_accept_recommendation_facility_404(auth_client):
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase({"facilities": []})):
        res = auth_client.post("/api/v1/recommendations/accept", json={"facility_id": "nope"})
    assert res.status_code == 404


def test_accept_recommendation_issues_coupon(auth_client):
    # 제휴 시설(coupon_rate>0) 수락 → 쿠폰 발급(coupon_issued True, expires_at 세팅).
    facility = _facility("f-1", "restaurant", 0.0002, coupon_rate=0.2)
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase(
        {"facilities": [facility], "recommendations": [{"id": "rec-1"}], "user_coupons": [{"id": "c-1"}]}
    )):
        res = auth_client.post("/api/v1/recommendations/accept", json={"facility_id": "f-1"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["coupon_issued"] is True
    assert body["coupon_rate"] == 0.2
    assert body["expires_at"] is not None
    # 추천 행 id 없이 온 수락(구 번들·핀으로 고른 곳)은 취향을 배우지 않는다 — 화면이 이 값으로 문구를 고른다.
    assert body["recommendation_id"] is None
    assert body["updated_vector"] is False


def test_hidden_place_issues_no_coupon(auth_client):
    # 관제에서 숨긴 장소는 행이 남는다 — 열어 둔 화면에서 수락해도 쿠폰은 나가지 않는다.
    db = FakeSupabase({
        "facilities": [{**_facility("f-1", "restaurant", 0.0002, coupon_rate=0.2), "is_active": False}],
        "recommendations": [{"id": "rec-1"}], "user_coupons": [{"id": "c-1"}],
    })
    with patch("app.routers.recommendations.supabase_client", new=db):
        accepted = auth_client.post("/api/v1/recommendations/accept", json={"facility_id": "f-1"})
    assert accepted.status_code == 200
    assert accepted.json()["coupon_issued"] is False


def test_accept_does_not_report_a_coupon_the_user_already_has(auth_client):
    # 이미 가진(사용·만료 포함) 쿠폰이면 upsert 가 무시돼 빈 결과가 온다 → '담겼어요' 라고 말하지 않는다.
    facility = _facility("f-1", "restaurant", 0.0002, coupon_rate=0.2)
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase(
        {"facilities": [facility], "recommendations": [{"id": "rec-1"}], "user_coupons": []}
    )):
        res = auth_client.post("/api/v1/recommendations/accept", json={"facility_id": "f-1"})
    assert res.status_code == 200
    assert res.json()["coupon_issued"] is False
    assert res.json()["expires_at"] is None


def test_accept_without_a_linkable_recommendation_id_keeps_the_legacy_insert(auth_client):
    # recommendation_id 가 없거나(구 번들) DB 행이 없는 id('mock-rec-id' — 노출 저장 실패분)면 종전 그대로
    # 원본=추천=그 시설인 수락 행을 새로 넣는다. 404 로 막으면 그 카드의 쿠폰까지 막힌다.
    # 노출된 추천 행을 갱신하는 새 경로는 tests/routers/test_accept_recommendation_id.py 가 검증한다.
    db = RejectRecordingSupabase()
    coupon = AsyncMock(return_value={"coupon_issued": False, "coupon_rate": 0.0, "expires_at": None})
    with patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=_facility("f-1", "cafe", 0))), \
         patch("app.routers.recommendations.issue_coupon_if_partner", new=coupon), \
         patch("app.routers.recommendations.supabase_client", new=db):
        for body in ({"facility_id": "f-1"}, {"facility_id": "f-1", "recommendation_id": "mock-rec-id"}):
            res = auth_client.post("/api/v1/recommendations/accept", json=body)
            assert res.status_code == 200
            assert res.json()["recommendation_id"] is None
    legacy_row = {
        "user_id": AUTH_USER_ID,
        "original_facility_id": "f-1",
        "recommended_facility_id": "f-1",
        "spot_score": 0.0,
        "score_breakdown": {},
        "accepted": True,
    }
    assert db.inserted == [legacy_row, legacy_row]
    assert coupon.await_count == 2


def test_accept_recommendation_no_partner(auth_client):
    # 비제휴(coupon_rate 0) 수락 → 발급 없음(coupon_issued False, expires_at None).
    facility = _facility("f-1", "restaurant", 0.0002, coupon_rate=0.0)
    with patch("app.routers.recommendations.supabase_client", new=FakeSupabase(
        {"facilities": [facility], "recommendations": [{"id": "rec-1"}]}
    )):
        res = auth_client.post("/api/v1/recommendations/accept", json={"facility_id": "f-1"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["coupon_issued"] is False
    assert body["coupon_rate"] == 0.0
    assert body["expires_at"] is None
    assert body["updated_vector"] is False


class RejectRecordingTable(FakeTable):
    def __init__(self, db, name):
        super().__init__([])
        self.db = db
        self.name = name

    def insert(self, payload):
        self.db.inserted.append(payload)
        self._data = [{"id": "browse-rec-1", **payload}]
        return self

    def execute(self):
        if self.name == "recommendations" and not self._data:
            return _FakeResult(self.db.existing)
        return super().execute()


class RejectRecordingSupabase:
    def __init__(self, existing=None):
        self.existing = existing or []
        self.inserted = []

    def table(self, name):
        return RejectRecordingTable(self, name)


def _decision(feedback_id="fb-1"):
    return {
        "row": {"id": feedback_id, "reason_status": "pending"},
        "created": True,
        "should_learn_vector": False,
    }


def test_reject_recommendation_creates_owned_browse_pending(auth_client):
    db = RejectRecordingSupabase()
    record = AsyncMock(return_value=_decision())
    with patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=_facility("f-1", "cafe", 0))), \
         patch("app.routers.recommendations.feedback_service.record_decision", new=record), \
         patch("app.routers.recommendations.supabase_client", new=db):
        res = auth_client.post(
            "/api/v1/recommendations/reject",
            json={"facility_id": "f-1", "user_id": "attacker", "spot_score": 99, "congestion": 1},
        )

    assert res.status_code == 200
    assert res.json()["feedback_id"] == "fb-1"
    assert db.inserted == [{
        "user_id": AUTH_USER_ID,
        "original_facility_id": "f-1",
        "recommended_facility_id": "f-1",
        "spot_score": 0.0,
        "score_breakdown": {},
        "accepted": False,
        "source": "browse",
    }]
    assert record.await_args.kwargs == {
        "user_id": AUTH_USER_ID,
        "recommendation_id": "browse-rec-1",
        "action": "rejected",
    }


def test_reject_recommendation_facility_404(auth_client):
    with patch("app.routers.recommendations.fetch_facility", new=AsyncMock(side_effect=__import__("fastapi").HTTPException(404))), \
         patch("app.routers.recommendations.supabase_client", new=RejectRecordingSupabase()):
        res = auth_client.post("/api/v1/recommendations/reject", json={"facility_id": "missing"})
    assert res.status_code == 404


def test_reject_recommendation_reuses_pending_row(auth_client):
    existing = [{"id": "existing-rec", "user_feedback": [{"id": "fb-old", "reason_status": "pending"}]}]
    db = RejectRecordingSupabase(existing)
    record = AsyncMock(return_value=_decision("fb-old"))
    with patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=_facility("f-1", "cafe", 0))), \
         patch("app.routers.recommendations.feedback_service.record_decision", new=record), \
         patch("app.routers.recommendations.supabase_client", new=db):
        res = auth_client.post("/api/v1/recommendations/reject", json={"facility_id": "f-1"})
    assert res.status_code == 200
    assert res.json()["recommendation_id"] == "existing-rec"
    assert db.inserted == []


# =========================================================================
# 11. 혼잡 신선도 헬퍼(_is_stale) — 나이>24h 판정
# =========================================================================

def test_congestion_is_stale_helper():
    from datetime import datetime, timedelta, timezone

    from app.routers.infrastructures import _is_stale

    now = datetime(2026, 7, 10, 12, 0, 0, tzinfo=timezone.utc)
    fresh = (now - timedelta(hours=1)).isoformat()
    old = (now - timedelta(hours=30)).isoformat()
    assert _is_stale(fresh, now=now) is False
    assert _is_stale(old, now=now) is True
    assert _is_stale(None, now=now) is False        # 미상은 오탐 방지로 False
    assert _is_stale("not-a-date", now=now) is False


def test_congestion_info_carries_the_now_verdict():
    """혼잡 info 는 24시간 경고선(is_stale)과 30분 주장선(is_current)을 **둘 다** 싣는다.

    둘이 다른 질문이라는 것이 요점이다: 1시간 된 verified 관측은 is_stale=False 지만
    is_current 도 False 다(그래서 신선한 추정이 '지금' 자리를 가져간다). 화면이 30분 선
    하나로 말하도록 판정은 congestion_evidence.measurement_is_current 한 곳에서만 한다.
    """
    from datetime import datetime, timedelta, timezone

    from app.routers.infrastructures import _is_stale
    from app.services.congestion_evidence import measurement_is_current

    now = datetime(2026, 7, 10, 12, 0, 0, tzinfo=timezone.utc)

    def at(minutes):
        return (now - timedelta(minutes=minutes)).isoformat()

    assert measurement_is_current("verified", at(5), now=now) is True
    assert measurement_is_current("corroborated", at(30), now=now) is True
    assert measurement_is_current("verified", at(31), now=now) is False
    assert measurement_is_current("single_report", at(1), now=now) is False
    assert measurement_is_current(None, at(1), now=now) is False
    assert measurement_is_current("verified", None, now=now) is False
    assert measurement_is_current("verified", "not-a-date", now=now) is False
    # 시계 오차로 미래에 찍힌 값은 '지금' 으로 받지 않는다(rankable_measured_level 과 같은 규칙).
    assert measurement_is_current("verified", (now + timedelta(minutes=2)).isoformat(), now=now) is False
    # 두 선은 독립이다 — 60분 된 관측은 아직 stale 이 아니지만 이미 '지금' 이 아니다.
    assert _is_stale(at(60), now=now) is False
    assert measurement_is_current("verified", at(60), now=now) is False


# =========================================================================
# 12. 분산 코스 — 순서 지정(sequence): 정류지 종류가 요청 순서를 따른다
# =========================================================================

def _course_mocks(facilities, score_mock=None):
    """courses 라우터의 외부 의존을 전부 결정적 목으로 대체하는 patch 컨텍스트 목록.

    ``score_mock`` 을 주면 SPOT 채점만 갈아 끼운다(후보별로 다른 점수·근거 등급을 주고
    자리별 정렬을 검증할 때 쓴다). 나머지 목은 그대로다.
    """
    from types import SimpleNamespace

    from app.services.spot.travel import WalkingRoute

    async def _routes(_lat, _lng, destinations):
        # 목적지 **개수만큼** 돌려줘야 한다. 짧게 돌려주면 라우터의 zip(strict=True)가 터지고,
        # strict 가 없던 시절이라면 후보가 소리 없이 잘린 채 테스트가 통과했을 자리다.
        # 근거는 "estimated" — 이 목은 그래프를 타지 않은 상수값이므로 보행로 경로라고 적지 않는다.
        return [WalkingRoute(duration_min=5.0, distance_m=400.0, source="estimated") for _ in destinations]

    return [
        patch("app.routers.courses.fetch_user", new=AsyncMock(return_value=USER_ROW)),
        patch("app.routers.courses.fetch_all_facilities", new=AsyncMock(return_value=facilities)),
        patch("app.routers.courses.fetch_congestion_map", new=AsyncMock(return_value={f["id"]: _cong(0.3) for f in facilities})),
        # 코스 라우터는 슬롯마다 후보 전체의 보행 경로를 배치로 구한다. 단건 래퍼
        # (get_travel_time_and_distance)를 패치하면 아무것도 막지 못하는 죽은 목이 되고,
        # 테스트가 조용히 실제 보행 그래프를 돌기 시작한다.
        patch("app.routers.courses.get_walking_routes", new=_routes),
        # asyncio.to_thread(predict_congestion, ...) — 동기 함수라 plain 값 반환이면 충분.
        patch("app.routers.courses.predict_congestion", new=lambda *_a, **_k: 0.2),
        # SPOTScoreResult 는 score 와 **breakdown 을 함께** 돌려준다. 라우터가 자리별 정렬에
        # breakdown["scoring_mode"](근거 등급, spot/ranking.py)를 읽으므로 목도 그 계약을 지킨다.
        # 여기서는 모든 후보가 같은 등급이라 등급 항이 상수이고 순서는 종전과 동일하다.
        patch("app.routers.courses.calculate_spot_score", new=score_mock or AsyncMock(
            return_value=SimpleNamespace(score=0.8, breakdown={"scoring_mode": "degraded_rules"}),
        )),
        patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)),
    ]


def _course_body(sequence=None):
    body = {"user_id": AUTH_USER_ID, "user_lat": BASE_LAT, "user_lng": BASE_LNG}
    if sequence is not None:
        body["sequence"] = sequence
    return body


def test_course_sequence_orders_stop_types(auth_client):
    # 종류별 후보가 섞여 있어도 정류지 종류가 sequence 순서(카페→관광지→식당)를 따른다.
    facs = [
        _facility("c-1", "cafe", 0.0002),
        _facility("c-2", "cafe", 0.0004),
        _facility("a-1", "attraction", 0.0003),
        _facility("a-2", "attraction", 0.0005),
        _facility("r-1", "restaurant", 0.0006),
        _facility("r-2", "restaurant", 0.0007),
    ]
    import contextlib

    with contextlib.ExitStack() as stack:
        for p in _course_mocks(facs):
            stack.enter_context(p)
        res = auth_client.post("/api/v1/courses/recommend", json=_course_body(["cafe", "attraction", "restaurant"]))

    assert res.status_code == 200
    stops = res.json()
    assert [s["facility"]["type"] for s in stops] == ["cafe", "attraction", "restaurant"]
    assert [s["order"] for s in stops] == [1, 2, 3]


def test_course_sequence_filters_invalid_types(auth_client):
    # 무효 종류는 걸러지고 유효 항목만 순서대로 사용된다(['cafe','xxx','restaurant'] → 2정류지).
    facs = [
        _facility("c-1", "cafe", 0.0002),
        _facility("r-1", "restaurant", 0.0006),
        _facility("a-1", "attraction", 0.0003),
    ]
    import contextlib

    with contextlib.ExitStack() as stack:
        for p in _course_mocks(facs):
            stack.enter_context(p)
        res = auth_client.post("/api/v1/courses/recommend", json=_course_body(["cafe", "xxx", "restaurant"]))

    assert res.status_code == 200
    stops = res.json()
    assert [s["facility"]["type"] for s in stops] == ["cafe", "restaurant"]


def test_course_sequence_skips_exhausted_type(auth_client):
    # 요청 종류(카페) 후보가 1곳뿐인데 같은 종류를 두 슬롯 요청 → 두 번째 슬롯은 건너뛴다
    # (명시한 종류를 몰래 다른 종류로 대체하지 않는 정직한 저하 — 코스가 짧아질 뿐).
    facs = [
        _facility("c-1", "cafe", 0.0002),
        _facility("r-1", "restaurant", 0.0006),
    ]
    import contextlib

    with contextlib.ExitStack() as stack:
        for p in _course_mocks(facs):
            stack.enter_context(p)
        res = auth_client.post("/api/v1/courses/recommend", json=_course_body(["cafe", "cafe"]))

    assert res.status_code == 200
    stops = res.json()
    assert len(stops) == 1
    assert stops[0]["facility"]["type"] == "cafe"


# =========================================================================
# /infrastructures 응답 슬리밍
# =========================================================================
# 지도 화면이 한 줄도 읽지 않는 파이프라인 출처 기록이 방문자마다 내려가고 있었다.
# 응답이 무거워 2.5초를 넘기면 프런트가 Supabase 직접 읽기로 폴백하는데, 그 경로에는
# 시설이 조용히 누락되는 알려진 결함이 있다 — 그래서 응답 크기가 정확도 문제로 이어진다.
def test_map_response_drops_pipeline_provenance():
    from app.routers.infrastructures import _slim_features

    slim = _slim_features({
        "cuisine_tags": ["한식"],
        "seat_status": {"level": "low"},
        "kakao_place_url": "https://place.map.kakao.com/1",
        "discovery_queries": ["황리단길 맛집"] * 5,
        "capacity_evidence": {"source": "kakao", "raw": "…"},
        "indoor_evidence": {"source": "tourapi"},
        "tagging_source": "batch",
        "source": "tourapi",
        "cat1": "A05",
        "cat3": "A05020900",
        "lcls_systm1": "FD",
        "indoor_verified": True,
        "gyeongju_food": {"id": 1},
    })
    # 화면이 읽는 값은 남는다.
    assert slim["cuisine_tags"] == ["한식"]
    assert slim["seat_status"] == {"level": "low"}
    assert slim["kakao_place_url"].startswith("https://")
    assert slim["source"] == "tourapi" and slim["cat3"] == "A05020900" and slim["indoor_verified"] is True
    # 출처 기록은 빠진다.
    for gone in ("discovery_queries", "capacity_evidence", "indoor_evidence", "tagging_source",
                 "cat1", "lcls_systm1", "gyeongju_food"):
        assert gone not in slim


def test_map_response_slimming_is_a_denylist_not_an_allowlist():
    """새 키가 생겼을 때 조용히 사라지면 안 된다 — 모르는 키는 그대로 통과시킨다."""
    from app.routers.infrastructures import _slim_features

    slim = _slim_features({"some_future_key": 1, "discovery_source": "kakao"})
    assert slim["some_future_key"] == 1
    assert "discovery_source" not in slim


def test_map_response_slimming_tolerates_missing_or_odd_features():
    from app.routers.infrastructures import _slim_features

    assert _slim_features(None) is None
    assert _slim_features({}) == {}
    assert _slim_features("not-a-dict") == "not-a-dict"


# =========================================================================
# 15. 근거 등급 정렬 — '정직한 방송이 손해' 가 세 엔드포인트 모두에서 사라졌는가
# =========================================================================
# 세 곳이 각각 정렬한다(추천 / 종류별 추천 / 코스 슬롯). 한 곳만 빠뜨리면 같은 가게가
# 화면마다 다른 자리에 놓이므로, 화면별로 한 번씩 실제 응답 순서를 본다.
# (등급표·정렬 키 자체의 단위 테스트는 tests/services/test_spot_evidence_ranking.py.)

def _fresh_seat_broadcast(level: float) -> dict:
    """사장님이 방금 확인한 좌석 상태 — score.py 가 순위에 반영하는 실측 근거.

    score.py 의 신선도 판정(rankable_measured_level)은 라우터 시계(_freeze_router_clock)가
    아니라 **실제 now()** 를 쓴다. 그래서 여기서도 실제 시각으로 찍는다 — 고정 시각을 쓰면
    30분 신선도 창을 벗어나 조용히 degraded 로 떨어지고, 테스트는 아무것도 증명하지 못한다.
    """
    return {
        "level": level,
        "current_count": None,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "source": "merchant_seat",
        "evidence_tier": "verified",
        "is_stale": False,
    }


async def _same_spot_routes(_lat, _lng, destinations):
    """후보 전원에게 같은 경로를 준다 — 거리·경로 근거를 상수로 묶어 등급만 남긴다."""
    return [WalkingRoute(duration_min=5.0, distance_m=400.0, source="estimated") for _ in destinations]


def test_recommendations_rank_an_honest_broadcast_above_a_candidate_with_no_evidence(auth_client):
    # A: 좌석 '여유(0.15)' 를 방송한 가게 → measured_rules(대기 항이 시간비용에 붙는다)
    # B: 로그도 주변 신호도 없는 옆 가게 → degraded_rules(대기 0분)
    # 좌표·업종·쿠폰이 같으므로 남는 차이는 근거뿐이다.
    honest = _facility("honest", "cafe", 0.0004)
    silent = _facility("silent", "cafe", 0.0004)

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_facility", new=AsyncMock(return_value=ORIGIN_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities",
               new=AsyncMock(return_value=[ORIGIN_ROW, honest, silent])), \
         patch("app.routers.recommendations.fetch_congestion_map",
               new=AsyncMock(return_value={"honest": _fresh_seat_broadcast(0.15)})), \
         patch("app.routers.recommendations.get_walking_routes", new=_same_spot_routes), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source",
               new=AsyncMock(return_value=("사유", "template"))), \
         patch("app.routers.recommendations.supabase_client",
               new=FakeSupabase({"recommendations": [{"id": "rec-1"}]})):
        res = auth_client.post("/api/v1/recommendations", json=_reco_body())

    assert res.status_code == 200
    items = res.json()
    assert [item["facility"]["id"] for item in items] == ["honest", "silent"]
    assert items[0]["scoring_mode"] == "measured_rules"
    assert items[1]["scoring_mode"] == "degraded_rules"
    # 이 줄이 이 테스트의 핵심이다: 점수만 보면 여전히 무근거 후보가 높다.
    # 등급을 먼저 보지 않으면 위 순서가 그대로 뒤집힌다.
    assert items[1]["spot_score"] > items[0]["spot_score"]


def test_recommend_by_type_ranks_an_honest_broadcast_above_a_candidate_with_no_evidence(auth_client):
    # 같은 결함이 종류별 브라우즈에도 있었다. 한쪽만 고치면 같은 가게가 화면마다 다른 자리에 선다.
    honest = _facility("honest", "cafe", 0.0004)
    silent = _facility("silent", "cafe", 0.0004)

    with patch("app.routers.recommendations.fetch_user", new=AsyncMock(return_value=USER_ROW)), \
         patch("app.routers.recommendations.fetch_all_facilities",
               new=AsyncMock(return_value=[honest, silent])), \
         patch("app.routers.recommendations.fetch_congestion_map",
               new=AsyncMock(return_value={"honest": _fresh_seat_broadcast(0.15)})), \
         patch("app.routers.recommendations.get_walking_routes", new=_same_spot_routes), \
         patch.object(preference_vector_service, "get_user_vector", new=AsyncMock(return_value=UNIT_VECTOR)), \
         patch("app.routers.recommendations.generate_reason_with_source",
               new=AsyncMock(return_value=("사유", "template"))):
        res = auth_client.post("/api/v1/recommendations/by-type", json={
            "user_id": AUTH_USER_ID, "facility_type": "cafe",
            "user_lat": BASE_LAT, "user_lng": BASE_LNG,
        })

    assert res.status_code == 200
    items = res.json()
    assert [item["facility"]["id"] for item in items] == ["honest", "silent"]
    assert items[1]["spot_score"] > items[0]["spot_score"]


def test_course_slot_prefers_stronger_evidence_over_a_higher_score(auth_client):
    # 코스는 자리마다 따로 정렬한다. 여기 등급을 안 넣으면 추천 목록 1위와 코스 1번 정류지가
    # 서로 다른 가게가 된다 — 사용자에게는 같은 화면의 같은 추천이다.
    import contextlib
    from types import SimpleNamespace

    facs = [_facility("strong", "cafe", 0.0002), _facility("weak", "cafe", 0.0004)]

    async def _score(**kwargs):
        if kwargs["candidate_facility"]["id"] == "strong":
            return SimpleNamespace(score=0.60, breakdown={"scoring_mode": "measured_rules"})
        return SimpleNamespace(score=0.95, breakdown={"scoring_mode": "degraded_rules"})

    with contextlib.ExitStack() as stack:
        for p in _course_mocks(facs, score_mock=_score):
            stack.enter_context(p)
        res = auth_client.post("/api/v1/courses/recommend", json=_course_body(["cafe"]))

    assert res.status_code == 200
    stops = res.json()
    assert stops, "코스가 비면 정렬을 검증할 수 없다"
    # 점수는 weak(0.95) 이 높지만 근거는 strong(measured) 이 강하다.
    assert stops[0]["facility"]["id"] == "strong"
