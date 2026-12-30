import re
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers import tracking


class _InsertRecorder:
    def __init__(self):
        self.rows = []

    def table(self, name):
        assert name == "app_events"
        return self

    def insert(self, row):
        self.rows.append(row)
        return self

    def execute(self):
        return None


def _client(monkeypatch):
    recorder = _InsertRecorder()
    monkeypatch.setattr(tracking, "supabase_admin", recorder)
    tracking._last_track_at.clear()
    app = FastAPI()
    app.include_router(tracking.router)
    return TestClient(app), recorder


def test_core_event_with_bounded_properties_is_stored(monkeypatch):
    client, recorder = _client(monkeypatch)
    response = client.post("/api/v1/events/track", json={
        "event": "context_applied",
        "props": {
            "categories": ["culture"],
            "max_walk_minutes": 10,
            "available_minutes": 60,
            "required_attributes": ["indoor"],
            "exclude_visited": True,
        },
    })
    assert response.status_code == 204
    assert recorder.rows[0]["event"] == "context_applied"


def test_stroller_condition_is_accepted_alongside_the_other_two(monkeypatch):
    # 웹이 '유모차' 를 휠체어와 다른 조건(stroller)으로 보낸다 — 세 조건을 한꺼번에 골라도 받는다.
    client, recorder = _client(monkeypatch)
    response = client.post("/api/v1/events/track", json={
        "event": "context_applied",
        "props": {"required_attributes": ["indoor", "accessible", "stroller"]},
    })
    assert response.status_code == 204
    assert recorder.rows[0]["props"]["required_attributes"] == ["indoor", "accessible", "stroller"]


def test_unknown_or_too_many_conditions_are_still_rejected(monkeypatch):
    client, recorder = _client(monkeypatch)
    for attributes in (["wheelchair"], ["indoor", "accessible", "stroller", "indoor"], "stroller"):
        tracking._last_track_at.clear()
        response = client.post("/api/v1/events/track", json={
            "event": "context_applied", "props": {"required_attributes": attributes},
        })
        assert response.status_code == 422, attributes
    assert recorder.rows == []


def test_coordinates_and_natural_language_are_rejected(monkeypatch):
    client, recorder = _client(monkeypatch)
    for props in ({"latitude": 35.8}, {"text": "비가 와서 가까운 곳"}, {"query": "raw request"}):
        response = client.post("/api/v1/events/track", json={"event": "replan_requested", "props": props})
        assert response.status_code == 422
    assert recorder.rows == []


def test_arbitrary_event_and_free_form_value_are_rejected(monkeypatch):
    client, recorder = _client(monkeypatch)
    assert client.post("/api/v1/events/track", json={"event": "custom", "props": {}}).status_code == 422
    assert client.post("/api/v1/events/track", json={
        "event": "recommendation_explained", "props": {"question": "사용자 원문"},
    }).status_code == 422
    assert recorder.rows == []


# ── 음성 명령 이벤트 — 프런트가 쏘고 있는데 서버가 버리던 것 ────────────────
# analytics.ts:23 이 voice_tool_executed 를 이미 쏘고 있었는데 서버 허용목록에 없어 전부
# 422 로 버려졌다. 음성 퍼널 계측이 통째로 비어 있었고, fire-and-forget 이라 아무도 몰랐다.


def test_voice_tool_event_is_stored(monkeypatch):
    client, recorder = _client(monkeypatch)
    res = client.post("/api/v1/events/track", json={
        "event": "voice_tool_executed",
        "props": {"tool": "set_facility_type", "status": "applied", "facility_type": "cafe"},
    })
    assert res.status_code == 204, f"프런트가 쏘는 이벤트가 {res.status_code} 로 버려졌다"
    assert recorder.rows[0]["event"] == "voice_tool_executed"


def test_voice_tool_event_rejects_free_text(monkeypatch):
    """자유 텍스트 표면을 닫는 게 이 허용목록의 목적이다 — 새 이벤트도 예외가 아니다."""
    client, _ = _client(monkeypatch)
    for props in (
        {"tool": "rm -rf /", "status": "applied"},
        {"tool": "set_indoor_mode", "status": "사용자가 입력한 아무 문자열"},
    ):
        res = client.post("/api/v1/events/track", json={"event": "voice_tool_executed", "props": props})
        assert res.status_code == 422, f"자유 텍스트가 통과했다: {props}"


