"""실시간 키워드 게이트웨이(search 라우터) 테스트 — 실제 DB/TourAPI 호출 없이
레이트리밋·무해 폴백·관리자 가드·승인(단건 인제스트) 흐름을 검증한다.

이 라우터는 아직 app/main.py 에 등록되지 않았다(통합 단계에서 배선 예정 —
test_merchant.py 와 동일 관례로 search.router 만 얹은 독립 테스트 앱을 쓴다).
"""
from unittest.mock import AsyncMock, patch

import pytest
from tests.conftest import admin_headers as conftest_admin_headers
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.config import settings
from app.routers import search
from app.routers.search import transform_keyword_item
from app.services import search_rewrite_service

# test_routers.py 의 공용 Fake(체이닝 흡수 + table별 canned)를 재사용한다.
from tests.routers.test_routers import FakeSupabase


def _admin_headers(sub: str | None = None) -> dict:
    # 관리자 판정은 JWT + users.role 이다(공유 토큰 가드 폐지).
    return conftest_admin_headers(sub)


@pytest.fixture
def client():
    test_app = FastAPI()
    test_app.include_router(search.router)
    with TestClient(test_app) as c:
        yield c


@pytest.fixture(autouse=True)
def _reset_rate_limit_state():
    """전역 인메모리 레이트리밋·재작성 예산·TourAPI 목록 캐시를 테스트마다 격리(reports.py 관례 미러)."""
    search._search_hits.clear()
    search._place_search_hits.clear()
    search._ingest_hits.clear()
    search._rewrite_hits.clear()
    search.tourapi._list_cache.clear()
    search_rewrite_service._budget_day = None
    search_rewrite_service._budget_used = 0
    yield
    search._search_hits.clear()
    search._place_search_hits.clear()
    search._ingest_hits.clear()
    search._rewrite_hits.clear()
    search.tourapi._list_cache.clear()
    search_rewrite_service._budget_day = None
    search_rewrite_service._budget_used = 0


def _payload(items: list[dict]) -> dict:
    return {
        "response": {
            "header": {"resultCode": "0000", "resultMsg": "OK"},
            "body": {"items": {"item": items}, "totalCount": len(items)},
        }
    }


# =========================================================================
# 스파이 Fake — insert/update/upsert 호출과 인자를 기록(승인 흐름 회귀 검증용)
# =========================================================================

class _FakeResult:
    def __init__(self, data):
        self.data = data


class SpyTable:
    def __init__(self, data, calls: list, table_name: str):
        self._data = data
        self._calls = calls
        self._table = table_name

    def insert(self, payload):
        self._calls.append((self._table, "insert", payload))
        return self

    def update(self, payload):
        self._calls.append((self._table, "update", payload))
        return self

    def upsert(self, payload, **kwargs):
        self._calls.append((self._table, "upsert", payload, kwargs))
        return self

    def eq(self, column, value):
        self._calls.append((self._table, "eq", column, value))
        return self

    def __getattr__(self, _name):
        def _chain(*_a, **_k):
            return self
        return _chain

    def execute(self):
        return _FakeResult(self._data)


class SpySupabase:
    def __init__(self, tables: dict):
        self._tables = tables
        self.calls: list = []

    def table(self, name: str) -> SpyTable:
        return SpyTable(self._tables.get(name, []), self.calls, name)


class RaisingFakeTable:
    def __init__(self, error: Exception):
        self._error = error

    def __getattr__(self, _name):
        def _chain(*_a, **_k):
            return self
        return _chain

    def execute(self):
        raise self._error


class RaisingFakeSupabase:
    """모든 테이블 접근이 지정된 예외를 던진다 — 마이그레이션 미적용(테이블 부재) 시뮬레이션."""

    def __init__(self, error: Exception):
        self._error = error

    def table(self, _name: str) -> RaisingFakeTable:
        return RaisingFakeTable(self._error)


_MISSING_TABLE_ERROR = Exception('relation "public.admin_ingest_requests" does not exist')


# =========================================================================
# 1. transform_keyword_item — 순수 함수
# =========================================================================

