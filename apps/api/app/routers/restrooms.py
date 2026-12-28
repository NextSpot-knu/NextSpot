"""현재 위치 기준 인근 공중화장실 공개 조회."""

from fastapi import APIRouter, Query, Request

from app.core.client_ip import client_ip
from app.core.rate_limit import check_rate_limit
from app.services.restroom_service import find_nearby_restrooms

router = APIRouter(prefix="/api/v1", tags=["restrooms"])

# 화면은 지도를 열 때 한두 번 부른다. 프록시 IP 하나로 합쳐 보이면(HANDOVER X-Forwarded-For 확인) 전체 합계가 된다.
_RATE_LIMIT = 60
_hits: dict[str, list[float]] = {}


@router.get("/restrooms")
async def restrooms(
    request: Request,
    lat: float = Query(35.8361, ge=-90, le=90),
    lng: float = Query(129.2105, ge=-180, le=180),
    radius_m: int = Query(3000, ge=100, le=5000),
):
    if check_rate_limit(_hits, client_ip(request), _RATE_LIMIT) is not None:
        return {"source": "unavailable", "restrooms": []}
    items = await find_nearby_restrooms(lat, lng, radius_m)
    return {"source": "kakao" if items else "unavailable", "restrooms": items}