# ── 웹·앱이 보내는 이름은 모두 서버가 받아야 한다 ─────────────────────────────
# 음성 명령에 이어 공유 유입(share_visit · course_share_visit)도 이름이 빠져 전부 422 로 버려졌다. 보내는 쪽은 응답을
# 보지 않아 화면으로는 알 수 없으니, 두 클라이언트의 소스와 서버 허용목록을 여기서 견준다.

_APPS = Path(__file__).resolve().parents[4] / "apps"


def _client_events() -> dict[str, set[str]]:
    events: dict[str, set[str]] = {}
    for rel in ("web/lib/analytics.ts", "mobile/lib/platform/analyticsCore.ts"):
        table = re.search(r"EVENT_PROPS[^=]*= \{(.*?)\n\};", (_APPS / rel).read_text(encoding="utf-8"), re.S)
        assert table, f"{rel} 에서 EVENT_PROPS 를 찾지 못했다"
        for name, props in re.findall(r"(\w+): new Set\(\[(.*?)\]\)", table.group(1)):
            events.setdefault(name, set()).update(re.findall(r"\w+", props))
    # track() 을 거치지 않고 바로 보내는 곳
    for folder in ("web/app", "web/components", "web/lib", "mobile/app", "mobile/features", "mobile/lib"):
        for path in (_APPS / folder).rglob("*.ts*"):
            for name, props in re.findall(
                r"events/track['\"],\s*\{\s*event:\s*['\"](\w+)['\"],\s*props:\s*\{([^}]*)\}",
                path.read_text(encoding="utf-8"),
            ):
                events.setdefault(name, set()).update(re.findall(r"(\w+):", props))
    return events


def test_every_event_the_clients_send_is_allowed():
    sent = _client_events()
    assert {"context_applied", "share_visit", "course_share_visit"} <= sent.keys()  # 소스를 실제로 읽었는지
    missing = {name: props - tracking._EVENT_PROPS.get(name, set())
               for name, props in sent.items() if not props <= tracking._EVENT_PROPS.get(name, set())}
    assert missing == {}, f"서버가 422 로 버리는 이벤트·속성: {missing}"


def test_share_visits_are_stored_and_reject_free_text(monkeypatch):
    client, recorder = _client(monkeypatch)
    for event in ("share_visit", "course_share_visit"):
        assert client.post("/api/v1/events/track", json={"event": event, "props": {"ref": "share"}}).status_code == 204
        assert client.post("/api/v1/events/track", json={"event": event, "props": {"ref": "아무 말"}}).status_code == 422
    assert [row["event"] for row in recorder.rows] == ["share_visit", "course_share_visit"]


def test_list_and_object_values_are_rejected_not_a_server_error(monkeypatch):
    client, recorder = _client(monkeypatch)
    for props in ({"max_walk_minutes": []}, {"facility_type": ["cafe"]}, {"categories": [{}]}, {"rating": {}}):
        event = "visit_confirmed" if "rating" in props or "facility_type" in props else "context_applied"
        assert client.post("/api/v1/events/track", json={"event": event, "props": props}).status_code == 422, props
    assert recorder.rows == []


# ── 쿨다운 키 — 위조 가능한 XFF 첫 항목을 쓰면 안 된다 ─────────────────────

def test_cooldown_key_uses_the_last_forwarded_hop(monkeypatch):
    """프록시는 XFF 에 덧붙이므로 첫 항목은 클라이언트가 임의로 써 보낼 수 있다. 그걸 키로
    쓰면 매 요청 다른 값을 넣어 쿨다운을 우회하면서 _last_track_at 을 무한히 키운다."""
    client, recorder = _client(monkeypatch)
    body = {"event": "trip_resumed", "props": {"facility_type": "cafe"}}

    first = client.post("/api/v1/events/track", json=body,
                        headers={"X-Forwarded-For": "1.1.1.1, 203.0.113.9"})
    second = client.post("/api/v1/events/track", json=body,
                         headers={"X-Forwarded-For": "2.2.2.2, 203.0.113.9"})

    assert first.status_code == 204 and second.status_code == 204
    # 앞 항목만 바꿔 치기해도 같은 실제 피어로 묶여야 하므로 두 번째는 쿨다운에 걸린다.
    assert len(recorder.rows) == 1, "위조한 XFF 첫 항목으로 쿨다운을 우회했다"
    # 쿨다운 키는 "<ip>:<event>" 다 — 위조한 앞 항목이 아니라 실제 피어로 묶여야 한다.
    assert all(k.startswith("203.0.113.9:") for k in tracking._last_track_at), tracking._last_track_at
    assert len(tracking._last_track_at) == 1