def test_transform_keyword_item_happy_path():
    item = {
        "contentid": "500001", "title": "불국사", "addr1": "경상북도 경주시 불국로 385",
        "mapx": "129.3320", "mapy": "35.7898", "contenttypeid": "12",
        "firstimage": "http://tong.visitkorea.or.kr/f.jpg",
    }
    parsed = transform_keyword_item(item)
    assert parsed is not None
    assert parsed.contentid == "500001"
    assert parsed.title == "불국사"
    assert parsed.contenttypeid == 12
    assert parsed.mapx == 129.332 and parsed.mapy == 35.7898
    assert parsed.firstimage == "https://tong.visitkorea.or.kr/f.jpg"  # http → https 승격


def test_transform_keyword_item_missing_required_fields():
    assert transform_keyword_item({"contentid": "1", "title": "  "}) is None
    assert transform_keyword_item({"contentid": "", "title": "이름만"}) is None
    assert transform_keyword_item("not-a-dict") is None


def test_transform_keyword_item_zero_coords_and_bad_ctid():
    parsed = transform_keyword_item({
        "contentid": "1", "title": "좌표미상", "mapx": "0", "mapy": "0", "contenttypeid": "abc",
    })
    assert parsed is not None
    assert parsed.mapx is None and parsed.mapy is None
    assert parsed.contenttypeid is None


# =========================================================================
# 2. GET /api/v1/search/keyword — 레이트리밋 + 무해 폴백 + 행복 경로
# =========================================================================

def test_search_keyword_unavailable_fallback(client):
    with patch.object(search.tourapi, "search_keyword", AsyncMock(side_effect=RuntimeError("TOURAPI_KEY 없음"))):
        res = client.get("/api/v1/search/keyword", params={"q": "불국사"})
    assert res.status_code == 200
    # P1-3 관찰 필드 포함 — unavailable 위에서는 재작성 미평가(llm_status=None, rewritten=False).
    assert res.json() == {"items": [], "source": "unavailable", "rewritten": False, "llm_status": None}


def test_search_keyword_happy_path_caps_at_five():
    items = [
        {"contentid": str(i), "title": f"장소{i}", "addr1": "경주", "mapx": "129.2", "mapy": "35.8",
         "contenttypeid": "12"}
        for i in range(8)
    ]
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload(items))) as mock:
        test_app = FastAPI()
        test_app.include_router(search.router)
        with TestClient(test_app) as c:
            res = c.get("/api/v1/search/keyword", params={"q": "황리단길"})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "tourapi"
    assert len(body["items"]) == 5  # 상위 5개 캡
    # 경주 지역 필터(법정동 lDongRegnCd=47/lDongSignguCd=130) + rows=5 가 실제로 전달되는지 회귀 방지.
    # 구 코드(35/2)는 보내지 않는다 — 구 코드가 빈 레코드(골굴사 127693)가 0건이 된다(2026-10-06 실측).
    kwargs = mock.await_args.kwargs
    assert kwargs["ldong_regn_cd"] == 47 and kwargs["ldong_signgu_cd"] == 130 and kwargs["rows"] == 5
    assert kwargs.get("area_code") is None and kwargs.get("sigungu_code") is None


def test_search_keyword_sends_ldong_codes_to_tourapi(client):
    """라우터 → 클라이언트 → 실제 쿼리 파라미터까지: 법정동 코드만 실리고 구 코드는 빠진다."""
    get_mock = AsyncMock(return_value=_payload([_kw_item("127693", "골굴사(경주)")]))
    with patch.object(search.tourapi, "_get", get_mock):
        res = client.get("/api/v1/search/keyword", params={"q": "골굴사"})
    assert res.status_code == 200
    assert [it["contentid"] for it in res.json()["items"]] == ["127693"]
    endpoint, params = get_mock.await_args.args
    assert endpoint == "searchKeyword2"
    assert params["keyword"] == "골굴사"
    assert params["lDongRegnCd"] == 47 and params["lDongSignguCd"] == 130
    assert params.get("areaCode") is None and params.get("sigunguCode") is None


