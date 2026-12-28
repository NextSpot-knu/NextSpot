"""선호 벡터 저장소 — 읽기 실패가 저장된 취향을 덮어쓰지 않는지(행 없음과 구분)."""
import pytest

from app.routers import recommendations
from app.services import preference_vector_service as pvs
from app.services.spot.preference import get_category_average_vector

STORED = [0.9, 0.1, 0.3, 0.0, 0.0, 0.0, 0.0, 0.0]
CAFE = {"id": "f-1", "type": "cafe", "features": {}}


class _Client:
    """읽기만 실패시킬 수 있는 user_preference_vectors 대역. 쓰기는 늘 성공한다."""

    def __init__(self, rows, *, read_fails=False):
        self.rows, self.read_fails, self.writes = rows, read_fails, []
        self._payload = None

    def table(self, _name):
        self._payload = None
        return self

    def upsert(self, payload):
        self._payload = payload
        return self

    def __getattr__(self, _name):  # select · eq · limit
        return lambda *_args, **_kwargs: self

    def execute(self):
        if self._payload is not None:
            self.writes.append(self._payload)
        elif self.read_fails:
            raise ConnectionError("read timed out")
        return type("Res", (), {"data": self.rows})()


@pytest.fixture
def store(monkeypatch):
    service = pvs.PreferenceVectorStore()
    monkeypatch.setattr(recommendations, "preference_vector_service", service)
    return service


@pytest.mark.asyncio
async def test_read_failure_uses_cold_start_without_saving(store):
    store.client = _Client([{"vector": STORED}], read_fails=True)
    assert await recommendations._resolve_user_vector("u", ["cafe"]) == get_category_average_vector(["cafe"])
    assert store.client.writes == []


@pytest.mark.asyncio
async def test_missing_row_still_saves_cold_start(store):
    store.client = _Client([])
    await recommendations._resolve_user_vector("u", ["cafe"])
    assert [w["user_id"] for w in store.client.writes] == ["u"]


@pytest.mark.asyncio
@pytest.mark.parametrize("memory", [{}, {"u": [1.0] + [0.0] * 7}])
async def test_feedback_learning_is_skipped_when_read_fails(store, memory):
    # 메모리 값은 DB 보다 낡았을 수 있다 — 있어도 그 위에서 배워 저장하지 않는다.
    store.client = _Client([{"vector": STORED}], read_fails=True)
    store._memory = dict(memory)
    learned = await recommendations.apply_feedback_vector_learning(
        user_id="u", facility=CAFE, vector_action=recommendations.VECTOR_ACTION_REINFORCE
    )
    assert learned is False  # 화면이 '취향에 반영했어요' 라고 말하지 않는다
    assert store.client.writes == [] and store._memory == memory


@pytest.mark.asyncio
async def test_memory_value_is_served_when_read_fails_or_client_is_missing(store):
    memory = [1.0] + [0.0] * 7
    store._memory["u"] = memory
    store.client = _Client([], read_fails=True)
    assert await recommendations._resolve_user_vector("u", ["cafe"]) == memory
    assert store.client.writes == []
    store.client = None
    assert await store.get_user_vector("u") == memory
    assert await store.get_user_vector("other") is None


@pytest.mark.asyncio
async def test_my_vector_still_answers_uniform_when_read_fails(store):
    store.client = _Client([], read_fails=True)
    res = await recommendations.get_my_vector(current_user={"id": "u"})
    assert len(set(res.vector)) == 1
