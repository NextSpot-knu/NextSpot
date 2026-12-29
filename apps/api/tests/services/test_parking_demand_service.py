import asyncio

import httpx
import pytest

from app.services import parking_demand_service as parking


@pytest.fixture(autouse=True)
def _cold_caches(monkeypatch):
    """수집·갱신이 모듈 전역 캐시를 채운다 — 시험마다 콜드로 시작하고 끝나면 되돌린다."""
    not_checked = {"state": "not_checked", "checked_at": None, "error_code": None, "source": None}
    monkeypatch.setattr(parking, "_facility_cache", None)
    monkeypatch.setattr(parking, "_realtime_cache", None)
    monkeypatch.setattr(parking, "_facility_status", dict(not_checked))
    monkeypatch.setattr(parking, "_realtime_status", dict(not_checked))
    monkeypatch.setattr(parking, "_refresh_tasks", {})


def _response(body: str, content_type: str = "application/json") -> httpx.Response:
    return httpx.Response(200, text=body, headers={"content-type": content_type})


def test_parse_payload_accepts_official_xml():
    payload = parking._parse_payload(_response("""
        <response><header><resultCode>00</resultCode><resultMsg>OK</resultMsg></header>
        <body><items><item><prk_center_id>g1</prk_center_id></item></items>
        <totalCount>1</totalCount></body></response>
    """, "application/xml"))
    assert parking._result_code(payload) == "00"
    assert parking._items(payload) == [{"prk_center_id": "g1"}]
    assert parking._total_count(payload) == 1


def test_parse_payload_classifies_gateway_pseudo_json_without_leaking_body():
    with pytest.raises(parking.ParkingUpstreamError, match="upstream_rejected") as exc:
        parking._parse_payload(_response("{ result_desc:'fail', result_code:'-999', http_status:'200' }", "text/html"))
    assert str(exc.value) == "upstream_rejected"


def test_parse_payload_accepts_legacy_top_level_json():
    payload = parking._parse_payload(_response(
        '{"resultCode":"0","totalCount":"1","PrkSttusInfo":[{"prk_center_id":"g1"}]}'
    ))
    assert parking._result_code(payload) == "0"
    assert parking._items(payload) == [{"prk_center_id": "g1"}]
    assert parking._total_count(payload) == 1


def test_normalize_official_parking_fields_and_filter_gyeongju():
    rows = [
        {"prk_center_id": "g1", "prk_plce_nm": "대릉원 주차장", "prk_plce_adres": "경주시 황남동",
         "prk_plce_entrc_la": "35.838", "prk_plce_entrc_lo": "129.210"},
        {"prk_center_id": "s1", "prk_plce_nm": "서울", "prk_plce_adres": "서울시",
         "prk_plce_entrc_la": "37.5", "prk_plce_entrc_lo": "127.0"},
    ]
    assert parking.normalize_facilities(rows) == [{
        "id": "g1", "name": "대릉원 주차장", "latitude": 35.838, "longitude": 129.21,
    }]


def test_normalize_official_realtime_fields_clamps_available():
    rows = [
        {"prk_center_id": "g1", "pkfc_ParkingLots_total": "100", "pkfc_Available_ParkingLots_total": "25"},
        {"prk_center_id": "g2", "pkfc_ParkingLots_total": "10", "pkfc_Available_ParkingLots_total": "12"},
        {"prk_center_id": "bad", "pkfc_ParkingLots_total": "0", "pkfc_Available_ParkingLots_total": "0"},
    ]
    assert parking.normalize_realtime(rows) == {
        "g1": {"total": 100, "available": 25},
        "g2": {"total": 10, "available": 10},
    }


def test_normalize_gyeongju_its_uses_only_operating_live_details():
    facilities, realtime = parking.normalize_gyeongju_its(
        [
            {"FCLTS_SN": "87", "FCLTS_NM": "봉황대공영주차장", "X_CNTS": 129.2124,
             "Y_DNTS": 35.8403, "STTS": "Y"},
            {"FCLTS_SN": "92", "FCLTS_NM": "황리단길", "X_CNTS": 129.2100,
             "Y_DNTS": 35.8372, "STTS": "N"},
        ],
        {
            "87": {"TOT_PARKNG_NOPG": 95, "TOTAL_IMP_CNT": 55},
            "92": {"TOT_PARKNG_NOPG": 17, "TOTAL_IMP_CNT": 9},
        },
    )
    assert [facility["id"] for facility in facilities] == ["gyeongju-its:87", "gyeongju-its:92"]
    assert realtime == {"gyeongju-its:87": {"total": 95, "available": 55}}


