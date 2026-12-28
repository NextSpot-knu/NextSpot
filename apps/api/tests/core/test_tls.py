"""외부 호출은 인증서 묶음을 매번 다시 읽지 않는다 — 읽는 동안 이벤트 루프가 멈춘다."""

import ssl

import httpx
import pytest

from app.services import (
    kakao_place_search_service,
    parking_demand_service,
    restroom_service,
    weather_service,
)


@pytest.mark.asyncio
async def test_outgoing_calls_never_build_a_tls_context(monkeypatch):
    parking_demand_service._gyeongju_its_tls_context()  # 첫 호출에서 한 번만 만든다
    built, sent = [], []
    real = ssl.create_default_context

    def counting(*args, **kwargs):
        built.append(1)
        return real(*args, **kwargs)

    async def offline(self, _request, **_kwargs):
        sent.append(1)
        raise httpx.ConnectError("offline")

    monkeypatch.setattr(ssl, "create_default_context", counting)
    monkeypatch.setattr(httpx.AsyncClient, "send", offline)
    monkeypatch.setattr(weather_service, "_cache", None)
    for module, name in (
        (weather_service, "KMA_API_KEY"), (restroom_service, "KAKAO_REST_API_KEY"),
        (parking_demand_service, "PARKING_API_KEY"),
    ):
        monkeypatch.setattr(module.settings, name, "k")

    assert await weather_service.get_gyeongju_weather() is None
    assert await restroom_service.find_nearby_restrooms(35.83, 129.21) == []
    assert await kakao_place_search_service.search_kakao_places("국밥") == []
    with pytest.raises(parking_demand_service.ParkingUpstreamError):
        await parking_demand_service._fetch_gyeongju_its()
    with pytest.raises(parking_demand_service.ParkingUpstreamError):
        await parking_demand_service._fetch_pages("x")

    assert len(sent) == 5
    assert built == []