def test_search_keyword_keeps_only_gyeongju_items(client):
    """법정동 필터를 TourAPI 가 무시해도 경주 밖 장소는 걸러진다(주소 우선, 주소가 없으면 좌표)."""
    items = [
        # 주소가 포항이면 좌표가 경주 사각형 안이어도 버린다(사각형은 포항 남부와 겹친다).
        {"contentid": "1", "title": "포항 절", "addr1": "경상북도 포항시 남구 오천읍", "mapx": "129.40", "mapy": "35.96"},
        {"contentid": "2", "title": "골굴사(경주)", "addr1": "경상북도 경주시 문무대왕면 기림로 101-5",
         "mapx": "129.406572", "mapy": "35.802359"},
        {"contentid": "3", "title": "주소 없음·경주 좌표", "mapx": "129.2247", "mapy": "35.8350"},
        {"contentid": "4", "title": "주소 없음·서울 좌표", "mapx": "126.9780", "mapy": "37.5665"},
        {"contentid": "5", "title": "주소·좌표 모두 없음"},
        {"contentid": "6", "title": "경북 약칭 주소", "addr1": "경북 경주시 양북면", "mapx": "0", "mapy": "0"},
    ]
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload(items))):
        res = client.get("/api/v1/search/keyword", params={"q": "절"})
    assert res.status_code == 200
    assert [it["contentid"] for it in res.json()["items"]] == ["2", "3", "6"]


def test_empty_keyword_payload_is_not_cached(client):
    """0건 응답은 캐시하지 않는다 — 같은 검색어를 다시 치면 TourAPI 에 다시 묻는다."""
    get_mock = AsyncMock(return_value=_payload([]))
    with patch.object(search.tourapi, "_get", get_mock):
        first = client.get("/api/v1/search/keyword", params={"q": "골굴사"})
        second = client.get("/api/v1/search/keyword", params={"q": "골굴사"})
    assert first.json()["items"] == [] and second.json()["items"] == []
    assert get_mock.await_count == 2


def test_keyword_hit_payload_is_still_cached(client):
    """결과가 있는 응답은 그대로 24h 캐시된다 — 같은 검색어의 두 번째 요청은 TourAPI 를 부르지 않는다."""
    get_mock = AsyncMock(return_value=_payload([_kw_item("127693", "골굴사(경주)")]))
    with patch.object(search.tourapi, "_get", get_mock):
        first = client.get("/api/v1/search/keyword", params={"q": "골굴사"})
        second = client.get("/api/v1/search/keyword", params={"q": "골굴사"})
    assert first.json()["items"] == second.json()["items"] != []
    assert get_mock.await_count == 1


def test_search_keyword_rate_limited_after_twelve_calls(client):
    """IP 당 분당 12회 — 12번째까지 200, 13번째는 429(재검색 여유를 두되 무인증 남용은 막는다)."""
    with patch.object(search.tourapi, "search_keyword", AsyncMock(side_effect=RuntimeError("no key"))):
        for _ in range(12):
            ok = client.get("/api/v1/search/keyword", params={"q": "황리단길"})
            assert ok.status_code == 200
        limited = client.get("/api/v1/search/keyword", params={"q": "황리단길"})
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers


def test_search_keyword_missing_query_422(client):
    res = client.get("/api/v1/search/keyword")
    assert res.status_code == 422


def test_search_places_returns_exact_kakao_record(client):
    item = {
        "place_id": "1526605585", "name": "테라로사 경주점", "type": "cafe",
        "latitude": 35.829669, "longitude": 129.209947,
        "address": "경북 경주시 포석로 988", "phone": None,
        "place_url": "https://place.map.kakao.com/1526605585",
        "category_name": "음식점 > 카페",
    }
    with patch.object(
        search.kakao_place_search_service,
        "search_kakao_places",
        AsyncMock(return_value=[item]),
    ):
        response = client.get("/api/v1/search/places", params={"q": "테라로사"})
    assert response.status_code == 200
    assert response.json() == {"items": [item], "source": "kakao"}


# =========================================================================
# 2b. P1-3 — 검색 0건 LLM 질의 재작성 폴백 (LLM·TourAPI 전부 mock)
# =========================================================================

def _kw_item(cid: str, title: str) -> dict:
    return {"contentid": cid, "title": title, "addr1": "경주", "mapx": "129.2", "mapy": "35.8",
            "contenttypeid": "12"}


def _keyword_responses(mapping: dict[str, dict]):
    """키워드별 canned 응답 fake — 미등록 키워드는 0건 정상 응답."""
    calls: list[str] = []

    async def _fake(keyword, **_kwargs):
        calls.append(keyword)
        return mapping.get(keyword, _payload([]))

    return _fake, calls