@pytest.mark.asyncio
async def test_current_snapshot_contains_only_factual_live_lots(monkeypatch):
    async def fetch():
        return (
            [
                {"id": "gyeongju-its:87", "name": "봉황대", "latitude": 35.84, "longitude": 129.21},
                {"id": "gyeongju-its:92", "name": "미운영", "latitude": 35.83, "longitude": 129.20},
            ],
            {"gyeongju-its:87": {"total": 95, "available": 55}},
        )

    monkeypatch.setattr(parking, "_fetch_gyeongju_its", fetch)
    snapshot = await parking.fetch_current_gyeongju_parking_snapshot()

    assert snapshot["source"] == "gyeongju_its"
    assert snapshot["observed_at"].tzinfo is not None
    assert snapshot["lots"] == [{
        "source_lot_id": "gyeongju-its:87",
        "name": "봉황대",
        "latitude": 35.84,
        "longitude": 129.21,
        "total_spaces": 95,
        "available_spaces": 55,
    }]


@pytest.mark.asyncio
async def test_nearby_signal_uses_only_live_parking_within_radius(monkeypatch):
    now = parking.time.monotonic()
    monkeypatch.setattr(parking, "_facility_cache", (now, 300.0, [
        {"id": "near", "name": "가까운 주차장", "latitude": 35.838, "longitude": 129.210},
        {"id": "far", "name": "먼 주차장", "latitude": 36.0, "longitude": 129.210},
    ]))
    monkeypatch.setattr(parking, "_realtime_cache", (now, 300.0, {
            "near": {"total": 100, "available": 20},
            "far": {"total": 100, "available": 100},
    }))
    monkeypatch.setattr(parking, "_realtime_status", {"state": "available", "checked_at": "r", "error_code": None})
    signal = await parking.get_nearby_parking_signal(35.838, 129.210)
    assert signal is not None
    assert signal["level"] == pytest.approx(0.8)
    assert signal["parking_count"] == 1
    assert signal["available_spaces"] == 20


@pytest.mark.asyncio
async def test_coverage_status_distinguishes_no_gyeongju_realtime(monkeypatch):
    now = parking.time.monotonic()
    monkeypatch.setattr(parking.settings, "PARKING_API_KEY", "configured")
    monkeypatch.setattr(parking, "_facility_cache", (now, 300.0, [
        {"id": "g1", "name": "경주 주차장", "latitude": 35.838, "longitude": 129.210}
    ]))
    monkeypatch.setattr(parking, "_realtime_cache", (now, 300.0, {
        "other": {"total": 100, "available": 20}
    }))
    monkeypatch.setattr(parking, "_facility_status", {"state": "available", "checked_at": "f", "error_code": None})
    monkeypatch.setattr(parking, "_realtime_status", {
        "state": "available", "checked_at": "r", "error_code": None, "source": "gyeongju_its"
    })

    status = await parking.get_parking_coverage_status(35.838, 129.210)
    assert status["state"] == "no_gyeongju_realtime"
    assert status["available"] is False
    assert status["gyeongju_facility_count"] == 1
    assert status["gyeongju_realtime_count"] == 0


@pytest.mark.asyncio
async def test_cold_cache_does_not_wait_for_slow_upstream(monkeypatch):
    hold = asyncio.Event()
    started = 0

    async def slow_loader():
        nonlocal started
        started += 1
        await hold.wait()

    monkeypatch.setattr(parking.settings, "PARKING_API_KEY", "configured")
    monkeypatch.setattr(parking, "_facility_cache", None)
    monkeypatch.setattr(parking, "_realtime_cache", None)
    monkeypatch.setattr(parking, "_refresh_tasks", {})
    monkeypatch.setattr(parking, "_refresh_sources", slow_loader)

    assert await parking.get_nearby_parking_signal(35.838, 129.210) is None
    await asyncio.sleep(0)
    assert started == 1

    tasks = list(parking._refresh_tasks.values())
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


@pytest.mark.asyncio
async def test_refresh_sources_prefers_gyeongju_its(monkeypatch):
    facilities = [
        {"id": "gyeongju-its:87", "name": "봉황대공영주차장", "latitude": 35.84, "longitude": 129.21}
    ]
    realtime = {"gyeongju-its:87": {"total": 95, "available": 55}}

    async def city_source():
        return facilities, realtime

    async def national_source():
        raise AssertionError("national API must not run when city ITS succeeds")

    monkeypatch.setattr(parking, "_fetch_gyeongju_its", city_source)
    monkeypatch.setattr(parking, "_facilities_cached", national_source)
    monkeypatch.setattr(parking, "_realtime_cached", national_source)
    monkeypatch.setattr(parking, "_facility_cache", None)
    monkeypatch.setattr(parking, "_realtime_cache", None)

    await parking._refresh_sources()

    assert parking._facility_cache is not None
    assert parking._facility_cache[2] == facilities
    assert parking._realtime_cache is not None
    assert parking._realtime_cache[2] == realtime
    assert parking._realtime_status["source"] == "gyeongju_its"


