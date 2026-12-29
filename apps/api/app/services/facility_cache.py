"""Short-lived process cache for semi-static recommendation facility rows."""

import asyncio
import copy
from collections.abc import Awaitable, Callable
from concurrent.futures import Future
import logging
import threading
import time
from typing import Any

FACILITY_CACHE_SOFT_TTL_SECONDS = 180.0
# Keep the original public name as the absolute lifetime for compatibility.
FACILITY_CACHE_TTL_SECONDS = 900.0

logger = logging.getLogger(__name__)

_lock = threading.RLock()
_entries: dict[tuple[Any, ...], tuple[float, float, list[dict]]] = {}
_flights: dict[tuple[Any, ...], Future] = {}
_background_tasks: set[asyncio.Task] = set()
_generation = 0


async def _reload(
    key: tuple[Any, ...],
    loader: Callable[[], Awaitable[list[dict]]],
    flight: Future,
    load_generation: int,
) -> list[dict]:
    try:
        stored = await loader()  # 로더가 방금 만든 행이라 다른 주인이 없다 — 복사하지 않고 그대로 캐시한다
        loaded_at = time.monotonic()
        with _lock:
            if load_generation == _generation:
                _entries[key] = (
                    loaded_at + FACILITY_CACHE_SOFT_TTL_SECONDS,
                    loaded_at + FACILITY_CACHE_TTL_SECONDS,
                    stored,
                )
            if _flights.get(key) is flight:
                _flights.pop(key, None)
            flight.set_result(stored)
        return stored
    except BaseException as exc:
        with _lock:
            if _flights.get(key) is flight:
                _flights.pop(key, None)
            flight.set_exception(exc)
            # The loader caller observes the original exception; consume the
            # Future copy when there are no waiters.
            flight.exception()
        raise


async def _reload_in_background(
    key: tuple[Any, ...],
    loader: Callable[[], Awaitable[list[dict]]],
    flight: Future,
    load_generation: int,
) -> None:
    try:
        await _reload(key, loader, flight, load_generation)
    except asyncio.CancelledError:
        # Process shutdown cancellation is expected and must not escape.
        pass
    except BaseException:
        logger.warning("Facility cache background reload failed for key %r", key, exc_info=True)


def _start_background_reload(
    key: tuple[Any, ...],
    loader: Callable[[], Awaitable[list[dict]]],
    flight: Future,
    load_generation: int,
) -> None:
    task = asyncio.create_task(_reload_in_background(key, loader, flight, load_generation))
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)


async def get_facilities_cached(
    key: tuple[Any, ...],
    loader: Callable[[], Awaitable[list[dict]]],
    *,
    isolate: bool = True,
) -> list[dict]:
    """Return an isolated copy, serving soft-expired rows while refreshing.

    ``isolate=False`` skips the deep copy and returns a new list holding the
    cached row objects themselves. Callers that pass it must treat every row
    (and everything nested in it) as read-only, and deep-copy the rows they keep
    before anything can mutate them. The cached rows are never mutated in place;
    a reload stores a new list, so a snapshot stays valid after a refresh.
    """
    rows = await _get_cached_rows(key, loader)
    return copy.deepcopy(rows) if isolate else list(rows)


async def _get_cached_rows(
    key: tuple[Any, ...],
    loader: Callable[[], Awaitable[list[dict]]],
) -> list[dict]:
    """Return the shared cached list. Callers must not mutate it or its rows."""
    now = time.monotonic()
    with _lock:
        cached = _entries.get(key)
        if cached is not None and cached[0] > now:
            return cached[2]

        if cached is not None and cached[1] > now:
            flight = _flights.get(key)
            if flight is None:
                flight = Future()
                _flights[key] = flight
                _start_background_reload(key, loader, flight, _generation)
            return cached[2]

        if cached is not None:
            _entries.pop(key, None)

        flight = _flights.get(key)
        owner = flight is None
        if owner:
            flight = Future()
            _flights[key] = flight
            load_generation = _generation

    if not owner:
        rows = await asyncio.wrap_future(flight)
        return rows

    rows = await _reload(key, loader, flight, load_generation)
    return rows


def invalidate_facility_cache() -> None:
    """Invalidate all entries; an already-running load cannot repopulate them."""
    global _generation
    with _lock:
        _generation += 1
        _entries.clear()
        _flights.clear()