def test_rewrite_triggers_on_zero_hit_and_merges_dedup(client, monkeypatch):
    """0건 + 정상 응답일 때만 재작성 발동 — 재작성어별 재검색 결과를 contentid dedup 병합."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    monkeypatch.setattr(
        search.search_rewrite_service, "rewrite_query",
        AsyncMock(return_value=["어린이 체험", "공원"]),
    )
    fake, calls = _keyword_responses({
        "어린이 체험": _payload([_kw_item("100", "경주 어린이 체험장")]),
        # "100" 은 중복(dedup 대상), "200" 만 신규 병합
        "공원": _payload([_kw_item("100", "경주 어린이 체험장"), _kw_item("200", "황성공원")]),
    })
    with patch.object(search.tourapi, "search_keyword", fake):
        res = client.get("/api/v1/search/keyword", params={"q": "애들이 뛰어놀 만한 데"})
    assert res.status_code == 200
    body = res.json()
    assert body["source"] == "tourapi"
    assert body["rewritten"] is True
    assert body["llm_status"] == "llm"
    assert [it["contentid"] for it in body["items"]] == ["100", "200"]  # 중복 contentid 제거 병합
    # 원 질의 우선 검색 1회 + 재작성어 2회(지역 고정 재호출)
    assert calls[0] == "애들이 뛰어놀 만한 데"
    assert sorted(calls[1:]) == ["공원", "어린이 체험"]


def test_rewrite_research_uses_same_gyeongju_filter(client, monkeypatch):
    """재작성어 재검색도 원 검색과 같은 법정동 코드를 쓰고, 경주 밖 결과는 같은 규칙으로 버린다."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", AsyncMock(return_value=["사찰"]))
    seen_kwargs: list[dict] = []

    async def _fake(keyword, **kwargs):
        seen_kwargs.append(kwargs)
        if keyword == "사찰":
            return _payload([
                _kw_item("10", "기림사"),
                {"contentid": "11", "title": "보경사", "addr1": "경상북도 포항시 북구 송라면",
                 "mapx": "129.33", "mapy": "36.25"},
            ])
        return _payload([])

    with patch.object(search.tourapi, "search_keyword", _fake):
        res = client.get("/api/v1/search/keyword", params={"q": "조용한 절"})
    body = res.json()
    assert body["rewritten"] is True
    assert [it["contentid"] for it in body["items"]] == ["10"]
    assert len(seen_kwargs) == 2
    for kwargs in seen_kwargs:
        assert kwargs["ldong_regn_cd"] == 47 and kwargs["ldong_signgu_cd"] == 130
        assert kwargs.get("area_code") is None and kwargs.get("sigungu_code") is None


def test_rewrite_not_attempted_when_items_found(client, monkeypatch):
    """원 질의가 1건이라도 있으면 재작성 미발동(주 경로 무개입) — 관찰 필드도 미설정."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    rewrite_mock = AsyncMock(side_effect=AssertionError("호출되면 안 됨"))
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", rewrite_mock)
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([_kw_item("1", "불국사")]))):
        res = client.get("/api/v1/search/keyword", params={"q": "불국사"})
    body = res.json()
    assert body["source"] == "tourapi" and len(body["items"]) == 1
    assert body["rewritten"] is False and body["llm_status"] is None
    assert rewrite_mock.await_count == 0


def test_rewrite_not_attempted_on_unavailable(client, monkeypatch):
    """TourAPI 장애(source=unavailable) 위에는 LLM 을 쌓지 않는다."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    rewrite_mock = AsyncMock(side_effect=AssertionError("호출되면 안 됨"))
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", rewrite_mock)
    with patch.object(search.tourapi, "search_keyword", AsyncMock(side_effect=RuntimeError("장애"))):
        res = client.get("/api/v1/search/keyword", params={"q": "불국사"})
    assert res.json() == {"items": [], "source": "unavailable", "rewritten": False, "llm_status": None}
    assert rewrite_mock.await_count == 0


