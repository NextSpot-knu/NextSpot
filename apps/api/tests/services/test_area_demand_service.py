from datetime import datetime, timezone

import pytest

from app.services import area_demand_service as area


@pytest.mark.asyncio
async def test_parking_live_leads_and_tourism_is_statistical_prior(monkeypatch):
    async def parking(_lat, _lng):
        return {
            "level": 0.8,
            "observed_at": "2026-08-20T01:00:00+00:00",
            "radius_m": 2_000,
        }

    async def event(_lat, _lng, _arrival):
        return 0.0, None

    async def weather(_arrival=None):
        return None

    monkeypatch.setattr(area, "get_nearby_parking_signal", parking)
    monkeypatch.setattr(area, "get_event_congestion_boost", event)
    monkeypatch.setattr(area, "get_gyeongju_weather", weather)
    signal = await area.get_area_demand_signal(
        {
            "type": "cafe",
            "latitude": 35.838,
            "longitude": 129.21,
            "tourapi_concentration_rate": 40,
            "tourapi_concentration_source_rate": 62,
            "tourapi_concentration_basis": "대릉원",
            "tourapi_concentration_distance_m": 450,
            "tourapi_concentration_forecast_date": "2026-08-20",
        },
        datetime(2026, 8, 20, 1, tzinfo=timezone.utc),
    )
    assert signal is not None
    assert signal["level"] == pytest.approx(0.68)
    assert signal["mode"] == "live"
    assert signal["sources"] == ["parking", "tourism"]
    assert signal["observed_at"] == "2026-08-20T01:00:00+00:00"
    assert signal["parking_evidence"] == {
        "level": 0.8,
        "mode": "live",
        "observed_at": "2026-08-20T01:00:00+00:00",
        "radius_m": 2_000,
    }
    assert signal["tourism_evidence"] == {
        "reference_name": "대릉원",
        "distance_m": 450.0,
        "forecast_date": "2026-08-20",
        "relative_index": 62.0,
    }


@pytest.mark.asyncio
async def test_tourism_event_and_weather_adjust_without_claiming_live(monkeypatch):
    async def parking(_lat, _lng):
        return None

    async def event(_lat, _lng, _arrival):
        return 0.1, "경주 축제"

    async def weather(_arrival=None):
        return {
            "forecasts": [{
                "at": "2026-08-20T10:00:00+09:00",
                "temperature_c": 25,
                "precipitation_type": 1,
                "precipitation_probability": 80,
                "wind_speed_mps": 2,
            }]
        }

    monkeypatch.setattr(area, "get_nearby_parking_signal", parking)
    monkeypatch.setattr(area, "get_event_congestion_boost", event)
    monkeypatch.setattr(area, "get_gyeongju_weather", weather)
    signal = await area.get_area_demand_signal(
        {
            "type": "cafe",
            "latitude": 35.838,
            "longitude": 129.21,
            "tourapi_concentration_rate": 50,
        },
        datetime(2026, 8, 20, 1, tzinfo=timezone.utc),
    )
    assert signal is not None
    assert signal["level"] == pytest.approx(0.66)
    assert signal["mode"] == "statistical"
    assert signal["sources"] == ["tourism", "festival", "weather"]
    assert signal["event_title"] == "경주 축제"


@pytest.mark.asyncio
async def test_live_parking_is_not_claimed_for_arrival_more_than_30_minutes_away(monkeypatch):
    async def parking(_lat, _lng):
        return {"level": 0.8, "observed_at": "2026-08-20T01:00:00+00:00"}

    async def event(_lat, _lng, _arrival):
        return 0.0, None

    async def weather(_arrival=None):
        return None

    monkeypatch.setattr(area, "get_nearby_parking_signal", parking)
    monkeypatch.setattr(area, "get_event_congestion_boost", event)
    monkeypatch.setattr(area, "get_gyeongju_weather", weather)
    signal = await area.get_area_demand_signal(
        {
            "type": "cafe",
            "latitude": 35.838,
            "longitude": 129.21,
            "tourapi_concentration_rate": 40,
        },
        datetime(2026, 8, 20, 2, tzinfo=timezone.utc),
    )

    assert signal is not None
    assert signal["level"] == pytest.approx(0.4)
    assert signal["mode"] == "statistical"
    assert signal["sources"] == ["tourism"]
    assert signal["observed_at"] is None
    assert signal["parking_penalty_minutes"] == 0.0


