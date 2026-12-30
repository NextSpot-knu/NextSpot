# 문의 답변(검토목록 5번) 라우터 테스트 — 관리자 저장 경로 + 문의자 조회 경로.
#
#  · main.py 는 소유 파일 밖(배선은 별도 작업)이라, 사용자용 라우터는 **그 라우터만 얹은
#    로컬 FastAPI 앱**으로 테스트한다(tests/routers/test_impact.py 와 같은 이유·같은 패턴).
#    관리자 PATCH 는 이미 배선된 app.main.app 을 쓴다(admin.router 는 오래전부터 있다).
#  · DB: supabase_admin 을 canned/실패주입 페이크로 패치 — PostgREST 호출이 발생하지 않는다.
#
# 잡으려는 결함:
#   · 답변 본문이 저장되지 않는데 화면이 '전송됨' 으로 읽는 것(reply_saved 계약)
#   · '내 문의' 가 남의 문의를 섞어 내려보내는 것(PII 유출)
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.supabase import get_current_user
from app.main import app
from app.routers import inquiries
from tests.conftest import ADMIN_USER_ID
from tests.routers.test_routers import FakeSupabase, _admin_headers

AUTH_USER_ID = "u-1"
INQUIRY_ID = "11111111-1111-4111-8111-111111111111"


# =========================================================================
# 관리자 PATCH — 답변 본문 저장
# =========================================================================

class _RecordingTable:
    """update() 페이로드를 기록하는 최소 페이크."""

    def __init__(self, store: dict):
        self._store = store
        self._payload: dict | None = None

    def update(self, data: dict):
        self._payload = data
        return self

    def __getattr__(self, _name):
        def _chain(*_args, **_kwargs):
            return self

        return _chain

    def execute(self):
        payload = self._payload or {}
        self._store.setdefault("payloads", []).append(dict(payload))

        class _Result:
            data = [{"id": INQUIRY_ID, "status": payload.get("status"), **payload}]

        return _Result()


class _RecordingSupabase:
    def __init__(self):
        self.store: dict = {}

    def table(self, _name: str):
        return _RecordingTable(self.store)


@pytest.fixture
def admin_client():
    with TestClient(app) as c:
        yield c


def test_reply_body_is_actually_stored(admin_client):
    """답변 본문·시각·작성자가 실제로 UPDATE 페이로드에 실린다.

    이 화면의 원래 결함이 정확히 여기였다: 관리자가 쓴 글이 어디에도 저장되지 않는데
    화면은 '답변이 전송되었습니다' 라고 알렸다.
    """
    fake = _RecordingSupabase()
    with patch("app.routers.admin.supabase_admin", new=fake):
        res = admin_client.patch(
            f"/api/v1/admin/inquiries/{INQUIRY_ID}",
            json={"status": "resolved", "reply_body": "  확인했습니다. 곧 수정됩니다.  "},
            headers=_admin_headers(),
        )

    assert res.status_code == 200, res.text
    body = res.json()
    assert body["reply_saved"] is True

    payload = fake.store["payloads"][0]
    assert payload["status"] == "resolved"
    # 앞뒤 공백은 다듬어 저장한다(관리자가 쓴 글 자체는 보존).
    assert payload["reply_body"] == "확인했습니다. 곧 수정됩니다."
    assert payload["replied_at"], "답변 시각이 기록되지 않았다"
    assert payload["replied_by"] == ADMIN_USER_ID, "답한 관리자가 기록되지 않았다"


def test_blank_reply_body_is_not_stored_as_an_answer(admin_client):
    """공백만 있는 본문은 '답변함' 으로 만들지 않는다 — 빈 답변을 저장하면
    문의자 화면에 빈 답변 카드가 뜨고, 그건 답한 것처럼 보이는 가장 나쁜 상태다."""
    fake = _RecordingSupabase()
    with patch("app.routers.admin.supabase_admin", new=fake):
        res = admin_client.patch(
            f"/api/v1/admin/inquiries/{INQUIRY_ID}",
            json={"status": "resolved", "reply_body": "   \n  "},
            headers=_admin_headers(),
        )

    assert res.status_code == 200, res.text
    assert res.json()["reply_saved"] is False
    assert "reply_body" not in fake.store["payloads"][0]


