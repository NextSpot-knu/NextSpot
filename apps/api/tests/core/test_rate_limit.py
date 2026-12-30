"""다시 오지 않는 IP 가 제한 표에 남지 않는다 — 표는 프로세스 메모리라 걷지 않으면 계속 커진다."""
import pytest

from app.core import rate_limit, report_slots


@pytest.fixture(autouse=True)
def _fresh_prune_clock(monkeypatch):
    monkeypatch.setattr(report_slots, "_last_pruned", {})  # 표를 id 로 기억해, 다른 테스트가 버린 표와 겹칠 수 있다


def test_an_ip_that_never_returns_is_dropped(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: now[0])
    store: dict[str, list[float]] = {}
    rate_limit.check_rate_limit(store, "1.1.1.1", 5)
    now[0] += rate_limit.RATE_LIMIT_WINDOW_SEC + 1
    rate_limit.check_rate_limit(store, "2.2.2.2", 5)
    assert set(store) == {"2.2.2.2"}


def test_an_ip_inside_the_window_keeps_its_count(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(rate_limit.time, "monotonic", lambda: now[0])
    store: dict[str, list[float]] = {}
    assert rate_limit.check_rate_limit(store, "1.1.1.1", 1) is None
    now[0] += rate_limit.RATE_LIMIT_WINDOW_SEC - 1
    assert rate_limit.check_rate_limit(store, "1.1.1.1", 1) == 1
