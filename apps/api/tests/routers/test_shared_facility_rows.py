"""추천·종류별·대기 중 카페·코스가 시설 캐시의 **공유 행**을 고치지 않는다(중첩 값 포함).

캐시 행을 깊은 복사 없이 나눠 쓰는 근거가 이 시험이다. 어느 경로든 `features` 같은 안쪽 값을 제자리에서 고치면
다음 사용자의 추천이 달라진다. 그래서 행에 실을 수 있는 신호(타임세일·좌석 방송·관광 prior·연관 목적지·영업 근거·
실시간 주차)를 모두 켜고 네 경로를 태운 뒤, 캐시가 처음 값 그대로인지 본다.
"""

import asyncio
import copy
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from app.routers import courses as courses_router
from app.routers import recommendations as reco_router
from app.services import area_demand_service, tourism_related_service
from tests.conftest import TOURIST_USER_ID, role_headers
from tests.routers.test_region_recommendations import (
    FROZEN,
    GJ_CENTER,
    GYEONGJU_FACILITIES,
    by_type_body,
    client,  # noqa: F401 — pytest 픽스처 재사용
    course_body,
    make_db,
    reco_body,
    seoul_world,
)


_NOW = datetime.now(timezone.utc)  # 타임세일·좌석 방송은 실제 시각으로 신선도를 잰다


def _rich_rows() -> list[dict]:
    rows = []
    for i, base in enumerate(GYEONGJU_FACILITIES * 3):
        rows.append({
            **base,
            "id": f"{base['id']}-{i}", "name": f"시설 {i}",
            "latitude": base["latitude"] + i * 0.0001,
            "features": {
                "average_processing_time": 10, "indoor": bool(i % 2), "cuisine_tags": ["한식", "국수"],
                "seat_status": {"level": "low", "updated_at": (_NOW - timedelta(minutes=5)).isoformat()},
            },
            "gallery_images": ["https://img.example/a.jpg"],
            "barrier_free": True,
        })
    return rows


ROWS = _rich_rows()
IDS = [row["id"] for row in ROWS]


def _requests() -> dict[str, tuple[str, dict]]:
    by_type = by_type_body(TOURIST_USER_ID, GJ_CENTER)
    course = course_body(TOURIST_USER_ID, GJ_CENTER)
    return {
        "추천": ("/api/v1/recommendations", {
            **reco_body(TOURIST_USER_ID, IDS[0], GJ_CENTER), "fill_weaker_tiers": True, "preference_intent": "국수",
        }),
        "종류별": ("/api/v1/recommendations/by-type", {**by_type, "fill_weaker_tiers": True}),
        "대기 중 카페": ("/api/v1/recommendations/by-type", {**by_type, "limit": 8}),
        "코스": ("/api/v1/courses/plan", course),
        "코스(순서·고정)": ("/api/v1/courses/plan", {
            **course, "sequence": ["restaurant", "cafe"], "pins": [{"order": 2, "facility_id": IDS[1]}],
        }),
    }


@pytest.mark.parametrize("name", list(_requests()))
def test_engine_paths_leave_the_shared_rows_unchanged(client, name):  # noqa: F811
    db = make_db(extra={
        "facilities": ROWS,
        "merchant_timesales": [{
            "facility_id": fid, "rate": 0.3, "canceled_at": None,
            "starts_at": (_NOW - timedelta(hours=1)).isoformat(), "ends_at": (_NOW + timedelta(hours=1)).isoformat(),
        } for fid in IDS],
        "tourism_concentration_forecasts": [{
            "tourist_attraction_name": ROWS[0]["name"], "concentration_rate": 80, "forecast_date": "2026-10-31",
        }],
    })
    related = [{"origin_name": ROWS[0]["name"], "related_name": row["name"], "related_rank": 1} for row in ROWS[1:]]
    evidence = {fid: {
        "status": "open", "evidence_tier": "corroborated", "corroborating_count": 2,
        "reported_at": FROZEN.isoformat(), "expires_at": (FROZEN + timedelta(hours=1)).isoformat(),
    } for fid in IDS}
    parking = {"level": 0.6, "observed_at": FROZEN.isoformat(), "radius_m": 2000}
    seen: list[dict] = []
    real_match = reco_router.facility_matches_context

    def _spy(facility, context):
        seen.append(facility)
        return real_match(facility, context)

    url, body = _requests()[name]
    with (
        seoul_world(db),
        patch.object(tourism_related_service, "_load_rows", new=AsyncMock(return_value=related)),
        patch.object(area_demand_service, "get_nearby_parking_signal", new=AsyncMock(return_value=parking)),
        patch.object(reco_router, "fetch_effective_availability_map", new=AsyncMock(return_value=evidence)),
        patch.object(courses_router, "fetch_effective_availability_map", new=AsyncMock(return_value=evidence)),
        patch.object(reco_router, "facility_matches_context", new=_spy),
        patch.object(courses_router, "facility_matches_context", new=_spy),
    ):
        # 요청이 아니라 로더로 캐시를 채운다 — 첫 요청이 이미 고친 값을 '처음 값' 으로 잡지 않게.
        cached = asyncio.run(reco_router.fetch_all_facilities(with_availability=False, copy_rows=False))
        assert any("tourapi_concentration_rate" in row for row in cached)
        before = copy.deepcopy(cached)
        res = client.post(url, json=body, headers=role_headers("tourist"))

    assert res.status_code == 200, res.text
    assert res.json()["stops"] if url.endswith("plan") else res.json()
    nested = {id(row["features"]) for row in cached}
    assert seen and all(id(row["features"]) in nested for row in seen)  # 정말 공유 행으로 돌았다
    assert cached == before