def test_rewrite_llm_failure_keeps_empty_result(client, monkeypatch):
    """LLM None(실패/파싱실패/전량 탈락) → 현행 빈 결과 그대로(에러 승격 0)."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", AsyncMock(return_value=None))
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        res = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
    assert res.json() == {"items": [], "source": "tourapi", "rewritten": False, "llm_status": "llm_failed"}


def test_rewrite_disabled_without_llm_key(client):
    """conftest 가 UPSTAGE_API_KEY="" 고정 — 기본은 disabled 로 현행 빈 결과(기존 동작 불변)."""
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        res = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
    assert res.json() == {"items": [], "source": "tourapi", "rewritten": False, "llm_status": "disabled"}


def test_rewrite_all_zero_hits_stays_empty(client, monkeypatch):
    """재작성어 전부 0건 → 빈 결과(rewritten=False — 재작성 결과가 쓰이지 않았다)."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    monkeypatch.setattr(
        search.search_rewrite_service, "rewrite_query", AsyncMock(return_value=["공원", "체험"])
    )
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        res = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
    body = res.json()
    assert body["items"] == [] and body["rewritten"] is False and body["llm_status"] == "llm"


def test_rewrite_daily_budget_cap_blocks_llm(client, monkeypatch):
    """전역 일일 예산 캡 도달 시 LLM 미호출(gated) — 응답은 현행 빈 결과(무해)."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    monkeypatch.setattr(settings, "SEARCH_REWRITE_DAILY_BUDGET", 1)
    rewrite_mock = AsyncMock(return_value=None)
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", rewrite_mock)
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        first = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
        second = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
    assert first.json()["llm_status"] == "llm_failed"  # 예산 1회 소비 후 LLM 호출됨
    assert second.json() == {"items": [], "source": "tourapi", "rewritten": False, "llm_status": "gated"}
    assert rewrite_mock.await_count == 1  # 캡 도달 이후 LLM 미호출


def test_rewrite_rate_limit_is_tighter_and_separate(client, monkeypatch):
    """재작성 전용 리밋(분당 2회)은 검색 12/min 과 별도 — 초과 시 429 없이 LLM 만 스킵(gated)."""
    monkeypatch.setattr(search.llm_client, "is_enabled", lambda: True)
    rewrite_mock = AsyncMock(return_value=None)
    monkeypatch.setattr(search.search_rewrite_service, "rewrite_query", rewrite_mock)
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        for _ in range(2):
            ok = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
            assert ok.status_code == 200 and ok.json()["llm_status"] == "llm_failed"
        third = client.get("/api/v1/search/keyword", params={"q": "이상한질의"})
    assert third.status_code == 200  # 429 승격 없음
    assert third.json()["llm_status"] == "gated"
    assert rewrite_mock.await_count == 2


def test_client_ip_uses_last_xff_value(client):
    """XFF 마지막 값 통일(§-14 백로그) — 첫 값 위조로 분당 제한을 우회할 수 없다."""
    with patch.object(search.tourapi, "search_keyword", AsyncMock(return_value=_payload([]))):
        for i in range(12):
            ok = client.get(
                "/api/v1/search/keyword", params={"q": "불국사"},
                headers={"x-forwarded-for": f"10.0.0.{i}, 203.0.113.9"},  # 첫 값만 매번 위조
            )
            assert ok.status_code == 200
        limited = client.get(
            "/api/v1/search/keyword", params={"q": "불국사"},
            headers={"x-forwarded-for": "10.9.9.9, 203.0.113.9"},
        )
    assert limited.status_code == 429  # 마지막 값(203.0.113.9) 기준으로 집계됐다는 증거


# =========================================================================
# 3. POST /api/v1/search/ingest-request — 큐잉 + 레이트리밋 + 테이블 부재 폴백
# =========================================================================

def test_ingest_request_happy_path_upserts_pending(client):
    spy = SpySupabase({"admin_ingest_requests": [{"id": "req-1"}]})
    with patch("app.routers.search.supabase_admin", new=spy):
        res = client.post(
            "/api/v1/search/ingest-request",
            json={"contentid": "500001", "name": "불국사", "content_type_id": 12},
        )
    assert res.status_code == 200
    assert res.json() == {"success": True}
    upsert_calls = [c for c in spy.calls if c[0] == "admin_ingest_requests" and c[1] == "upsert"]
    assert len(upsert_calls) == 1
    _, _, payload, kwargs = upsert_calls[0]
    assert payload["contentid"] == "500001" and payload["status"] == "pending"
    assert kwargs.get("on_conflict") == "contentid" and kwargs.get("ignore_duplicates") is True


def test_ingest_request_rate_limited_after_three_calls(client):
    spy = FakeSupabase({"admin_ingest_requests": [{"id": "req-1"}]})
    with patch("app.routers.search.supabase_admin", new=spy):
        for _ in range(3):
            ok = client.post("/api/v1/search/ingest-request", json={"contentid": "c1", "name": "x"})
            assert ok.status_code == 200
        limited = client.post("/api/v1/search/ingest-request", json={"contentid": "c1", "name": "x"})
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers


def test_ingest_request_table_missing_returns_503_not_500(client):
    with patch("app.routers.search.supabase_admin", new=RaisingFakeSupabase(_MISSING_TABLE_ERROR)):
        res = client.post("/api/v1/search/ingest-request", json={"contentid": "c1", "name": "x"})
    assert res.status_code == 503
    assert "마이그레이션" in res.json()["detail"]


@pytest.mark.parametrize("message", [
    'column admin_ingest_requests.requested_by does not exist',
    "Could not find the 'requested_by' column of 'admin_ingest_requests' in the schema cache",
    'function public.touch_ingest_request() does not exist',
])
def test_ingest_request_missing_column_or_function_is_not_a_missing_table(client, message):
    """컬럼·함수 부재는 테이블 마이그레이션 안내(503)로 돌리지 않는다 — 조치가 다르다."""
    with patch("app.routers.search.supabase_admin", new=RaisingFakeSupabase(Exception(message))):
        res = client.post("/api/v1/search/ingest-request", json={"contentid": "c1", "name": "x"})
    assert res.status_code == 500
    assert "마이그레이션" not in res.json()["detail"]


def test_ingest_request_invalid_body_422(client):
    res = client.post("/api/v1/search/ingest-request", json={"name": "이름만"})
    assert res.status_code == 422


# =========================================================================
# 4. GET /api/v1/search/ingest-requests — 관리자 가드 + 목록
# =========================================================================

def test_ingest_requests_list_no_header_401(client):
    res = client.get("/api/v1/search/ingest-requests")
    assert res.status_code == 401


def test_ingest_requests_list_ok(client):
    pending = [
        {"id": "req-1", "contentid": "500001", "name": "불국사", "status": "pending",
         "created_at": "2026-07-15T01:00:00+00:00"},
    ]
    with patch("app.routers.search.supabase_admin", new=FakeSupabase({"admin_ingest_requests": pending})):
        res = client.get("/api/v1/search/ingest-requests", headers=_admin_headers())
    assert res.status_code == 200
    assert res.json() == pending


def test_ingest_requests_list_invalid_status_422(client):
    res = client.get(
        "/api/v1/search/ingest-requests", params={"status": "archived"}, headers=_admin_headers()
    )
    assert res.status_code == 422


def test_ingest_requests_list_table_missing_returns_503_not_500(client):
    with patch("app.routers.search.supabase_admin", new=RaisingFakeSupabase(_MISSING_TABLE_ERROR)):
        res = client.get("/api/v1/search/ingest-requests", headers=_admin_headers())
    assert res.status_code == 503


# =========================================================================
# 5. POST /api/v1/search/ingest-requests/approve — 단건 인제스트 승인
# =========================================================================

def _common_item(**over) -> dict:
    base = {
        "contentid": "500001",
        "contenttypeid": "12",
        "title": "테스트 관광지",
        "addr1": "경상북도 경주시 어딘가",
        "mapx": "129.2105",
        "mapy": "35.8361",
        "cat1": "A01", "cat2": "A0101", "cat3": "A01010100",
        "firstimage": "http://tong.visitkorea.or.kr/f.jpg",
        "tel": "054-000-0000",
        "overview": "테스트 개요입니다.",
        "homepage": '<a href="http://example.com" target="_blank">예시</a>',
    }
    base.update(over)
    return base


def _intro_item(**over) -> dict:
    base = {
        "usetime": "09:00-18:00", "restdate": "연중무휴",
        "parking": "가능", "chkbabycarriage": "가능", "chkpet": "불가", "chkcreditcard": "가능",
        "accomcount": "1,000",
    }
    base.update(over)
    return base


def test_approve_requires_admin_401(client):
    res = client.post("/api/v1/search/ingest-requests/approve", json={"id": "req-1"})
    assert res.status_code == 401


def test_approve_request_not_found_404(client):
    with patch("app.routers.search.supabase_admin", new=FakeSupabase({"admin_ingest_requests": []})):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "ghost"}
        )
    assert res.status_code == 404


def test_approve_happy_path_ingests_and_marks_approved(client):
    pending_row = {
        "id": "req-1", "contentid": "500001", "name": "테스트 관광지",
        "content_type_id": 12, "status": "pending",
    }
    spy = SpySupabase({
        "admin_ingest_requests": [pending_row],
        "facilities": [],
    })
    with patch("app.routers.search.supabase_admin", new=spy), \
         patch.object(search.tourapi, "detail_common", AsyncMock(return_value=_payload([_common_item()]))), \
         patch.object(search.tourapi, "detail_intro", AsyncMock(return_value=_payload([_intro_item()]))):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "req-1"}
        )

    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["contentid"] == "500001"
    assert body["name"] == "테스트 관광지"

    assert body["already_exists"] is False

    # facilities 에 새 행이 들어갔는지
    fac_inserts = [c for c in spy.calls if c[0] == "facilities" and c[1] == "insert"]
    assert len(fac_inserts) == 1
    assert fac_inserts[0][2]["contentid"] == "500001"
    assert fac_inserts[0][2]["type"] == "attraction"  # contenttypeid=12

    # admin_ingest_requests 상태가 approved 로 갱신됐는지
    status_updates = [
        c for c in spy.calls if c[0] == "admin_ingest_requests" and c[1] == "update"
    ]
    assert len(status_updates) == 1
    assert status_updates[0][2]["status"] == "approved"
    assert status_updates[0][2]["approved_at"] is not None


def test_approve_of_an_existing_place_leaves_its_row_alone(client):
    """이미 있는 장소를 덮으면 features 에 쌓인 값(사장님 사진·카카오 장소 번호·숨김 표시)이 사라진다."""
    spy = SpySupabase({
        "admin_ingest_requests": [{"id": "req-1", "contentid": "500001", "name": "테스트 관광지", "status": "pending"}],
        "facilities": [{"contentid": "500001"}],
    })
    with patch("app.routers.search.supabase_admin", new=spy), \
         patch.object(search.tourapi, "detail_common", AsyncMock(return_value=_payload([_common_item()]))), \
         patch.object(search.tourapi, "detail_intro", AsyncMock(return_value=_payload([_intro_item()]))), \
         patch.object(search, "_contentid_outside_public_region", lambda _contentid: False):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "req-1"}
        )

    assert res.status_code == 200
    assert res.json()["already_exists"] is True
    assert not [c for c in spy.calls if c[0] == "facilities" and c[1] in ("insert", "update", "upsert")]
    # 요청은 처리된 것으로 닫힌다.
    assert [c[2]["status"] for c in spy.calls if c[0] == "admin_ingest_requests" and c[1] == "update"] == ["approved"]


def test_approve_already_approved_is_idempotent_no_tourapi_call(client):
    approved_row = {"id": "req-1", "contentid": "500001", "name": "이미승인", "status": "approved"}
    with patch("app.routers.search.supabase_admin", new=FakeSupabase({"admin_ingest_requests": [approved_row]})), \
         patch.object(search.tourapi, "detail_common", AsyncMock(side_effect=AssertionError("호출되면 안 됨"))):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "req-1"}
        )
    assert res.status_code == 200
    assert res.json()["already_approved"] is True


def test_approve_detail_common_failure_keeps_pending(client):
    pending_row = {"id": "req-1", "contentid": "500001", "name": "테스트", "status": "pending"}
    spy = SpySupabase({"admin_ingest_requests": [pending_row]})
    with patch("app.routers.search.supabase_admin", new=spy), \
         patch.object(search.tourapi, "detail_common", AsyncMock(side_effect=search.tourapi.TourAPIError("실패"))):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "req-1"}
        )
    assert res.status_code == 502
    # 실패했으므로 admin_ingest_requests 상태 갱신이 절대 호출되지 않아야 한다(pending 유지).
    assert not [c for c in spy.calls if c[0] == "admin_ingest_requests" and c[1] == "update"]


def test_approve_table_missing_returns_503_not_500(client):
    with patch("app.routers.search.supabase_admin", new=RaisingFakeSupabase(_MISSING_TABLE_ERROR)):
        res = client.post(
            "/api/v1/search/ingest-requests/approve", headers=_admin_headers(), json={"id": "req-1"}
        )
    assert res.status_code == 503