def test_status_only_patch_still_works(admin_client):
    """구 관리자 번들(status 만 보냄)이 새 서버에서 그대로 동작한다.

    Vercel(웹)과 Render(API)는 배포 시점이 다르고 스테이징이 없다 — 옛 번들이 새 서버를
    두드리는 구간이 실제로 존재한다.
    """
    fake = _RecordingSupabase()
    with patch("app.routers.admin.supabase_admin", new=fake):
        res = admin_client.patch(
            f"/api/v1/admin/inquiries/{INQUIRY_ID}",
            json={"status": "in_progress"},
            headers=_admin_headers(),
        )

    assert res.status_code == 200, res.text
    assert res.json()["reply_saved"] is False
    assert fake.store["payloads"][0] == {"status": "in_progress"}


def test_invalid_status_is_rejected(admin_client):
    """status 검증은 그대로다 — 답변 필드가 생겼다고 느슨해지지 않는다."""
    fake = _RecordingSupabase()
    with patch("app.routers.admin.supabase_admin", new=fake):
        res = admin_client.patch(
            f"/api/v1/admin/inquiries/{INQUIRY_ID}",
            json={"status": "closed", "reply_body": "본문"},
            headers=_admin_headers(),
        )
    assert res.status_code == 422
    assert not fake.store.get("payloads"), "검증 실패인데 DB 를 건드렸다"


# =========================================================================
# 문의자 GET /api/v1/inquiries/mine
# =========================================================================

def _make_app() -> FastAPI:
    test_app = FastAPI()
    test_app.include_router(inquiries.router)
    return test_app


@pytest.fixture
def client():
    # 인증 없는 클라이언트(가드 자체를 검증할 때 사용)
    with TestClient(_make_app()) as c:
        yield c


@pytest.fixture
def auth_client():
    test_app = _make_app()
    test_app.dependency_overrides[get_current_user] = lambda: {
        "id": AUTH_USER_ID,
        "email": "tourist@example.com",
        "role": "authenticated",
    }
    with TestClient(test_app) as c:
        yield c


def test_my_inquiries_requires_auth(client):
    """무인증 조회는 401. 이 표에는 사람이 쓴 본문(PII)이 들어 있다."""
    res = client.get("/api/v1/inquiries/mine")
    assert res.status_code == 401


def test_my_inquiries_returns_reply(auth_client):
    rows = [
        {
            "id": INQUIRY_ID,
            "type": "앱 버그",
            "title": "지도가 안 떠요",
            "content": "본문",
            "status": "resolved",
            "created_at": "2026-09-06T01:00:00+00:00",
            "reply_body": "확인 후 수정했습니다.",
            "replied_at": "2026-09-06T04:00:00+00:00",
        }
    ]
    with patch.object(inquiries, "supabase_admin", FakeSupabase({"inquiries": rows})):
        res = auth_client.get("/api/v1/inquiries/mine")

    assert res.status_code == 200, res.text
    body = res.json()
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["reply_body"] == "확인 후 수정했습니다."
    assert item["replied_at"] == "2026-09-06T04:00:00+00:00"


def test_my_inquiries_never_exposes_identity_fields(auth_client):
    """user_id/user_name/replied_by 는 응답에 실리지 않는다.

    본인 행이라 당장 위험하진 않지만, 화면이 쓰지 않는 신원 필드를 실어 보내는 습관이
    곧 '조회 범위가 넓어졌을 때의 유출' 이 된다. 응답 모양으로 고정해 둔다.
    """
    rows = [
        {
            "id": INQUIRY_ID,
            "user_id": AUTH_USER_ID,
            "user_name": "홍길동",
            "type": "기타",
            "title": "제목",
            "content": "본문",
            "status": "new",
            "created_at": "2026-09-06T01:00:00+00:00",
            "reply_body": None,
            "replied_at": None,
            "replied_by": "admin-uid",
        }
    ]
    with patch.object(inquiries, "supabase_admin", FakeSupabase({"inquiries": rows})):
        res = auth_client.get("/api/v1/inquiries/mine")

    item = res.json()["items"][0]
    for leaked in ("user_id", "user_name", "replied_by"):
        assert leaked not in item, f"응답에 신원 필드가 새어 나왔다: {leaked}"


def test_my_inquiries_fetch_failure_is_not_an_empty_list(auth_client):
    """조회 실패를 빈 목록으로 뭉개지 않는다 — 사용자는 자기 문의가 사라진 줄 안다."""

    class _BrokenSupabase:
        def table(self, _name: str):
            raise RuntimeError("connection reset by peer")

    with patch.object(inquiries, "supabase_admin", _BrokenSupabase()):
        res = auth_client.get("/api/v1/inquiries/mine")

    assert res.status_code == 500
