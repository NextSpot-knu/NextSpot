"""웹이 머리글 없이 보내는 공개 조회(apps/web/lib/api-client.ts PUBLIC_GET_PATHS)는 서버도 로그인·지역을 보지 않아야 한다.

웹은 이 경로들에 토큰과 지역 머리글을 싣지 않는다(CORS 사전 요청을 없애려고). 여기 있는 라우트에 권한이나 지역
판정을 붙이면 로그인한 사람도 401 이나 게스트 응답을 받는다 — 붙이려면 웹 목록에서 먼저 뺀다.
"""

import inspect
import re
from pathlib import Path

import pytest

from app.routers import area_demand, events, freshness, infrastructures, predict, restrooms, system, weather

ROUTERS = (area_demand, events, freshness, infrastructures, predict, restrooms, system, weather)
API_CLIENT = Path(__file__).resolve().parents[4] / "apps" / "web" / "lib" / "api-client.ts"


def _public_paths() -> list[str]:
    source = API_CLIENT.read_text(encoding="utf-8")
    block = re.search(r"PUBLIC_GET_PATHS[^\[]*\[(.*?)\]", source, re.S)
    assert block, "api-client.ts 에서 PUBLIC_GET_PATHS 를 찾지 못했다"
    return re.findall(r'"(/[^"]+)"', block.group(1))


def test_list_is_found():
    assert "/api/v1/infrastructures" in _public_paths()


@pytest.mark.parametrize("path", _public_paths())
def test_route_reads_neither_user_nor_region(path):
    route = next(
        r for m in ROUTERS for r in m.router.routes
        if r.path == path.removeprefix("/predict") and "GET" in r.methods  # predict 만 main.py 가 앞머리를 붙인다
    )
    assert route.dependant.dependencies == [], f"{path} 에 의존성(권한)이 붙었다"
    source = inspect.getsource(route.endpoint)
    assert not re.search(r"authorization|get_current_user|resolve_request_region|requested_region", source, re.I), path