@pytest.mark.asyncio
async def test_stale_cache_refresh_preserves_factual_metadata(monkeypatch):
    hold = asyncio.Event()

    async def slow_loader():
        await hold.wait()

    stale = parking.time.monotonic() - 600
    monkeypatch.setattr(parking, "_facility_cache", (stale, 300.0, [{"id": "lot"}]))
    monkeypatch.setattr(parking, "_realtime_cache", (stale, 300.0, {"lot": {"total": 10, "available": 4}}))
    monkeypatch.setattr(parking, "_facility_status", {
        "state": "available", "checked_at": "2026-08-20T12:00:00+00:00",
        "error_code": None, "source": "gyeongju_its",
    })
    monkeypatch.setattr(parking, "_realtime_status", {
        "state": "available", "checked_at": "2026-08-20T12:00:00+00:00",
        "error_code": None, "source": "gyeongju_its",
    })
    monkeypatch.setattr(parking, "_refresh_tasks", {})

    parking._start_refresh("sources", slow_loader)

    assert parking._facility_status["source"] == "gyeongju_its"
    assert parking._facility_status["checked_at"] == "2026-08-20T12:00:00+00:00"
    assert parking._realtime_status["source"] == "gyeongju_its"
    assert parking._realtime_status["checked_at"] == "2026-08-20T12:00:00+00:00"
    tasks = list(parking._refresh_tasks.values())
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


# ── 오래된 실시간 값은 지금 값으로 나가지 않는다 · 10분 수집이 캐시를 채운다 ─────────────────────

_CENTER = (35.8361, 129.2105)
_LOT = {"id": "gyeongju-its:87", "name": "봉황대", "latitude": 35.84, "longitude": 129.21}


def _city(monkeypatch, *, available=55, error=None):
    """경주시 ITS 대역. 돌려주는 목록의 길이가 부른 횟수다."""
    calls = []

    async def fetch():
        calls.append(1)
        if error is not None:
            raise error
        return [dict(_LOT)], {_LOT["id"]: {"total": 100, "available": available}}

    monkeypatch.setattr(parking, "_fetch_gyeongju_its", fetch)
    return calls


def _cached(monkeypatch, *, age_seconds, available=10):
    at = parking.time.monotonic() - age_seconds
    status = {"state": "available", "checked_at": "old", "error_code": None, "source": "gyeongju_its"}
    monkeypatch.setattr(parking, "_facility_cache", (at, parking._FACILITY_TTL, [dict(_LOT)]))
    monkeypatch.setattr(parking, "_realtime_cache", (
        at, parking._REALTIME_TTL, {_LOT["id"]: {"total": 100, "available": available}}
    ))
    monkeypatch.setattr(parking, "_facility_status", dict(status))
    monkeypatch.setattr(parking, "_realtime_status", dict(status))


async def _settle():
    await asyncio.gather(*parking._refresh_tasks.values(), return_exceptions=True)


@pytest.mark.asyncio
async def test_parking_lots_waits_once_instead_of_serving_an_expired_value_as_live(monkeypatch):
    _cached(monkeypatch, age_seconds=110 * 60)  # 운영에서 본 1시간 50분 전 값
    calls = _city(monkeypatch)

    first, second = await asyncio.gather(
        parking.get_nearby_parking_lots(*_CENTER), parking.get_nearby_parking_lots(*_CENTER)
    )

    assert [lot["available_spaces"] for lot in first["lots"]] == [55]
    assert first["lots"][0]["live"] is True and first["observed_at"] != "old"
    assert second == first
    assert len(calls) == 1  # 함께 온 요청은 같은 갱신 하나를 기다린다


@pytest.mark.asyncio
async def test_value_within_the_cap_is_served_without_waiting(monkeypatch):
    """10분 수집 사이의 값(갱신 수명 5분은 지났다)은 곧바로 나가고 갱신은 뒤에서 돈다."""
    _cached(monkeypatch, age_seconds=12 * 60)
    calls = _city(monkeypatch)

    result = await parking.get_nearby_parking_lots(*_CENTER)

    assert result["lots"][0]["available_spaces"] == 10 and result["lots"][0]["live"] is True
    assert calls == []
    await _settle()
    assert calls == [1] and parking._realtime_cache[2][_LOT["id"]]["available"] == 55


