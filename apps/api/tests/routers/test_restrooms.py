"""화장실 찾기 라우터 — 로그인 없이 카카오를 부르므로 IP 당 횟수를 제한한다."""

from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers import restrooms


def test_over_the_limit_answers_unavailable_without_calling_kakao(monkeypatch):
    search = AsyncMock(return_value=[{"id": "1"}])
    monkeypatch.setattr(restrooms, "find_nearby_restrooms", search)
    monkeypatch.setattr(restrooms, "_hits", {})
    app = FastAPI()
    app.include_router(restrooms.router)

    with TestClient(app) as client:
        allowed = [client.get("/api/v1/restrooms") for _ in range(restrooms._RATE_LIMIT)]
        blocked = client.get("/api/v1/restrooms")
        other = client.get("/api/v1/restrooms", headers={"X-Forwarded-For": "203.0.113.9"})

    assert all(res.json()["source"] == "kakao" for res in allowed)
    assert (blocked.status_code, blocked.json()) == (200, {"source": "unavailable", "restrooms": []})
    assert other.json()["source"] == "kakao"
    assert search.await_count == restrooms._RATE_LIMIT + 1