@pytest.mark.asyncio
async def test_verified_history_fills_later_arrival_without_claiming_live(monkeypatch):
    async def parking(_lat, _lng):
        return {"level": 0.9, "observed_at": "2026-08-20T01:00:00+00:00"}

    async def history(_lat, _lng, _arrival):
        return {
            "level": 0.6, "mode": "forecast", "confidence": "medium",
            "observed_at": "2026-08-13T02:00:00+00:00", "sample_count": 8,
        }

    async def no_event(*_args):
        return 0.0, None

    async def no_weather(*_args):
        return None

    monkeypatch.setattr(area, "get_nearby_parking_signal", parking)
    monkeypatch.setattr(area, "get_historical_area_demand_forecast", history)
    monkeypatch.setattr(area, "get_event_congestion_boost", no_event)
    monkeypatch.setattr(area, "get_gyeongju_weather", no_weather)
    signal = await area.get_area_demand_signal(
        {
            "type": "cafe", "latitude": 35.838, "longitude": 129.21,
            "tourapi_concentration_rate": 40,
        },
        datetime(2026, 8, 20, 2, tzinfo=timezone.utc),
    )
    assert signal is not None
    assert signal["level"] == pytest.approx(0.54)
    assert signal["mode"] == "forecast"
    assert signal["sources"] == ["parking_history", "tourism"]
    assert signal["confidence"] == "medium"


@pytest.mark.asyncio
async def test_no_public_basis_returns_none_even_with_weather(monkeypatch):
    async def nothing(*_args, **_kwargs):
        return None

    async def no_event(*_args, **_kwargs):
        return 0.0, None

    monkeypatch.setattr(area, "get_nearby_parking_signal", nothing)
    monkeypatch.setattr(area, "get_event_congestion_boost", no_event)
    monkeypatch.setattr(area, "get_gyeongju_weather", nothing)
    signal = await area.get_area_demand_signal(
        {"type": "cafe", "latitude": 35.838, "longitude": 129.21},
        datetime(2026, 8, 20, 1, tzinfo=timezone.utc),
    )
    assert signal is None


def test_weather_beyond_the_forecast_window_is_not_used():
    weather = {"forecasts": [{"at": "2026-08-20T23:00:00+09:00", "precipitation_type": 1}]}
    assert area._weather_risk(weather, datetime(2026, 8, 20, 15, tzinfo=timezone.utc))
    assert not area._weather_risk(weather, datetime(2026, 8, 22, 5, tzinfo=timezone.utc))


@pytest.mark.asyncio
@pytest.mark.parametrize("rain_at, expected", [("11:00", 0.56), ("10:00", 0.5)])
async def test_weather_is_read_for_now_and_matched_to_arrival(monkeypatch, rain_at, expected):
    """날씨 캐시는 전역 하나다 — 도착 시각으로 채우면 /weather 의 '현재' 가 틀린다. 도착 칸은 예보 목록에서 고른다."""
    asked = []

    async def parking(_lat, _lng):
        return None

    async def history(*_args):
        return None

    async def no_event(*_args):
        return 0.0, None

    async def weather(now=None):
        asked.append(now)
        return {"forecasts": [
            {"at": f"2026-08-20T{clock}:00+09:00", "precipitation_type": int(clock == rain_at)}
            for clock in ("10:00", "11:00", "12:00")
        ]}

    monkeypatch.setattr(area, "get_nearby_parking_signal", parking)
    monkeypatch.setattr(area, "get_historical_area_demand_forecast", history)
    monkeypatch.setattr(area, "get_event_congestion_boost", no_event)
    monkeypatch.setattr(area, "get_gyeongju_weather", weather)
    signal = await area.get_area_demand_signal(
        {"type": "cafe", "latitude": 35.838, "longitude": 129.21, "tourapi_concentration_rate": 50},
        datetime(2026, 8, 20, 2, 10, tzinfo=timezone.utc),  # KST 11:10
    )

    assert asked == [None]
    assert signal is not None
    assert signal["level"] == pytest.approx(expected)