@pytest.mark.asyncio
async def test_expired_value_is_dropped_from_the_signal_without_blocking(monkeypatch):
    _cached(monkeypatch, age_seconds=110 * 60)
    calls = _city(monkeypatch)

    assert await parking.get_nearby_parking_signal(*_CENTER) is None
    assert calls == []  # 추천은 갱신을 기다리지 않는다
    status = await parking.get_parking_coverage_status(*_CENTER)
    assert status["state"] == "checking" and status["realtime_checked_at"] is None
    await _settle()
    signal = await parking.get_nearby_parking_signal(*_CENTER)
    assert signal["available_spaces"] == 55 and len(calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [parking.ParkingUpstreamError("city_its_timeout"), ValueError("nan")])
async def test_failed_refresh_does_not_make_every_call_wait(monkeypatch, error):
    _cached(monkeypatch, age_seconds=110 * 60)
    monkeypatch.setattr(parking, "_service_key", lambda: "")
    calls = _city(monkeypatch, error=error)

    for _ in range(3):
        result = await parking.get_nearby_parking_lots(*_CENTER)
        assert not any(lot["live"] for lot in result["lots"])
        assert result["state"] == "unavailable"
    assert len(calls) == 1  # 실패 수명(10분) 동안은 다시 묻지도 기다리지도 않는다


@pytest.mark.asyncio
async def test_parking_lots_gives_up_on_a_hanging_refresh(monkeypatch):
    _cached(monkeypatch, age_seconds=110 * 60)
    monkeypatch.setattr(parking, "_LOTS_WAIT_SECONDS", 0.05)

    async def hang():
        await asyncio.Event().wait()

    monkeypatch.setattr(parking, "_fetch_gyeongju_its", hang)
    result = await asyncio.wait_for(parking.get_nearby_parking_lots(*_CENTER), 5)

    assert result["state"] == "checking" and result["observed_at"] is None
    assert [lot["live"] for lot in result["lots"]] == [False]  # 위치만
    tasks = list(parking._refresh_tasks.values())
    assert len(tasks) == 1 and not tasks[0].done()  # 갱신은 뒤에서 이어진다
    tasks[0].cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


@pytest.mark.asyncio
async def test_collection_fills_the_request_cache(monkeypatch):
    calls = _city(monkeypatch)

    snapshot = await parking.fetch_current_gyeongju_parking_snapshot()
    lots = await parking.get_nearby_parking_lots(*_CENTER)
    signal = await parking.get_nearby_parking_signal(*_CENTER)

    assert snapshot["lots"][0]["available_spaces"] == 55
    assert lots["lots"][0]["available_spaces"] == signal["available_spaces"] == 55
    assert lots["source"] == signal["provider"] == "gyeongju_its" and lots["observed_at"]
    assert len(calls) == 1 and not parking._refresh_tasks


@pytest.mark.asyncio
@pytest.mark.parametrize("late", ["older_value", "city_failure", "national_failure"])
async def test_refresh_finishing_late_never_replaces_the_collected_value(monkeypatch, late):
    """요청이 띄운 갱신이 늦게 끝나도 그사이 수집이 넣은 새 값이 남는다."""
    _cached(monkeypatch, age_seconds=6 * 60)
    release = asyncio.Event()

    async def slow_city():
        await release.wait()
        if late != "older_value":
            raise parking.ParkingUpstreamError("city_its_timeout")
        return [dict(_LOT)], {_LOT["id"]: {"total": 100, "available": 99}}

    async def national_down(_endpoint):
        # 전국 API 를 묻기 시작한 뒤에야 수집이 끝난다.
        await parking.fetch_current_gyeongju_parking_snapshot()
        raise parking.ParkingUpstreamError("timeout")

    monkeypatch.setattr(parking, "_service_key", lambda: "key" if late == "national_failure" else "")
    monkeypatch.setattr(parking, "_fetch_pages", national_down)
    monkeypatch.setattr(parking, "_fetch_gyeongju_its", slow_city)
    refresh = asyncio.create_task(parking._refresh_sources())
    await asyncio.sleep(0.03)  # 수집이 더 늦게 시작한다(Windows monotonic 눈금 ~16ms)
    _city(monkeypatch, available=55)
    if late != "national_failure":
        await parking.fetch_current_gyeongju_parking_snapshot()
    release.set()
    await refresh

    assert parking._realtime_cache[2] == {_LOT["id"]: {"total": 100, "available": 55}}
    assert parking._realtime_status["state"] == "available" and parking._realtime_status["source"] == "gyeongju_its"
    assert [facility["id"] for facility in parking._facility_cache[2]] == [_LOT["id"]]
