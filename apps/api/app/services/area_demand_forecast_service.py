"""10분 주차 실측 이력으로 주변 권역 수요를 보수적으로 전망한다.

장소 내부 좌석이나 대기시간을 예측하지 않는다. 동일한 반경 2km 안의 주차장 원본을
시점별로 다시 집계하고, 과거의 같은 요일군·시간대 표본이 충분할 때만 상대 수요 수준을
반환한다. 모든 학습 표본은 전망 시점보다 과거여야 하므로 시간 순서 누수를 허용하지 않는다.

집계는 Postgres RPC(``area_demand_points_near``, 마이그레이션 20260904120000)가 한다.
예전에는 56일치 주차장 원본을 프로세스에 통째로(≈52MB) 올려 두고 **후보 한 곳마다**
파이썬 루프로 다시 훑었다 — 후보당 0.28~6.4초라 후보가 몇만 되어도 프런트 10초 타임아웃
안에 추천이 끝나지 않았다. 지금은 후보당 왕복 한 번이고 상주 캐시가 없다.
"""

from __future__ import annotations

import asyncio
import bisect
import math
import statistics
import threading
import time
from array import array
from bisect import bisect_left
from collections import OrderedDict
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from operator import attrgetter
from typing import Any

import structlog

from app.core.supabase import fetch_all_rows, supabase_admin
from app.services import parking_history
from app.services.spot.travel import calculate_haversine_distance
from app.services.travel_context import KST

logger = structlog.get_logger()

_RADIUS_M = 2_000.0
_BUCKET_MINUTES = 10
_LOOKBACK_DAYS = 56
_CACHE_TTL_SECONDS = 5 * 60.0
_MIN_SAMPLES = 6
_MIN_DISTINCT_DATES = 3
_MIN_COVERAGE_DAYS = 7
_TIME_WINDOW_MINUTES = 30
_MAX_RECENT_ADJUSTMENT = 0.08
_SOURCE = "gyeongju_its"
_POINTS_RPC = "area_demand_points_near"


@dataclass(frozen=True, slots=True)
class AreaDemandPoint:
    """권역 수요 시계열의 한 점.

    메모리: 이 점은 격자 캐시에 **격자마다 전량**(2026-09-21 실측 4,172개) 쌓인다.
    ``slots=True`` 로 인스턴스 ``__dict__`` 를 없애 점 하나가 ~106B → ~65B 가 되고
    (tracemalloc 실측, 4,172점 431KB → 265KB), ``observed_at``·``level`` 은 아래 인턴
    표로 격자 간에 **같은 객체를 공유**한다 — 모든 격자가 같은 10분 스냅샷 시각을 쓰는데
    예전에는 격자마다 datetime(하나 57B, 격자당 233KB)을 새로 만들어 복제했다.
    값·비교·isoformat() 결과는 그대로다 — 바뀌는 것은 '몇 개의 객체로 표현하느냐' 뿐이다.
    """

    observed_at: datetime
    level: float
    lot_count: int


# ── 값 인턴(격자 간 공유) ─────────────────────────────────────────────────────
# 격자마다 시계열 전량을 들고 있는데, 그 시각들은 **모든 격자가 동일**하다(10분 스냅샷
# 한 번당 한 점). 2026-09-21 실측으로 격자 하나가 4,172점이라 256격자면 같은 datetime
# 객체가 최대 256벌 복제됐다. 여기서 한 벌만 남기고 공유한다.
#
# 넘치면 그냥 비운다: 공유가 잠시 풀릴 뿐 값은 같다. 56일 × 144버킷 = 8,064 이니
# 20,000 은 넉넉하다(연속 배포 없이 창이 다 차도 여유).
#
# 표 자체의 비용도 재 봤다: 8,064개일 때 1.14MB(항목당 ~148B — 키 tuple + dict 슬롯).
# 격자 96개에서 복제를 걷어내며 줄이는 양(격자당 233KB × 96 ≈ 22MB)에 비하면 무시할 만하다.
_INTERN_MAX_ENTRIES = 20_000
# 키에 tzinfo 표기를 함께 넣는 이유: aware datetime 의 ==/hash 는 **순간만** 본다.
# 01:00+00:00 과 10:00+09:00 은 같다고 판정되므로 datetime 만 키로 쓰면 먼저 들어온
# 쪽의 tzinfo 를 돌려주고, 하류의 isoformat() 출력이 조용히 달라진다(응답 문자열이 바뀐다).
_datetime_intern: dict[tuple[datetime, str], datetime] = {}
_level_intern: dict[float, float] = {}


def _intern_datetime(value: datetime) -> datetime:
    """같은 순간 **그리고 같은 tzinfo 표기**일 때만 객체를 공유한다."""
    if len(_datetime_intern) > _INTERN_MAX_ENTRIES:
        _datetime_intern.clear()
    return _datetime_intern.setdefault((value, str(value.tzinfo)), value)


def _intern_level(value: float) -> float:
    """수요 수준은 반올림하지 않는다 — 값이 **정확히 같을 때만** 공유한다.

    float 키의 유일한 함정인 ``-0.0``(0.0 과 ==/hash 가 같다)은 ``_clamp`` 가
    ``max(0.0, ...)`` 로 항상 ``0.0`` 을 돌려주므로 여기 들어오지 않는다.
    """
    if len(_level_intern) > _INTERN_MAX_ENTRIES:
        _level_intern.clear()
    return _level_intern.setdefault(value, value)


# ── 폴백 전용 상태 ────────────────────────────────────────────────────────────
# 아래 원본 캐시는 **RPC 가 없는 DB** 를 만났을 때만 채워진다(마이그레이션 적용 전 배포
# 창). RPC 가 한 번이라도 성공하면 즉시 비워지고 다시는 채워지지 않는다.
_raw_cache: tuple[float, list[dict[str, Any]], list[dict[str, Any]]] | None = None
_raw_cache_lock = asyncio.Lock()
# RPC 부재를 감지하면 이 시각(monotonic)까지는 RPC 를 건너뛰고 폴백만 쓴다. 후보마다
# 실패하는 왕복을 한 번씩 더 하면 배포 창 동안 지연이 두 배가 된다.
_RPC_MISSING_RETRY_SECONDS = 60.0
_rpc_missing_until: float = 0.0

# ── 좌표 격자별 시계열 캐시 ───────────────────────────────────────────────────
#
# 왜 필요한가: `_load_points` 는 **후보 좌표마다 RPC 왕복 1회**다. 코스 한 요청은 자리마다
# 후보를 현재 위치 기준으로 다시 추리므로 이 함수가 수십 번 불린다(2026-09-06 실측: 서로 다른
# 좌표 12 → 36). 왕복 하나하나는 싸지만 **직렬로 수십 번**이면 Render 무료 인스턴스에서
# 프런트 타임아웃(20초)에 실제로 가까워진다.
#
# 키를 백테스트 캐시(`_cached_backtest`)와 **같은 격자**(round 3자리 ≈ 100m)로 잡는다.
# 그래야 같은 격자의 후보가 RPC 와 백테스트를 함께 재사용한다 — 한쪽만 격자로 묶으면
# 나머지 한쪽이 그대로 비용을 낸다.
#
# ⚠️ 격자를 더 넓히지 않는다. 키에서 좌표를 빼거나 자리수를 줄이면 다른 지점의 시계열을
# 서로 주고받게 되어 "지점별 품질" 계약이 "격자별 품질" 로 바뀐다. 그건 값의 의미를 바꾸는
# 결정이라 여기서 하지 않는다(검토목록 2번 — 사용자가 '캐시 키는 건드리지 말고 선계산으로'
# 를 골랐다).
#
# `now` 는 키에 넣지 않고 TTL 로만 다룬다. 넣으면 초 단위로 키가 갈려 캐시가 무의미해진다.
_POINTS_CACHE_TTL_SECONDS = 5 * 60.0
# 상한. 항목 하나가 **가볍지 않다**: 격자 하나 = 그 반경의 스냅샷 전량이다
# (2026-09-21 실측 4,172점 · 0.46MB, 56일 창이 다 차면 8,064점으로 두 배).
# 256격자면 118MB — 512MB Render 인스턴스가 15~60분마다 OOM 으로 재시작한 주범 중 하나다.
#
# 96 = 코스 요청 3~4회분(요청당 새 격자 ~24개)이고 TTL 이 5분이라 그 이상은 어차피 만료분이다.
# 밀려난 격자를 다시 받아도 CPU 는 늘지 않는다: RPC 재조회는 I/O 0.5~1.2초이고 비싼
# 백테스트 결과는 `_quality_cache`(TTL 30분, 상한 256)가 따로 들고 있다.
_POINTS_CACHE_MAX_ENTRIES = 96
_points_cache: dict[tuple[float, float], tuple[float, list["AreaDemandPoint"]]] = {}
# 같은 격자를 동시에 요청하면 RPC 도 동시에 나간다. 격자마다 락을 하나 두어 **첫 요청만**
# 왕복하고 나머지는 그 결과를 기다리게 한다(예열과 채점이 겹칠 때 실제로 일어난다).
_points_locks: dict[tuple[float, float], asyncio.Lock] = {}
# 격자 시계열의 (요일군, 시각-분) 색인 — `_SeriesIndex` 참조. **캐시에 들어 있는 바로 그 리스트**
# 에 대해서만 만들고, 격자가 `_points_cache` 에서 빠지는 모든 자리(TTL·상한·덮어쓰기·리셋)에서
# 함께 버린다. 그래서 캐시가 이미 붙들고 있는 시계열 외에 아무것도 더 붙들지 않는다.
_series_indexes: dict[tuple[float, float], tuple[list["AreaDemandPoint"], "_SeriesIndex"]] = {}


def _grid_key(latitude: float, longitude: float) -> tuple[float, float]:
    """백테스트 캐시와 **동일한** 격자. 두 캐시가 어긋나면 한쪽이 늘 빗나간다."""
    return (round(latitude, 3), round(longitude, 3))


def _points_cache_get(key: tuple[float, float]) -> list["AreaDemandPoint"] | None:
    hit = _points_cache.get(key)
    if hit is None:
        return None
    if time.monotonic() - hit[0] >= _POINTS_CACHE_TTL_SECONDS:
        _points_cache.pop(key, None)
        _series_indexes.pop(key, None)
        return None
    return hit[1]


def _points_cache_put(key: tuple[float, float], points: list["AreaDemandPoint"]) -> None:
    now = time.monotonic()
    if len(_points_cache) >= _POINTS_CACHE_MAX_ENTRIES:
        for stale in [k for k, (at, _) in _points_cache.items()
                      if now - at >= _POINTS_CACHE_TTL_SECONDS]:
            _points_cache.pop(stale, None)
            _series_indexes.pop(stale, None)
        while len(_points_cache) >= _POINTS_CACHE_MAX_ENTRIES:
            oldest = min(_points_cache, key=lambda k: _points_cache[k][0])
            _points_cache.pop(oldest, None)
            _series_indexes.pop(oldest, None)
    _series_indexes.pop(key, None)
    _points_cache[key] = (now, points)


def reset_points_cache() -> None:
    """테스트 전용 — 모듈 전역 캐시가 테스트 간에 새지 않게 한다.

    인턴 표도 함께 비운다: 남겨 두면 앞 테스트가 만든 객체를 뒤 테스트가 돌려받아
    '같은 객체인가' 를 보는 검사가 자기 테스트와 무관하게 통과한다(테스트 격리).
    """
    _points_cache.clear()
    _points_locks.clear()
    _series_indexes.clear()
    _datetime_intern.clear()
    _level_intern.clear()

# ── 지점별 백테스트 캐시 ──────────────────────────────────────────────────────
_quality_cache: dict[tuple[float, float, int, str], tuple[float, dict[str, Any]]] = {}
# 캐시 상한. 한 번의 추천이 훑는 후보 수보다 넉넉해야 의미가 있고, 항목이 작아
# 메모리 부담은 없다. 넘으면 만료분 → 오래된 순으로 버린다.
#
# 64 였을 때의 근거는 "한 번의 추천이 수십 개" 였는데, courses.py 가 자리마다 '지금 서 있는
# 자리' 기준으로 후보를 다시 추리게 되면서 전제가 깨졌다: 2·3번 자리는 누적 도착(도착 +
# COURSE_DWELL_MIN 40~60분)이 항상 live 지평 30분 밖이라 **반드시** 이 이력 경로로 오고,
# 자리당 MAX_COURSE_CANDIDATES(12)씩 → 코스 요청 하나가 24개 안팎의 **새 키**를 밀어 넣는다.
# 64 면 세 번째 요청이 첫 요청의 항목을 밀어내 TTL 30분이 사실상 몇 분으로 줄어든다.
# 256 = 코스 요청 약 10회분. 항목은 (float,float,int,str) 키와 숫자 4개짜리 dict 라
# 256개라도 수십 KB 수준이다(Render 무료 인스턴스에서도 무시할 만하다).
_QUALITY_CACHE_MAX_ENTRIES = 256
_QUALITY_CACHE_TTL_SECONDS = 30 * 60.0
# 같은 키의 백테스트가 **동시에** 빗나가면 각자 처음부터 다시 돈다(코스 한 자리에서 후보
# 12곳을 asyncio.gather 로 함께 채점하므로, 같은 100m 격자의 두 후보가 둘 다 미스를 본다 —
# 실측: 기본 코스의 미스 17건 중 7건이 이미 돌고 있던 키의 중복 계산). 키마다 진행 중 표시를
# 두어 첫 호출만 계산하고 나머지는 그 결과를 기다린다(single-flight). 값은 그대로다:
# 백테스트는 순수 함수이고, 기다린 쪽이 받는 값은 캐시 적중 때 받았을 바로 그 값이다.
# 같은 락이 캐시 조회·만료 정리·삽입도 감싼다 — 여러 to_thread 워커가 락 없이 dict 를
# 고치면 min() 순회 중 "dictionary keys changed during iteration" 으로 요청이 503 이 된다.
# 비싼 계산 자체는 락 밖에서 돈다.
_quality_lock = threading.Lock()
_quality_inflight: dict[tuple[float, float, int, str], threading.Event] = {}


def _aware(value: Any) -> datetime | None:
    try:
        parsed = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None
    return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed


def _clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def aggregate_nearby_points(
    parents: list[dict[str, Any]],
    lots: list[dict[str, Any]],
    latitude: float,
    longitude: float,
) -> list[AreaDemandPoint]:
    """저장된 주차장 원본을 현재 실시간 계산과 같은 거리·규모 가중으로 재집계한다.

    ⚠️ 이 수식은 이제 **정본이 아니라 대조본**이다. 운영 경로는 같은 계산을 Postgres 에서
    하는 ``area_demand_points_near`` RPC 다(마이그레이션 20260904120000). 여기는
    (1) RPC 가 아직 없는 DB 를 위한 폴백, (2) RPC 가 같은 값을 내는지 잠그는 테스트의
    기준값 두 가지로만 남는다. 한쪽을 바꾸면 반드시 다른 쪽과 대조 테스트도 같이 바꿀 것.
    ⚠️ 행렬 경로의 ``_aggregate_matrix`` (바로 아래)도 같은 식·같은 필터다 — 셋(이 함수·SQL·행렬)을 함께 바꾼다.
    """
    parent_times: dict[str, datetime] = {}
    for parent in parents:
        observed_at = _aware(parent.get("observed_at"))
        snapshot_id = str(parent.get("id") or "")
        if snapshot_id and observed_at is not None:
            parent_times[snapshot_id] = observed_at

    grouped: dict[str, tuple[float, float, int]] = {}
    for lot in lots:
        snapshot_id = str(lot.get("snapshot_id") or "")
        if snapshot_id not in parent_times:
            continue
        try:
            lot_lat = float(lot["latitude"])
            lot_lng = float(lot["longitude"])
            total = int(lot["total_spaces"])
            available = int(lot["available_spaces"])
        except (KeyError, TypeError, ValueError):
            continue
        if total <= 0 or available < 0 or available > total:
            continue
        distance_m = calculate_haversine_distance(latitude, longitude, lot_lat, lot_lng)
        if distance_m > _RADIUS_M:
            continue
        occupancy = 1.0 - available / total
        weight = min(total, 500) / (1.0 + distance_m / 500.0)
        weighted, weight_total, count = grouped.get(snapshot_id, (0.0, 0.0, 0))
        grouped[snapshot_id] = (
            weighted + occupancy * weight,
            weight_total + weight,
            count + 1,
        )

    points = [
        AreaDemandPoint(parent_times[snapshot_id], _clamp(weighted / weight_total), count)
        for snapshot_id, (weighted, weight_total, count) in grouped.items()
        if weight_total > 0 and count > 0
    ]
    return sorted(points, key=lambda point: point.observed_at)


def _aggregate_matrix(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    start: int,
) -> tuple[tuple[int, ...], array, array, array]:
    """aggregate_nearby_points 와 같은 식·같은 필터를 주차 이력 행렬 위에서 계산하고, 수준을 RPC 가 돌려주는 모양으로 맞춘다.

    돌려주는 것: (반경 안 열 번호들, 남는 행 번호 'I', 수준 'd', 주차장 수 'H') — 행 ``start`` 부터(창 시작).
    합산 순서는 열 순서((lot_id, 위도, 경도) 정렬)다 — aggregate_nearby_points 에 주차장을 그 순서로 넣은 것과
    같은 연산·같은 피연산자·같은 순서라 비트 단위로 같다(RPC 의 SQL sum() 순서는 지정돼 있지 않다 — 스펙 §5.2).
    ⚠️ 식을 바꾸면 aggregate_nearby_points · SQL(20260904120000) · 이 함수를 함께 바꾼다.
    ⚠️ '%.15g': 운영 RPC 의 float8 수준은 PostgREST 응답에서 유효숫자 15자리로 온다(2026-09-28 실측 5111/5111×2,
       tests/services/test_area_demand_forecast_service.py 의 'RPC 집계' 절 경고). 같은 비트를 내려고 같은 자리에서
       자른다. PG 처럼 클램프한 뒤 자른다(_clamp 는 -0.0 을 내지 않는다). Supabase 의 float 출력 설정이 바뀌면
       shadow 가 'ulp' 로 드러낸다.
    """
    near: list[tuple[int, float]] = []
    for j, column in enumerate(snapshot.columns):
        distance_m = calculate_haversine_distance(latitude, longitude, column.latitude, column.longitude)
        if distance_m > _RADIUS_M:
            continue
        near.append((j, distance_m))
    if len(near) == 1 and near[0][1] <= _RADIUS_M:  # 거리가 NaN 이면(NaN 좌표) 아래 길이 빈 시계열을 낸다
        return _aggregate_single_lot(snapshot, *near[0], start)
    size = len(snapshot.observed)
    weighted = [0.0] * size
    weight_total = [0.0] * size
    count = [0] * size
    for j, distance_m in near:  # 열 순서 == (lot_id, 위도, 경도) 정렬
        totals, avails = snapshot.total[j], snapshot.avail[j]
        for i in range(start, size):
            total = totals[i]
            if total <= 0:  # 없음/무효 칸 == aggregate_nearby_points 의 `continue`
                continue
            available = avails[i]
            occupancy = 1.0 - available / total
            weight = min(total, 500) / (1.0 + distance_m / 500.0)
            weighted[i] = weighted[i] + occupancy * weight
            weight_total[i] = weight_total[i] + weight
            count[i] += 1
    keep = array("I", (i for i in range(start, size) if weight_total[i] > 0 and count[i] > 0))
    levels = array("d", (float("%.15g" % _clamp(weighted[i] / weight_total[i])) for i in keep))
    counts = array("H", (count[i] for i in keep))
    return tuple(j for j, _ in near), keep, levels, counts


def _aggregate_single_lot(
    snapshot: parking_history.HistorySnapshot, j: int, distance_m: float, start: int
) -> tuple[tuple[int, ...], array, array, array]:
    """반경 안 주차장이 하나일 때의 _aggregate_matrix — 수준이 (전체, 빈 자리)에만 달려 있어 서로 다른 쌍마다 한 번만 계산한다.

    ⚠️ 식은 _aggregate_matrix 그대로다(함께 바꾼다). 가중치를 약분하지 않는다: 곱했다 나눈 값의 끝자리까지 같아야 한다.
    """
    pairs = list(zip(snapshot.total[j][start:], snapshot.avail[j][start:]))
    level_of: dict[tuple[int, int], float] = {}
    for total, available in set(pairs):
        if total <= 0:
            continue
        occupancy = 1.0 - available / total
        weight = min(total, 500) / (1.0 + distance_m / 500.0)
        level_of[total, available] = float("%.15g" % _clamp(occupancy * weight / weight))
    keep = array("I", (i for i, pair in enumerate(pairs, start) if pair in level_of))
    levels = array("d", (level_of[pair] for pair in pairs if pair in level_of))
    return (j,), keep, levels, array("H", [1]) * len(keep)


def _is_weekend(value: datetime) -> bool:
    return value.astimezone(KST).weekday() >= 5


def _clock_minutes(value: datetime) -> int:
    local = value.astimezone(KST)
    return local.hour * 60 + local.minute


def _circular_minutes(a: int, b: int) -> int:
    direct = abs(a - b)
    return min(direct, 24 * 60 - direct)


_DAY_MINUTES = 24 * 60


@lru_cache(maxsize=None)
def _window_minutes(target_clock: int, window: int) -> tuple[int, ...]:
    """``_circular_minutes(m, target_clock) <= window`` 인 시각-분 m(0~1439) 전부, 오름차순.

    원래 필터의 시간대 조건을 **그 함수 그대로** 1,440개 분에 미리 적용해 둔 것이다.
    항목은 (시각-분 1,440종 x 창 크기) 이하라 상한이 필요 없다.
    """
    return tuple(
        minute for minute in range(_DAY_MINUTES)
        if _circular_minutes(minute, target_clock) <= window
    )


class _SeriesIndex:
    """정렬된 시계열 하나에 대한 (KST 요일군, KST 시각-분) -> 원소 번호 색인.

    왜: 추천·코스가 후보마다 부르는 ``forecast_from_points`` 는 매번 시계열 전량(격자당 4~8천 점)을
    훑으며 점마다 ``astimezone`` 을 2~4번 한다(웜 코스 CPU 의 절반). 그런데 같은 격자 시계열은
    ``_points_cache`` 에 5분 동안 **같은 리스트 객체**로 남아 여러 후보·요청이 되풀이해 쓴다.
    점마다의 요일군·시각-분은 시계열에만 달린 값이라 한 번만 계산해 두고, 호출마다는
    도착 시각 ±30분에 드는 분 버킷만 읽는다.

    값은 원래 필터와 **정확히 같다**: 버킷은 ``_is_weekend``/``_clock_minutes`` 와 같은 식으로
    만들고, 과거 조건(``observed_at < cutoff``)은 정렬된 시계열의 앞부분이므로 이분 탐색으로 자른다.
    그 전제(고정 오프셋 aware 시각·오름차순)가 하나라도 깨지면 ``build`` 가 ``None`` 을 돌려
    호출부가 원래 전수 필터로 돌아간다.
    """

    __slots__ = ("size", "order", "starts")

    def __init__(self, size: int, order: array, starts: array) -> None:
        self.size = size
        self.order = order    # 원소 번호: (주말 여부, 시각-분) 버킷 순, 버킷 안에서는 오름차순
        self.starts = starts  # 버킷 b 의 원소 번호 = order[starts[b]:starts[b + 1]]

    @classmethod
    def build(cls, points: list[AreaDemandPoint]) -> _SeriesIndex | None:
        buckets: list[list[int]] = [[] for _ in range(2 * _DAY_MINUTES)]
        previous: datetime | None = None
        for position, point in enumerate(points):
            observed_at = point.observed_at
            # 고정 오프셋만: 그래야 '비교 순서 = 순간 순서' 가 되어 앞부분 자르기가 원래 필터와 같다.
            if type(observed_at.tzinfo) is not timezone:
                return None
            if previous is not None and not previous <= observed_at:
                return None
            previous = observed_at
            local = observed_at.astimezone(KST)  # _is_weekend·_clock_minutes 와 같은 변환
            weekend = local.weekday() >= 5
            buckets[(_DAY_MINUTES if weekend else 0) + local.hour * 60 + local.minute].append(position)
        order = array("I")
        starts = array("I", [0])
        for bucket in buckets:
            order.extend(bucket)
            starts.append(len(order))
        return cls(len(points), order, starts)

    def eligible(
        self,
        points: list[AreaDemandPoint],
        before: int,
        target_weekend: bool,
        target_clock: int,
    ) -> list[AreaDemandPoint]:
        """원래 ``eligible`` 과 같은 원소를 **같은 순서**(시계열 순)로 돌려준다."""
        base = _DAY_MINUTES if target_weekend else 0
        order, starts = self.order, self.starts
        picked: list[int] = []
        for minute in _window_minutes(target_clock, _TIME_WINDOW_MINUTES):
            low, high = starts[base + minute], starts[base + minute + 1]
            if low != high:
                picked.extend(order[low:bisect_left(order, before, low, high)])
        picked.sort()
        return [points[position] for position in picked]


def _series_index_for(
    key: tuple[float, float], points: list[AreaDemandPoint]
) -> _SeriesIndex | None:
    """``points`` 가 지금 격자 캐시에 든 바로 그 리스트일 때만 색인을 (만들어) 돌려준다."""
    cached = _points_cache.get(key)
    if cached is None or cached[1] is not points:
        return None
    hit = _series_indexes.get(key)
    if hit is not None and hit[0] is points and hit[1].size == len(points):
        return hit[1]
    index = _SeriesIndex.build(points)
    if index is not None:
        _series_indexes[key] = (points, index)
    return index


def forecast_from_points(
    points: list[AreaDemandPoint],
    arrival: datetime,
    *,
    now: datetime | None = None,
) -> dict[str, Any] | None:
    """과거 자료만으로 동일 요일군·시간대 중앙값과 제한된 최근 추세를 계산한다."""
    return _forecast_from_points(points, arrival, now, None)


def _forecast_from_points(
    points: list[AreaDemandPoint],
    arrival: datetime,
    now: datetime | None,
    index: _SeriesIndex | None,
) -> dict[str, Any] | None:
    """``forecast_from_points`` 본체. ``index`` 가 있으면 전수 필터 대신 색인으로 같은 표본을 고른다."""
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    if arrival.tzinfo is None:
        arrival = arrival.replace(tzinfo=timezone.utc)

    cutoff = now.astimezone(timezone.utc)
    target_clock = _clock_minutes(arrival)
    target_weekend = _is_weekend(arrival)
    if index is not None and index.size == len(points):
        # 오름차순 시계열에서 'observed_at < cutoff' 인 원소는 정확히 앞의 `before` 개다.
        before = bisect_left(points, cutoff, key=attrgetter("observed_at"))
        eligible = index.eligible(points, before, target_weekend, target_clock)
    else:
        index = None
        eligible = [
            point for point in points
            if point.observed_at.astimezone(timezone.utc) < cutoff
            and _is_weekend(point.observed_at) == target_weekend
            and _circular_minutes(_clock_minutes(point.observed_at), target_clock)
            <= _TIME_WINDOW_MINUTES
        ]
    distinct_dates = {
        point.observed_at.astimezone(KST).date() for point in eligible
    }
    if len(eligible) < _MIN_SAMPLES or len(distinct_dates) < _MIN_DISTINCT_DATES:
        return None
    coverage_days = (
        max(point.observed_at for point in eligible)
        - min(point.observed_at for point in eligible)
    ).total_seconds() / 86_400.0
    if coverage_days < _MIN_COVERAGE_DAYS:
        return None

    baseline = statistics.median(point.level for point in eligible)
    if index is not None:
        # 이미 정렬된 앞부분이라 안정 정렬해도 그대로다. 아래는 끝 9개만 쓰므로 끝 9개만 자른다.
        recent_all = points[max(0, before - 9):before]
    else:
        recent_all = [
            point for point in points if point.observed_at.astimezone(timezone.utc) < cutoff
        ]
        recent_all.sort(key=lambda point: point.observed_at)
    recent_adjustment = 0.0
    # 10분 버킷 3개(최근 30분)와 직전 6개(60분)를 비교한다. 호출 지연이나
    # 전환 전 15분 자료가 섞여도 observed_at 순서를 사용하므로 시간 누수는 없다.
    if len(recent_all) >= 9:
        latest = recent_all[-1]
        freshness = cutoff - latest.observed_at.astimezone(timezone.utc)
        if timedelta(0) <= freshness <= timedelta(minutes=45):
            recent = statistics.median(point.level for point in recent_all[-3:])
            previous = statistics.median(point.level for point in recent_all[-9:-3])
            horizon_minutes = max(0.0, (arrival - now).total_seconds() / 60.0)
            decay = max(0.0, 1.0 - horizon_minutes / 180.0)
            recent_adjustment = max(
                -_MAX_RECENT_ADJUSTMENT,
                min(_MAX_RECENT_ADJUSTMENT, (recent - previous) * decay),
            )

    level = _clamp(baseline + recent_adjustment)
    confidence = "high" if len(eligible) >= 12 and coverage_days >= 21 else "medium"
    return {
        "level": round(level, 4),
        "mode": "forecast",
        "source": "parking_history",
        "sources": ["parking_history"],
        "confidence": confidence,
        "sample_count": len(eligible),
        "distinct_dates": len(distinct_dates),
        "coverage_days": round(coverage_days, 1),
        "bucket_minutes": _BUCKET_MINUTES,
        "observed_at": max(point.observed_at for point in eligible).isoformat(),
        "forecast_for": arrival.isoformat(),
        "baseline_level": round(baseline, 4),
        "recent_adjustment": round(recent_adjustment, 4),
        "radius_m": round(_RADIUS_M),
    }


def _is_missing_points_rpc(exc: BaseException) -> bool:
    """``area_demand_points_near`` 가 아직 없는 DB인가.

    마이그레이션(20260904120000)은 원격 SQL Editor 에서 사람이 적용한다 — 백엔드 배포가
    먼저 나가는 순서가 실제로 가능하다(account.py 의 ``_is_missing_requested_role`` 과 같은
    상황). 그때 이 신호가 통째로 죽으면 **조용히** 나빠진다: 추천 경로는 예외를 삼켜
    ``None`` 을 돌려주므로 권역 수요 근거만 사라진 채 추천이 그대로 나가고, 관리자
    품질 엔드포인트는 503 이 된다. 어느 쪽도 화면에 "지금 데이터가 없다"고 말하지 않는다.
    그래서 이 오류 **하나만** 골라내 기존 파이썬 집계로 폴백한다.
    마이그레이션 적용을 확인하면 폴백 경로(_load_raw_history / aggregate_nearby_points
    호출부)를 지워도 된다.
    """
    text = str(exc).lower()
    if _POINTS_RPC not in text:
        return False
    return (
        "pgrst202" in text
        or "could not find the function" in text
        or "does not exist" in text
        or "schema cache" in text
    )


def _points_from_payload(payload: Any) -> list[AreaDemandPoint]:
    """RPC 의 JSONB 응답을 시계열로 옮긴다. 형식이 깨지면 조용히 비우지 않고 던진다."""
    if isinstance(payload, list):
        payload = payload[0] if payload else None
    if not isinstance(payload, dict):
        raise ValueError(f"{_POINTS_RPC} returned an unexpected payload")
    rows = payload.get("points")
    if not isinstance(rows, list):
        raise ValueError(f"{_POINTS_RPC} returned no points array")
    points: list[AreaDemandPoint] = []
    for row in rows:
        # [관측시각(UTC ISO-8601), 수요 수준, 주차장 수] — 마이그레이션의 jsonb_build_array 순서.
        if not isinstance(row, (list, tuple)) or len(row) < 3:
            raise ValueError(f"{_POINTS_RPC} returned a malformed point")
        observed_at = _aware(row[0])
        if observed_at is None:
            raise ValueError(f"{_POINTS_RPC} returned an unparsable observed_at")
        # 시각·수준은 격자마다 같은 값이 반복되므로 인턴 표를 거쳐 객체를 공유한다
        # (값은 그대로 — AreaDemandPoint 독스트링의 '메모리' 절 참조).
        points.append(AreaDemandPoint(
            _intern_datetime(observed_at),
            _intern_level(_clamp(float(row[1]))),
            int(row[2]),
        ))
    # RPC 가 이미 정렬해 주지만, 뒤의 백테스트·최근추세가 순서를 전제하므로 계약으로 고정한다.
    points.sort(key=lambda point: point.observed_at)
    return points


async def _fetch_points_via_rpc(
    latitude: float, longitude: float, now: datetime
) -> list[AreaDemandPoint]:
    since = (now - timedelta(days=_LOOKBACK_DAYS)).astimezone(timezone.utc).isoformat()

    def _call() -> Any:
        return supabase_admin.rpc(_POINTS_RPC, {
            "p_latitude": float(latitude),
            "p_longitude": float(longitude),
            "p_since": since,
            "p_radius_m": _RADIUS_M,
            "p_source": _SOURCE,
        }).execute()

    response = await asyncio.to_thread(_call)
    return _points_from_payload(getattr(response, "data", None))


async def _load_points(
    latitude: float, longitude: float, now: datetime
) -> list[AreaDemandPoint]:
    """이 좌표 기준 시계열을 얻는다(격자 캐시 경유). 미스일 때만 RPC 한 번, 예외적으로 폴백.

    캐시를 여기 두는 이유: 호출부가 여럿이다(코스 슬롯 루프·추천 두 경로). 어느 한 호출부에
    메모를 두면 나머지는 그대로 왕복한다. 그리고 실패는 캐시하지 않는다 — 일시적 장애를
    5분 동안 '데이터 없음' 으로 굳히면 그게 곧 이 저장소가 계속 지적해 온 '실패를 사실로
    파는' 모양이 된다.
    """
    key = _grid_key(latitude, longitude)
    cached = _points_cache_get(key)
    if cached is not None:
        return cached

    lock = _points_locks.setdefault(key, asyncio.Lock())
    async with lock:
        # 락을 기다리는 동안 다른 코루틴이 채웠을 수 있다.
        cached = _points_cache_get(key)
        if cached is not None:
            return cached
        points = await _load_points_uncached(latitude, longitude, now)
        _points_cache_put(key, points)
        return points


async def _load_points_uncached(
    latitude: float, longitude: float, now: datetime
) -> list[AreaDemandPoint]:
    global _rpc_missing_until, _raw_cache
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    if time.monotonic() >= _rpc_missing_until:
        try:
            points = await _fetch_points_via_rpc(latitude, longitude, now)
        except Exception as exc:
            if not _is_missing_points_rpc(exc):
                raise
            _rpc_missing_until = time.monotonic() + _RPC_MISSING_RETRY_SECONDS
            logger.warning("area_demand_points_rpc_missing", error=str(exc))
        else:
            _rpc_missing_until = 0.0
            if _raw_cache is not None:
                # RPC 가 살아 있으면 폴백용 원본(수십 MB)을 붙들고 있을 이유가 없다.
                _raw_cache = None
            return points
    parents, lots = await _load_raw_history(now)
    return aggregate_nearby_points(parents, lots, latitude, longitude)


async def _load_raw_history(now: datetime) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """폴백 전용 — RPC 가 없는 DB 에서만 호출된다.

    5분 TTL 에 stale-while-revalidate 가 없어 만료 직후 한 요청이 갱신 비용을 전부
    뒤집어쓴다. RPC 경로에는 TTL 캐시 자체가 없어 그 문제가 구조적으로 사라지므로,
    여기는 배포 창 한정 임시 경로로 두고 고치지 않는다(마이그레이션 적용 후 삭제 대상).
    """
    global _raw_cache
    monotonic_now = time.monotonic()
    if _raw_cache and monotonic_now - _raw_cache[0] < _CACHE_TTL_SECONDS:
        return _raw_cache[1], _raw_cache[2]
    async with _raw_cache_lock:
        monotonic_now = time.monotonic()
        if _raw_cache and monotonic_now - _raw_cache[0] < _CACHE_TTL_SECONDS:
            return _raw_cache[1], _raw_cache[2]
        cutoff = (now - timedelta(days=_LOOKBACK_DAYS)).isoformat()
        parents = await asyncio.to_thread(
            fetch_all_rows,
            supabase_admin,
            "area_demand_snapshots",
            "id,source,observed_at,bucket_at",
            1000,
            lambda query: query.eq("source", _SOURCE).gte("observed_at", cutoff),
        )
        parent_ids = [str(row["id"]) for row in parents if row.get("id")]
        lots: list[dict[str, Any]] = []
        for offset in range(0, len(parent_ids), 200):
            batch = parent_ids[offset:offset + 200]
            if not batch:
                continue
            lots.extend(await asyncio.to_thread(
                fetch_all_rows,
                supabase_admin,
                "area_demand_snapshot_lots",
                "snapshot_id,source_lot_id,latitude,longitude,total_spaces,available_spaces",
                1000,
                lambda query, ids=batch: query.in_("snapshot_id", ids),
            ))
        _raw_cache = (monotonic_now, parents, lots)
        return parents, lots


async def _rpc_prefetch_area_demand_points(
    coordinates: list[tuple[float, float]],
    *,
    now: datetime | None = None,
    max_concurrency: int = 6,
) -> int:
    """후보들의 시계열을 **격자 단위로 한 번에** 미리 받아 둔다. 채운 격자 수를 돌려준다.

    왜 필요한가: 캐시만 두면 왕복 수는 격자 수로 줄지만 **여전히 직렬**이다 — 채점이
    후보를 하나씩 돌며 미스마다 한 번씩 기다린다. 슬롯 루프에 들어가기 전에 여기서 한 번에
    병렬로 채워 두면, 채점 경로는 전부 캐시 히트가 되어 왕복 지연이 겹쳐 사라진다.
    (보행 경로를 슬롯당 1회로 묶은 것과 같은 패턴이다.)

    실패는 삼킨다. 예열은 **최적화이지 계약이 아니다** — 여기서 실패해도 채점 경로가 각자
    다시 시도하고, 거기서 실패하면 그때 정직하게 `None`(신호 없음)으로 닫힌다. 예열 실패를
    이유로 코스를 통째로 실패시키면 최적화가 장애 지점이 된다.

    max_concurrency: Render 무료 인스턴스의 단일 워커를 고려한 상한. 격자가 수십 개여도
    동시 왕복은 이 수를 넘지 않는다.
    """
    now = now or datetime.now(timezone.utc)
    unique: list[tuple[float, float]] = []
    seen: set[tuple[float, float]] = set()
    for lat, lng in coordinates:
        key = _grid_key(lat, lng)
        if key in seen or _points_cache_get(key) is not None:
            continue
        seen.add(key)
        unique.append((lat, lng))
    if not unique:
        return 0

    semaphore = asyncio.Semaphore(max(1, max_concurrency))

    async def _one(lat: float, lng: float) -> None:
        async with semaphore:
            try:
                await _load_points(lat, lng, now)
            except Exception as exc:  # noqa: BLE001 — 위 독스트링 참조
                logger.warning("area_demand_prefetch_failed", error=str(exc))

    await asyncio.gather(*(_one(lat, lng) for lat, lng in unique))
    logger.info("area_demand_prefetch", grids=len(unique), requested=len(coordinates))
    return len(unique)


async def _rpc_get_historical_area_demand_forecast(
    latitude: float,
    longitude: float,
    arrival: datetime,
    *,
    now: datetime | None = None,
) -> dict[str, Any] | None:
    """DB 오류나 부족한 표본은 숫자를 만들지 않고 ``None``으로 닫는다."""
    now = now or datetime.now(timezone.utc)
    try:
        points = await _load_points(latitude, longitude, now)
    except Exception as exc:
        # 예전에는 통째로 삼켰다. 실패해도 추천은 나가므로(신호 하나가 빠질 뿐) 계속
        # 닫되, 조용히 사라지지는 않게 남긴다.
        logger.warning("area_demand_points_unavailable", error=str(exc))
        return None
    # 격자 캐시의 같은 시계열을 후보·요청마다 다시 훑지 않게 색인을 쓴다(값은 그대로 — _SeriesIndex).
    forecast = _forecast_from_points(
        points, arrival, now, _series_index_for(_grid_key(latitude, longitude), points)
    )
    if forecast is None:
        return None
    # ⚠️ 반드시 스레드로 내보낸다 — 캐시 미스 1건이 이벤트 루프를 **초 단위**로 막는다.
    # (미스 = 56일치 최대 ~8,000점을 2시간 간격으로 슬라이스하며 매번 forecast+median+sort:
    #  이 파일 docstring 의 실측으로 후보당 0.28~6.4초.)
    #
    # 코스 추천이 자리마다 '지금 서 있는 자리' 기준으로 후보를 다시 추리게 되면서 한 요청이
    # 훑는 **서로 다른 좌표**가 3배가 됐고, 캐시 키에 좌표가 들어가는 이상 미스도 그만큼
    # 늘었다. 게다가 2·3번 자리는 누적 도착이 항상 live 지평(30분) 밖이라 **반드시** 이
    # 이력 경로로 온다. Render 무료 플랜은 워커가 하나라 여기서 루프를 잡으면 같은
    # 프로세스의 다른 요청까지 함께 멈춘다(프런트 타임아웃 20초).
    # 결과값은 그대로다 — 바뀌는 것은 '어느 스레드에서 도느냐' 뿐이다.
    quality = await asyncio.to_thread(_cached_backtest, points, latitude, longitude)
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    if not usable:
        return None
    forecast["validation"] = quality
    return forecast


async def _rpc_get_area_demand_forecast_quality(
    latitude: float,
    longitude: float,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    """해당 권역의 시간 순서 백테스트와 현재 데이터 범위를 반환한다."""
    now = now or datetime.now(timezone.utc)
    points = await _load_points(latitude, longitude, now)
    # 위 get_historical_area_demand_forecast 와 같은 이유로 오프로드한다(같은 비용).
    quality = await asyncio.to_thread(_cached_backtest, points, latitude, longitude)
    if not points:
        return {
            **quality, "usable": False, "point_count": 0,
            "data_from": None, "data_to": None,
        }
    # 공식 모델 승격 기준과 같은 MAE 0.15를 넘으면 사용자 행동 근거로 승격하지 않는다.
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    return {
        **quality,
        "usable": usable,
        "point_count": len(points),
        "data_from": points[0].observed_at.isoformat(),
        "data_to": points[-1].observed_at.isoformat(),
    }


def backtest_forecast_points(points: list[AreaDemandPoint]) -> dict[str, Any]:
    """시간 순서 홀드아웃 MAE. 각 실제값은 그 시점 이전 관측만 사용한다.

    결과는 아래 ``_backtest_forecast_points_reference``(예전 구현)와 **비트 단위로 같다**.
    예전 구현은 2시간 간격 평가점(~321개)마다 앞쪽 전체(최대 ~8,000점)를 다시 훑으며 점마다
    astimezone 을 2~4번 불렀다 — 격자 하나에 CPU 1.3~1.9초, 0.5 CPU 인스턴스에서 벽시계
    2.5~4초였고 코스 한 번(2·3번 자리)과 대기판 by-type 마다 여러 번 돌았다.

    바뀌는 것은 '어떻게 세느냐' 뿐이다.
    - 점마다 UTC 순간·주말 여부·KST 시각(분)·KST 날짜를 **한 번만** 계산한다.
    - 같은 요일군 ±30분 창은 (주말, 시각분) 버킷 61개에서 ``index < i`` 인 점만 읽는다.
      ``_circular_minutes(m, t) <= 30`` 인 m 은 정확히 ``(t + d) % 1440, d ∈ [-30, 30]`` 이다.
      읽은 인덱스를 오름차순으로 정렬해 예전과 **같은 순서**로 median·max·min 에 넣는다.
    - 최근 추세 ``recent_all`` 은 정렬된 앞쪽에서 ``utc < cutoff`` 인 접두부다(정렬이
      안정적이므로 다시 정렬해도 같은 리스트) — bisect 로 끝 위치만 찾는다.
    - 단순 비교치(같은 요일군 중앙값)는 insort 로 유지하는 정렬 리스트에서 구한다. insort_right
      는 같은 값 사이에서 삽입 순서를 지키므로 ``sorted(same_slot)`` 과 원소 단위로 같다.
    - 부동소수 식(baseline·recent_adjustment·round)은 예전과 한 글자도 다르지 않다.
    ⚠️ 행렬 경로의 ``_build_backtest_plan`` · ``_backtest_with_plan`` 이 이 함수와 ``_backtest_forecast_level`` 의 루프·식을
    그대로 옮겨 쓴다 — 여기를 바꾸면 거기도 함께 바꾼다.
    tz 가 없는(naive) 시각, 고정 오프셋이 아닌 tzinfo, NaN 수준이 하나라도 있으면 예전 구현으로
    그대로 넘긴다(그 경우의 의미를 다시 증명하지 않기 위해). 운영 RPC 점은 늘 고정 오프셋·유한값이다.
    """
    for point in points:
        tzinfo = point.observed_at.tzinfo
        if not isinstance(tzinfo, timezone) or point.level != point.level:
            return _backtest_forecast_points_reference(points)
    ordered = sorted(points, key=lambda point: point.observed_at)
    if not ordered:
        return {"sample_count": 0, "mae": None, "baseline_mae": None, "improvement_rate": None}
    total = len(ordered)
    observed = [point.observed_at for point in ordered]
    levels = [point.level for point in ordered]
    instants = [value.astimezone(timezone.utc) for value in observed]
    weekend = [_is_weekend(value) for value in observed]
    clock = [_clock_minutes(value) for value in observed]
    local_dates = [value.astimezone(KST).date() for value in observed]
    buckets: dict[tuple[bool, int], list[int]] = {}
    for position in range(total):
        buckets.setdefault((weekend[position], clock[position]), []).append(position)
    window_offsets = range(-_TIME_WINDOW_MINUTES, _TIME_WINDOW_MINUTES + 1)
    # 같은 요일군 수준을 앞쪽(ordered[:index])만큼 정렬해 둔다(단순 비교치용).
    same_slot_sorted: dict[bool, list[float]] = {True: [], False: []}
    inserted = 0

    predictions: list[tuple[float, float, float]] = []
    eval_cutoff = observed[-1] - timedelta(days=28)
    first_eval_index = next(
        (index for index, value in enumerate(observed) if value >= eval_cutoff),
        total,
    )
    last_eval_at: datetime | None = None
    for index in range(first_eval_index, total):
        actual_at = observed[index]
        if last_eval_at is not None and actual_at - last_eval_at < timedelta(hours=2):
            continue
        last_eval_at = actual_at
        while inserted < index:
            bisect.insort(same_slot_sorted[weekend[inserted]], levels[inserted])
            inserted += 1
        level = _backtest_forecast_level(
            index, instants[index], clock[index], weekend[index],
            buckets, window_offsets, observed, levels, instants, local_dates,
        )
        if level is None:
            continue
        same_slot = same_slot_sorted[weekend[index]]
        if not same_slot:
            continue
        naive = statistics.median(same_slot)
        predictions.append((float(level), levels[index], naive))
    if not predictions:
        return {"sample_count": 0, "mae": None, "baseline_mae": None, "improvement_rate": None}
    mae = sum(abs(predicted - actual) for predicted, actual, _ in predictions) / len(predictions)
    baseline_mae = sum(abs(naive - actual) for _, actual, naive in predictions) / len(predictions)
    improvement = (baseline_mae - mae) / baseline_mae if baseline_mae > 0 else None
    return {
        "sample_count": len(predictions),
        "mae": round(mae, 4),
        "baseline_mae": round(baseline_mae, 4),
        "improvement_rate": round(improvement, 4) if improvement is not None else None,
    }


def _backtest_forecast_level(
    index: int,
    cutoff: datetime,
    target_clock: int,
    target_weekend: bool,
    buckets: dict[tuple[bool, int], list[int]],
    window_offsets: range,
    observed: list[datetime],
    levels: list[float],
    instants: list[datetime],
    local_dates: list[Any],
) -> float | None:
    """``forecast_from_points(ordered[:index], t, now=t)["level"]`` 와 같은 값(t = 평가 시각).

    arrival == now 이므로 horizon 은 0, decay 는 1.0 이다 — 식은 그대로 둔다.
    """
    eligible: list[int] = []
    for offset in window_offsets:
        bucket = buckets.get((target_weekend, (target_clock + offset) % (24 * 60)))
        if not bucket:
            continue
        for position in bucket[: bisect.bisect_left(bucket, index)]:
            if instants[position] < cutoff:
                eligible.append(position)
    eligible.sort()  # 예전과 같은 순서(앞쪽 리스트 순서)
    if len(eligible) < _MIN_SAMPLES or len({local_dates[p] for p in eligible}) < _MIN_DISTINCT_DATES:
        return None
    coverage_days = (
        max(observed[p] for p in eligible)
        - min(observed[p] for p in eligible)
    ).total_seconds() / 86_400.0
    if coverage_days < _MIN_COVERAGE_DAYS:
        return None
    baseline = statistics.median(levels[p] for p in eligible)
    # recent_all == ordered[:recent_end]: 정렬된 앞쪽에서 utc < cutoff 인 부분은 접두부다.
    recent_end = bisect.bisect_left(instants, cutoff, 0, index)
    recent_adjustment = 0.0
    if recent_end >= 9:
        freshness = cutoff - instants[recent_end - 1]
        if timedelta(0) <= freshness <= timedelta(minutes=45):
            recent = statistics.median(levels[recent_end - 3:recent_end])
            previous = statistics.median(levels[recent_end - 9:recent_end - 3])
            arrival = now = observed[index]
            horizon_minutes = max(0.0, (arrival - now).total_seconds() / 60.0)
            decay = max(0.0, 1.0 - horizon_minutes / 180.0)
            recent_adjustment = max(
                -_MAX_RECENT_ADJUSTMENT,
                min(_MAX_RECENT_ADJUSTMENT, (recent - previous) * decay),
            )
    level = _clamp(baseline + recent_adjustment)
    return round(level, 4)


def _backtest_forecast_points_reference(points: list[AreaDemandPoint]) -> dict[str, Any]:
    """예전 구현(정의). 빠른 경로가 전제를 못 세울 때의 폴백이자 동등성 시험의 기준."""
    predictions: list[tuple[float, float, float]] = []
    ordered = sorted(points, key=lambda point: point.observed_at)
    # 10분 자료와 전환 전 15분 자료가 섞여도 최근 28일을 시간으로 자르고, 실제
    # observed_at 기준 2시간 간격으로만 평가한다. 각 예측은 해당 시점 이전 자료만 사용한다.
    if not ordered:
        return {"sample_count": 0, "mae": None, "baseline_mae": None, "improvement_rate": None}
    eval_cutoff = ordered[-1].observed_at - timedelta(days=28)
    first_eval_index = next(
        (index for index, point in enumerate(ordered) if point.observed_at >= eval_cutoff),
        len(ordered),
    )
    last_eval_at: datetime | None = None
    for index in range(first_eval_index, len(ordered)):
        actual = ordered[index]
        if last_eval_at is not None and actual.observed_at - last_eval_at < timedelta(hours=2):
            continue
        last_eval_at = actual.observed_at
        prior = ordered[:index]
        forecast = forecast_from_points(prior, actual.observed_at, now=actual.observed_at)
        if forecast is None:
            continue
        same_slot = [
            point.level for point in prior
            if _is_weekend(point.observed_at) == _is_weekend(actual.observed_at)
        ]
        if not same_slot:
            continue
        naive = statistics.median(same_slot)
        predictions.append((float(forecast["level"]), actual.level, naive))
    if not predictions:
        return {"sample_count": 0, "mae": None, "baseline_mae": None, "improvement_rate": None}
    mae = sum(abs(predicted - actual) for predicted, actual, _ in predictions) / len(predictions)
    baseline_mae = sum(abs(naive - actual) for _, actual, naive in predictions) / len(predictions)
    improvement = (baseline_mae - mae) / baseline_mae if baseline_mae > 0 else None
    return {
        "sample_count": len(predictions),
        "mae": round(mae, 4),
        "baseline_mae": round(baseline_mae, 4),
        "improvement_rate": round(improvement, 4) if improvement is not None else None,
    }


def _cached_backtest(
    points: list[AreaDemandPoint], latitude: float, longitude: float
) -> dict[str, Any]:
    if not points:
        return backtest_forecast_points(points)
    key = (
        round(latitude, 3),
        round(longitude, 3),
        len(points),
        points[-1].observed_at.isoformat(),
    )
    while True:
        with _quality_lock:
            now = time.monotonic()
            cached = _quality_cache.get(key)
            if cached and now - cached[0] < _QUALITY_CACHE_TTL_SECONDS:
                return cached[1]
            running = _quality_inflight.get(key)
            if running is None:
                done = threading.Event()
                _quality_inflight[key] = done
                break
        # 같은 키를 다른 스레드가 계산 중이다 — 끝나면 캐시를 다시 본다. 그쪽이 실패했으면
        # 캐시가 비어 있으므로 다음 바퀴에서 이 호출이 직접 계산한다(예외를 나눠 갖지 않는다).
        running.wait()

    try:
        quality = backtest_forecast_points(points)
    except BaseException:
        with _quality_lock:
            _quality_inflight.pop(key, None)
        done.set()
        raise

    # 예전에는 여기서 _quality_cache.clear() 를 했다. 그런데 키에 좌표가 들어가므로
    # (round(lat,3), round(lng,3), ...) 한 번의 추천 안에서도 후보마다 키가 다르고,
    # 항목을 하나만 남기면 **모든 후보가 반드시 빗나간다** — TTL 30분짜리 캐시가 사실상
    # 없는 것과 같았고 비싼 백테스트가 후보 수만큼 돌았다.
    #
    # 키는 그대로 둔다(좌표를 빼면 다른 지점의 결과를 서로 주고받게 된다). 대신 크기만
    # 묶는다: 만료된 항목을 먼저 걷어내고, 그래도 넘치면 오래된 것부터 버린다.
    with _quality_lock:
        if len(_quality_cache) >= _QUALITY_CACHE_MAX_ENTRIES:
            for stale_key in [k for k, (at, _) in _quality_cache.items()
                              if now - at >= _QUALITY_CACHE_TTL_SECONDS]:
                _quality_cache.pop(stale_key, None)
            while len(_quality_cache) >= _QUALITY_CACHE_MAX_ENTRIES:
                oldest = min(_quality_cache, key=lambda k: _quality_cache[k][0])
                _quality_cache.pop(oldest, None)

        _quality_cache[key] = (now, quality)
        _quality_inflight.pop(key, None)
    done.set()
    return quality


# ── 행렬 경로(P2a — app/services/parking_history.py 의 주차 이력 행렬) ─────────────────
# 격자 캐시·RPC 경로(위)와 완전히 따로 둔 상태다. 위 함수들은 하나도 고치지 않았다.
#
# 무엇이 다른가: 시계열을 격자(round 3자리) 대신 **요청한 정확한 좌표**로 계산한다 — 같은 100m 격자 안의 두 장소가
# 먼저 물은 장소의 시계열·품질을 나눠 받지 않는다(crit7). 비용은 메모로 묶는다.
#
# 메모 셋(모두 키에 세대 번호가 들어간다 — 세대는 프로세스 전체에서 늘어나기만 하므로 옛 내용을 돌려줄 수 없다):
#   _NEAR_MEMO    (반경 안 열들, 세대, 창 시작) → _NearEntry(남는 행·주차장 수·색인)   — 조합이 같으면 좌표가 달라도 같다
#   _SERIES_MEMO  (위도, 경도, 세대, 창 시작)   → (반경 안 열들, 수준 'd')
#   _MQUALITY     (위도, 경도, 세대, 창 시작)   → 백테스트 품질 dict. 반경 안 주차장이 하나면 좌표 대신 그 주차장이 열쇠다
#                 (_quality_key — 가중치가 약분돼 어느 좌표에서나 같은 점유율 시계열이라 백테스트를 되풀이할 까닭이 없다)
# 규칙: 락(_MEMO_LOCK) 하나가 셋과 진행 중 표를 함께 감싼다. 락은 dict 조작에만 잡고 계산 중에는 잡지 않는다.
# 넘치면 가장 오래 안 쓴 것부터 popitem(last=False) — 순회·min() 을 하지 않는다. 더 새 세대를 보면 셋 다 비우고
# 그 세대로 올라가고, 더 옛 세대의 넣기는 버린다(옛 세대로 읽는 호출은 계산만 하고 공유하지 않는다).
# 남는 행·주차장 수는 반경 안 열 조합에만 달려 있다: total > 0 이면 거리(유한) 가중치가 늘 양수다. 그래서 좌표가
# 유한할 때만 메모를 쓴다(NaN 좌표는 거리가 NaN 이라 같은 조합이어도 남는 행이 달라진다 — 메모 없이 계산한다).

_NEAR_MEMO_MAX = 8  # 현실적으로 2~3 (주차장 4곳)
_SERIES_MEMO_MAX = 128
_MQUALITY_MAX = 512


class _Memo:
    """상한 있는 LRU 표 하나 + 그 표의 진행 중(single-flight) 표. 조작은 전부 _MEMO_LOCK 아래에서만."""

    __slots__ = ("cap", "entries", "inflight")

    def __init__(self, cap: int) -> None:
        self.cap = cap
        self.entries: OrderedDict[Any, Any] = OrderedDict()
        self.inflight: dict[Any, threading.Event] = {}


_MEMO_LOCK = threading.Lock()
_NEAR_MEMO = _Memo(_NEAR_MEMO_MAX)
_SERIES_MEMO = _Memo(_SERIES_MEMO_MAX)
_MQUALITY = _Memo(_MQUALITY_MAX)
_MEMOS = (_NEAR_MEMO, _SERIES_MEMO, _MQUALITY)
_memo_generation = 0  # 지금까지 본 가장 높은 세대


class _NearEntry:
    """반경 안 열 조합 하나(세대·창 시작 고정)의 시각 쪽 몫 — 수준과 무관해 같은 조합의 좌표가 나눠 쓴다."""

    __slots__ = ("keep", "counts", "index", "plan", "columns")

    def __init__(
        self,
        keep: array,
        counts: array,
        index: _SeriesIndex | None,
        plan: _BacktestPlan | None = None,
        columns: tuple[int, ...] = (),
    ) -> None:
        self.keep = keep  # 'I' — 남는 행 번호(행렬 기준)
        self.counts = counts  # 'H' — 행마다 반경 안 유효 주차장 수
        self.index = index  # _SeriesIndex(시각만 본다) 또는 None
        self.plan = plan  # _BacktestPlan(시각만 본다) 또는 None(전제를 못 세우면)
        self.columns = columns  # 반경 안 열 번호들


# ── 백테스트 계획(반경 안 열 조합마다 한 벌) ──────────────────────────────────────
# backtest_forecast_points 는 수준(levels)을 ``levels[…]`` 로 **읽기만** 한다. 나머지 — 평가점(2시간 간격), 평가점마다의
# 같은 요일군 ±30분 표본 위치와 그 표본이 _MIN_SAMPLES · _MIN_DISTINCT_DATES · _MIN_COVERAGE_DAYS 를 넘는지, 최근 추세
# 구간의 끝(recent_end)과 45분 신선도 — 는 정렬된 observed_at 수열만의 함수다. 같은 조합의 좌표는 시각 수열이 같으므로
# 그 몫을 한 번만 계산해 두고, 좌표마다는 수준으로 같은 루프만 다시 돈다(좌표당 58~94ms → 16~31ms, 스펙 §1.5).
# ⚠️ 부동소수 식은 backtest_forecast_points · _backtest_forecast_level 에서 한 글자도 바꾸지 않고 옮겼다 — 저쪽을
#    바꾸면 여기도 함께 바꾼다(tests/services/test_area_demand_matrix.py 의 비트 단위 시험이 잠근다).


class _BacktestPlan:
    """평가점마다 (행 번호, 표본 위치 'I' 또는 None(표본 부족), recent_end 또는 −1(추세 없음), 주말 여부)."""

    __slots__ = ("weekend", "evals")

    def __init__(self, weekend: list[bool], evals: list[tuple[int, array | None, int, bool]]) -> None:
        self.weekend = weekend
        self.evals = evals


def _build_backtest_plan(observed: Sequence[datetime]) -> _BacktestPlan | None:
    """정렬된 관측 시각 수열 → 계획. 고정 오프셋이 아닌 tzinfo 가 하나라도 있으면 None(원래 함수로 돌린다)."""
    for value in observed:
        if not isinstance(value.tzinfo, timezone):
            return None
    total = len(observed)
    instants = [value.astimezone(timezone.utc) for value in observed]
    weekend = [_is_weekend(value) for value in observed]
    clock = [_clock_minutes(value) for value in observed]
    local_dates = [value.astimezone(KST).date() for value in observed]
    buckets: dict[tuple[bool, int], list[int]] = {}
    for position in range(total):
        buckets.setdefault((weekend[position], clock[position]), []).append(position)
    window_offsets = range(-_TIME_WINDOW_MINUTES, _TIME_WINDOW_MINUTES + 1)
    evals: list[tuple[int, array | None, int, bool]] = []
    if not total:
        return _BacktestPlan(weekend, evals)
    eval_cutoff = observed[-1] - timedelta(days=28)
    first_eval_index = next(
        (index for index, value in enumerate(observed) if value >= eval_cutoff),
        total,
    )
    last_eval_at: datetime | None = None
    for index in range(first_eval_index, total):
        actual_at = observed[index]
        if last_eval_at is not None and actual_at - last_eval_at < timedelta(hours=2):
            continue
        last_eval_at = actual_at
        # ── 아래는 _backtest_forecast_level 의 시각 쪽 판정 그대로 ──
        cutoff = instants[index]
        target_clock, target_weekend = clock[index], weekend[index]
        eligible: list[int] = []
        for offset in window_offsets:
            bucket = buckets.get((target_weekend, (target_clock + offset) % (24 * 60)))
            if not bucket:
                continue
            for position in bucket[: bisect.bisect_left(bucket, index)]:
                if instants[position] < cutoff:
                    eligible.append(position)
        eligible.sort()
        enough = not (
            len(eligible) < _MIN_SAMPLES or len({local_dates[p] for p in eligible}) < _MIN_DISTINCT_DATES
        )
        if enough:
            coverage_days = (
                max(observed[p] for p in eligible)
                - min(observed[p] for p in eligible)
            ).total_seconds() / 86_400.0
            enough = not coverage_days < _MIN_COVERAGE_DAYS
        recent_end = bisect.bisect_left(instants, cutoff, 0, index)
        trend_end = -1
        if recent_end >= 9:
            freshness = cutoff - instants[recent_end - 1]
            if timedelta(0) <= freshness <= timedelta(minutes=45):
                trend_end = recent_end
        evals.append((index, array("I", eligible) if enough else None, trend_end, target_weekend))
    return _BacktestPlan(weekend, evals)


def _backtest_with_plan(plan: _BacktestPlan, levels: Sequence[float]) -> dict[str, Any]:
    """backtest_forecast_points 와 같은 루프를 계획 위에서 돈다 — 같은 순서·같은 식이라 결과가 비트 단위로 같다."""
    weekend = plan.weekend
    same_slot_sorted: dict[bool, list[float]] = {True: [], False: []}
    inserted = 0
    predictions: list[tuple[float, float, float]] = []
    for index, eligible, trend_end, target_weekend in plan.evals:
        while inserted < index:
            bisect.insort(same_slot_sorted[weekend[inserted]], levels[inserted])
            inserted += 1
        if eligible is None:
            continue
        # ── _backtest_forecast_level 의 수준 쪽 식 그대로 ──
        baseline = statistics.median(levels[p] for p in eligible)
        recent_adjustment = 0.0
        if trend_end >= 0:
            recent = statistics.median(levels[trend_end - 3:trend_end])
            previous = statistics.median(levels[trend_end - 9:trend_end - 3])
            horizon_minutes = max(0.0, 0.0 / 60.0)  # arrival == now (평가 시각)
            decay = max(0.0, 1.0 - horizon_minutes / 180.0)
            recent_adjustment = max(
                -_MAX_RECENT_ADJUSTMENT,
                min(_MAX_RECENT_ADJUSTMENT, (recent - previous) * decay),
            )
        level = round(_clamp(baseline + recent_adjustment), 4)
        # ── backtest_forecast_points 의 나머지 그대로 ──
        same_slot = same_slot_sorted[target_weekend]
        if not same_slot:
            continue
        naive = statistics.median(same_slot)
        predictions.append((float(level), levels[index], naive))
    if not predictions:
        return {"sample_count": 0, "mae": None, "baseline_mae": None, "improvement_rate": None}
    mae = sum(abs(predicted - actual) for predicted, actual, _ in predictions) / len(predictions)
    baseline_mae = sum(abs(naive - actual) for _, actual, naive in predictions) / len(predictions)
    improvement = (baseline_mae - mae) / baseline_mae if baseline_mae > 0 else None
    return {
        "sample_count": len(predictions),
        "mae": round(mae, 4),
        "baseline_mae": round(baseline_mae, 4),
        "improvement_rate": round(improvement, 4) if improvement is not None else None,
    }


class _PointsView(Sequence):
    """행렬 한 좌표의 시계열을 AreaDemandPoint 의 **게으른** 수열로 보인다(점 객체를 미리 만들지 않는다).

    ``_forecast_from_points`` · ``_SeriesIndex`` 는 고치지 않고 이것을 그대로 받는다(len·정수 첨자·조각·반복).
    조각은 리스트를 돌려준다.
    """

    __slots__ = ("_observed", "_keep", "_levels", "_counts")

    def __init__(self, observed: tuple[datetime, ...], keep: array, levels: array, counts: array) -> None:
        self._observed = observed
        self._keep = keep
        self._levels = levels
        self._counts = counts

    def __len__(self) -> int:
        return len(self._keep)

    def __getitem__(self, position):  # type: ignore[override]
        if isinstance(position, slice):
            return [self[k] for k in range(*position.indices(len(self._keep)))]
        return AreaDemandPoint(
            self._observed[self._keep[position]], self._levels[position], self._counts[position]
        )


def _memo_adopt(generation: int) -> bool:
    """(_MEMO_LOCK 아래에서) 더 새 세대면 메모·진행 중 표를 전부 비우고 올라간다. 지금 세대와 같으면 True."""
    global _memo_generation
    if generation > _memo_generation:
        for memo in _MEMOS:
            memo.entries.clear()
            memo.inflight.clear()
        _memo_generation = generation
    return generation == _memo_generation


def _memo_get(memo: _Memo, key: Any, generation: int) -> Any:
    with _MEMO_LOCK:
        if not _memo_adopt(generation):
            return None
        value = memo.entries.get(key)
        if value is not None:
            memo.entries.move_to_end(key)
        return value


def _memo_store(memo: _Memo, key: Any, generation: int, value: Any) -> None:
    """(_MEMO_LOCK 아래에서) 넣고 상한을 지킨다. 옛 세대의 넣기는 버린다."""
    if not _memo_adopt(generation):
        return
    memo.entries[key] = value
    memo.entries.move_to_end(key)
    while len(memo.entries) > memo.cap:
        memo.entries.popitem(last=False)


def _memo_put(memo: _Memo, key: Any, generation: int, value: Any) -> None:
    with _MEMO_LOCK:
        _memo_store(memo, key, generation, value)


def _mflight(memo: _Memo, key: Any, generation: int, compute: Callable[[], Any]) -> Any:
    """메모를 거친 single-flight — ``_cached_backtest`` 와 같은 모양(그 함수는 고치지 않는다).

    같은 키를 동시에 빗나간 호출은 첫 호출의 계산을 기다렸다가 메모에서 받는다. 계산은 락 밖에서 돈다. 예외는 나눠
    갖지 않는다: 계산이 실패하면 진행 중 표시만 지우고, 기다리던 쪽은 다음 바퀴에 직접 계산한다. 옛 세대로 부른
    호출은 표에 끼지 않고 혼자 계산한다.
    """
    done: threading.Event | None = None
    while True:
        with _MEMO_LOCK:
            if not _memo_adopt(generation):
                break
            value = memo.entries.get(key)
            if value is not None:
                memo.entries.move_to_end(key)
                return value
            running = memo.inflight.get(key)
            if running is None:
                done = threading.Event()
                memo.inflight[key] = done
                break
        running.wait()

    try:
        value = compute()
    except BaseException:
        if done is not None:
            with _MEMO_LOCK:
                if memo.inflight.get(key) is done:
                    del memo.inflight[key]
            done.set()
        raise
    if done is not None:
        with _MEMO_LOCK:
            if memo.inflight.get(key) is done:
                del memo.inflight[key]
            _memo_store(memo, key, generation, value)
        done.set()
    return value


def reset_matrix_memos() -> None:
    """테스트 전용 — 행렬 경로 메모를 비운다(세대 기준도 0 으로)."""
    global _memo_generation
    with _MEMO_LOCK:
        for memo in _MEMOS:
            memo.entries.clear()
            memo.inflight.clear()
        _memo_generation = 0


def _build_near_entry(
    observed: tuple[datetime, ...], keep: array, levels: array, counts: array, columns: tuple[int, ...]
) -> _NearEntry:
    # 색인·백테스트 계획은 시각만 본다(수준은 점을 만들 때 자리만 채운다). 조합마다(세대·창 시작별) 한 번, single-flight.
    return _NearEntry(
        keep, counts,
        _SeriesIndex.build(_PointsView(observed, keep, levels, counts)),
        _build_backtest_plan([observed[i] for i in keep]),
        columns,
    )


def _matrix_series(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    start: int,
) -> tuple[_PointsView, _NearEntry]:
    """정확한 좌표의 시계열(게으른 수열)과 그 반경 안 열 조합의 몫. 순수 CPU(I/O 없음), 메모 경유."""
    generation = snapshot.generation
    memoize = math.isfinite(latitude) and math.isfinite(longitude)
    series_key = (latitude, longitude, generation, start)
    if memoize:
        hit = _memo_get(_SERIES_MEMO, series_key, generation)
        if hit is not None:
            near_columns, levels = hit
            entry = _memo_get(_NEAR_MEMO, (near_columns, generation, start), generation)
            if entry is not None:
                return _PointsView(snapshot.observed, entry.keep, levels, entry.counts), entry
    near_columns, keep, levels, counts = _aggregate_matrix(snapshot, latitude, longitude, start)
    if not memoize:
        entry = _build_near_entry(snapshot.observed, keep, levels, counts, near_columns)
        return _PointsView(snapshot.observed, keep, levels, counts), entry
    entry = _mflight(
        _NEAR_MEMO, (near_columns, generation, start), generation,
        lambda: _build_near_entry(snapshot.observed, keep, levels, counts, near_columns),
    )
    _memo_put(_SERIES_MEMO, series_key, generation, (near_columns, levels))
    return _PointsView(snapshot.observed, entry.keep, levels, entry.counts), entry


def _matrix_quality_compute(view: _PointsView, near_entry: _NearEntry) -> dict[str, Any]:
    """좌표 하나의 백테스트 품질 — 조합의 백테스트 계획 위에서 수준만 다시 돈다(backtest_forecast_points 와 비트 단위로 같다).

    계획의 전제(고정 오프셋 tzinfo · 유한한 수준)를 못 세우면 backtest_forecast_points(list(view)) 로 돌린다 — 저장소가 둘 다
    보장하므로 방어용이다.
    """
    plan = near_entry.plan
    levels = view._levels
    if plan is None or len(levels) != len(near_entry.keep) or not all(map(math.isfinite, levels)):
        return backtest_forecast_points(list(view))
    return _backtest_with_plan(plan, levels)


def _quality_key(
    columns: tuple[int, ...], latitude: float, longitude: float, generation: int, start: int
) -> tuple[Any, ...]:
    """_MQUALITY 의 열쇠. 반경 안 주차장이 하나면 그 주차장을 보는 좌표가 백테스트 하나를 나눠 쓰고, 둘 이상이면(거리 가중이
    좌표마다 다르다) 정확한 좌표마다 따로 든다."""
    place = ("lot", columns[0]) if len(columns) == 1 else (latitude, longitude)
    return (*place, generation, start)


def _matrix_quality_for(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    start: int,
    view: _PointsView,
    near_entry: _NearEntry,
) -> dict[str, Any]:
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        return _matrix_quality_compute(view, near_entry)
    return _mflight(
        _MQUALITY, _quality_key(near_entry.columns, latitude, longitude, snapshot.generation, start),
        snapshot.generation,
        lambda: _matrix_quality_compute(view, near_entry),
    )


def _matrix_window_start(snapshot: parking_history.HistorySnapshot, now: datetime) -> int:
    # RPC 경로의 p_since 와 같은 경계: (now − 56일), naive now 는 UTC 로 본다(_load_points_uncached 와 같다).
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return parking_history.window_start(snapshot, now - timedelta(days=_LOOKBACK_DAYS))


def _matrix_forecast(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
) -> dict[str, Any] | None:
    """행렬로 계산한 이력 전망 — get_historical_area_demand_forecast(RPC 경로)의 계산을 줄 단위로 따른다. 순수 CPU."""
    start = _matrix_window_start(snapshot, now)
    points, near_entry = _matrix_series(snapshot, latitude, longitude, start)
    forecast = _forecast_from_points(points, arrival, now, near_entry.index)
    if forecast is None:
        return None
    quality = _matrix_quality_for(snapshot, latitude, longitude, start, points, near_entry)
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    if not usable:
        return None
    forecast["validation"] = quality
    return forecast


def _matrix_quality(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    now: datetime,
) -> dict[str, Any]:
    """행렬로 계산한 권역 품질 — get_area_demand_forecast_quality(RPC 경로)의 계산을 줄 단위로 따른다. 순수 CPU."""
    start = _matrix_window_start(snapshot, now)
    points, near_entry = _matrix_series(snapshot, latitude, longitude, start)
    quality = _matrix_quality_for(snapshot, latitude, longitude, start, points, near_entry)
    if not points:
        return {
            **quality, "usable": False, "point_count": 0,
            "data_from": None, "data_to": None,
        }
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    return {
        **quality,
        "usable": usable,
        "point_count": len(points),
        "data_from": points[0].observed_at.isoformat(),
        "data_to": points[-1].observed_at.isoformat(),
    }


# ── 원본 분기(AREA_DEMAND_SOURCE — rpc | shadow | matrix) ─────────────────────────────────────────
# 공개 함수 셋은 얇은 분기다. rpc(기본)면 if 하나 뒤에 위의 _rpc_* 를 그대로 부른다 — 그 본문은 도입 전 공개 함수의 본문을
# 한 글자도 바꾸지 않고 옮긴 것이다(tests/services/test_area_demand_forecast_service.py 의 원본 고정 시험이 잠근다).
# shadow 는 rpc 와 같은 값을 답하고 행렬과의 차이만 센다(아래 shadow 절). matrix 는 주차 이력 행렬로 답하고, 행렬이 준비 전·오래됨(15분)·기간 부족·
# 열 64개 초과이거나 계산이 실패하면 **그 호출만** RPC 경로로 답한다 — 새 503 은 없다.
#
# RPC 캐시 비우기: 폴백이 한 번이라도 돌면 격자 캐시(_points_cache 등 — 격자 96개면 최대 ~100MB)가 다시 찬다. 행렬이 다시
# 답하기 시작한 첫 호출에서 비운다 — 단 진행 중인 폴백이 없을 때만(끝나지 않은 폴백이 비운 뒤에 다시 채우지 않게).
# _points_locks · _quality_inflight 는 건드리지 않는다(진행 중인 single-flight 를 가르지 않게).
#
# 두 차선: 사람이 화면에서 기다리는 호출(공개 /area-demand/forecast — /waiting 화면, 관리자 품질)은 interactive(동시 1),
# 추천·코스 채점은 ranking(동시 2). 코스 하나가 후보 수십 곳을 한꺼번에 계산해도 대기 화면이 그 뒤에 줄 서지 않는다.
# 메모가 모두 맞는 호출(≤0.5ms)은 차선을 거치지 않고 이벤트 루프에서 바로 답한다.

_INTERACTIVE_LANE_SLOTS = 1
_RANKING_LANE_SLOTS = 2
_FALLBACK_LOG_INTERVAL_S = 60.0
_lanes: tuple[asyncio.AbstractEventLoop, asyncio.Semaphore, asyncio.Semaphore] | None = None
_rpc_caches_dirty = False  # matrix 모드의 폴백이 RPC 경로 캐시를 채웠을 수 있다
_rpc_fallback_inflight = 0  # 지금 RPC 경로로 답하는 중인 matrix 모드 호출 수(이벤트 루프에서만 바뀐다)
_fallback_served = 0  # matrix 모드에서 RPC 경로로 답한 전망·품질 호출 수(부팅 뒤 누적 — /health)
_fallback_logged: dict[str, tuple[float, int]] = {}  # 사유 → (마지막 기록 monotonic, 그 뒤 눌러 둔 수)
_MISS = object()


def _lane(interactive: bool) -> asyncio.Semaphore:
    """지금 이벤트 루프의 차선 세마포어. 루프가 바뀌면(시험은 루프가 시험마다 다르다) 새로 만든다."""
    global _lanes
    loop = asyncio.get_running_loop()
    if _lanes is None or _lanes[0] is not loop:
        _lanes = (loop, asyncio.Semaphore(_INTERACTIVE_LANE_SLOTS), asyncio.Semaphore(_RANKING_LANE_SLOTS))
    return _lanes[1] if interactive else _lanes[2]


def _matrix_since(now: datetime) -> datetime:
    # RPC 경로의 p_since 와 같은 경계: (now − 56일), naive now 는 UTC 로 본다(_load_points_uncached 와 같다).
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return now - timedelta(days=_LOOKBACK_DAYS)


def _clear_rpc_caches() -> None:
    """(이벤트 루프) RPC 경로의 격자 캐시·색인·인턴 표·품질 캐시를 비운다."""
    global _rpc_caches_dirty
    points_entries = len(_points_cache)
    _points_cache.clear()
    _series_indexes.clear()
    _datetime_intern.clear()
    _level_intern.clear()
    with _quality_lock:
        quality_entries = len(_quality_cache)
        _quality_cache.clear()
    _rpc_caches_dirty = False
    logger.info("area_demand_rpc_caches_cleared", points_entries=points_entries, quality_entries=quality_entries)


def _log_fallback(reason: str) -> None:
    """사유마다 60초에 한 줄 — 그 사이의 폴백은 세어 두었다가 다음 줄의 suppressed 로 싣는다."""
    now = time.monotonic()
    last = _fallback_logged.get(reason)
    if last is not None and now - last[0] < _FALLBACK_LOG_INTERVAL_S:
        _fallback_logged[reason] = (last[0], last[1] + 1)
        return
    _fallback_logged[reason] = (now, 0)
    logger.warning("area_demand_source_fallback", reason=reason, suppressed=0 if last is None else last[1])


async def _answer_via_rpc(reason: str, call: Callable[[], Awaitable[Any]], *, served: bool = True) -> Any:
    """matrix 모드에서 이 호출만 RPC 경로로 답한다. served=False 는 답이 아닌 호출(예열)이라 폴백 수에 넣지 않는다."""
    global _fallback_served, _rpc_caches_dirty, _rpc_fallback_inflight
    if served:
        _fallback_served += 1
    _log_fallback(reason)
    _rpc_caches_dirty = True
    _rpc_fallback_inflight += 1
    try:
        return await call()
    finally:
        _rpc_fallback_inflight -= 1


def _matrix_servable(now: datetime) -> tuple[parking_history.HistorySnapshot | None, str]:
    """(이벤트 루프) 행렬로 답해도 되는가. 되면 먼저, 밀린 RPC 캐시 비우기를 한다(진행 중인 폴백이 없을 때만)."""
    snapshot, reason = parking_history.servable(_matrix_since(now))
    if snapshot is not None and _rpc_caches_dirty and _rpc_fallback_inflight == 0:
        _clear_rpc_caches()
    return snapshot, reason


def _newest_servable(
    snapshot: parking_history.HistorySnapshot, now: datetime
) -> parking_history.HistorySnapshot:
    """(이벤트 루프, 차선을 잡은 직후) 기다리는 동안 새 세대가 들어왔으면 그것으로 계산한다. 순수 읽기(O(1)).

    메모는 가장 새 세대만 든다(_memo_adopt). 코스 채점처럼 후보 수십 곳이 차선 앞에서 옛 스냅샷을 쥐고 기다리다 꼬리
    병합이 세대를 올리면, 옛 세대 호출은 single-flight·메모 없이 조합(색인·백테스트 계획)을 저마다 다시 짓는다. 저장소가
    지금 답해도 된다는 스냅샷은 어느 것이든 값이 맞으므로 더 새 것을 쓴다. 새 것이 답할 수 없으면(오래됨 등) 쥔 것 그대로.
    """
    latest, _ = parking_history.servable(_matrix_since(now))
    if latest is not None and latest.generation > snapshot.generation:
        return latest
    return snapshot


def _matrix_forecast_from_memos(
    snapshot: parking_history.HistorySnapshot,
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
) -> Any:
    """시계열·조합·품질 메모가 **모두** 맞으면 이벤트 루프에서 곧바로 전망을 낸다(색인 경유 ≤0.5ms). 하나라도 빗나가면
    _MISS — 계산(수십 ms)은 차선의 스레드에서 _matrix_forecast 가 한다. 값은 _matrix_forecast 와 같다(같은 메모·같은 식)."""
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        return _MISS
    start = _matrix_window_start(snapshot, now)
    generation = snapshot.generation
    key = (latitude, longitude, generation, start)
    with _MEMO_LOCK:
        if not _memo_adopt(generation):
            return _MISS
        series = _SERIES_MEMO.entries.get(key)
        if series is None:
            return _MISS
        near_columns, levels = series
        quality_key = _quality_key(near_columns, latitude, longitude, generation, start)  # 거리를 다시 재지 않는다
        quality = _MQUALITY.entries.get(quality_key)
        if quality is None:
            return _MISS
        near_key = (near_columns, generation, start)
        near_entry = _NEAR_MEMO.entries.get(near_key)
        if near_entry is None or near_entry.index is None:
            return _MISS
        _SERIES_MEMO.entries.move_to_end(key)
        _MQUALITY.entries.move_to_end(quality_key)
        _NEAR_MEMO.entries.move_to_end(near_key)
    points = _PointsView(snapshot.observed, near_entry.keep, levels, near_entry.counts)
    forecast = _forecast_from_points(points, arrival, now, near_entry.index)
    if forecast is None:
        return None
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    if not usable:
        return None
    forecast["validation"] = quality
    return forecast


async def _serve_matrix_forecast(
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
    interactive: bool,
) -> dict[str, Any] | None:
    reason = "matrix_failed"
    try:
        parking_history.ensure_running()
        snapshot, reason = _matrix_servable(now)
        if snapshot is not None:
            forecast = _matrix_forecast_from_memos(snapshot, latitude, longitude, arrival, now)
            if forecast is not _MISS:
                return forecast
            async with _lane(interactive):
                snapshot = _newest_servable(snapshot, now)
                return await asyncio.to_thread(_matrix_forecast, snapshot, latitude, longitude, arrival, now)
    except Exception as exc:  # noqa: BLE001 — 행렬 쪽 어떤 실패도 이 호출을 RPC 경로로 넘길 뿐이다
        logger.warning("area_demand_matrix_failed", kind="forecast", error_type=type(exc).__name__,
                       error=str(exc)[:300])
        reason = "matrix_failed"
    return await _answer_via_rpc(
        reason, lambda: _rpc_get_historical_area_demand_forecast(latitude, longitude, arrival, now=now)
    )


async def _serve_matrix_quality(latitude: float, longitude: float, now: datetime) -> dict[str, Any]:
    reason = "matrix_failed"
    try:
        parking_history.ensure_running()
        snapshot, reason = _matrix_servable(now)
        if snapshot is not None:
            async with _lane(True):
                snapshot = _newest_servable(snapshot, now)
                return await asyncio.to_thread(_matrix_quality, snapshot, latitude, longitude, now)
    except Exception as exc:  # noqa: BLE001 — 위와 같다
        logger.warning("area_demand_matrix_failed", kind="quality", error_type=type(exc).__name__,
                       error=str(exc)[:300])
        reason = "matrix_failed"
    return await _answer_via_rpc(
        reason, lambda: _rpc_get_area_demand_forecast_quality(latitude, longitude, now=now)
    )


async def get_historical_area_demand_forecast(
    latitude: float,
    longitude: float,
    arrival: datetime,
    *,
    now: datetime | None = None,
    interactive: bool = False,
) -> dict[str, Any] | None:
    """DB 오류나 부족한 표본은 숫자를 만들지 않고 ``None``으로 닫는다.

    interactive=True 는 사람이 화면에서 기다리는 호출(공개 /area-demand/forecast)만 넘긴다 — matrix 모드에서 추천·코스
    채점 차선 뒤에 줄 서지 않는다. rpc(기본)·shadow 에서는 쓰이지 않는다.
    """
    source = parking_history.mode()
    if source == "matrix":
        return await _serve_matrix_forecast(
            latitude, longitude, arrival, now or datetime.now(timezone.utc), interactive
        )
    if source == "shadow":
        return await _serve_shadow_forecast(latitude, longitude, arrival, now or datetime.now(timezone.utc))
    return await _rpc_get_historical_area_demand_forecast(latitude, longitude, arrival, now=now)


async def get_area_demand_forecast_quality(
    latitude: float,
    longitude: float,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    """해당 권역의 시간 순서 백테스트와 현재 데이터 범위를 반환한다(관리자 — matrix 모드에서는 interactive 차선)."""
    if parking_history.mode() == "matrix":
        return await _serve_matrix_quality(latitude, longitude, now or datetime.now(timezone.utc))
    return await _rpc_get_area_demand_forecast_quality(latitude, longitude, now=now)


async def prefetch_area_demand_points(
    coordinates: list[tuple[float, float]],
    *,
    now: datetime | None = None,
    max_concurrency: int = 6,
) -> int:
    """후보들의 시계열을 격자 단위로 미리 받아 둔다(_rpc_prefetch_area_demand_points). 채운 격자 수를 돌려준다.

    matrix 모드에서 행렬이 답할 수 있으면 받을 것이 없다 — 곧바로 0. 답할 수 없으면(부팅 직후 등) RPC 경로 그대로 예열한다.
    """
    if parking_history.mode() != "matrix":
        return await _rpc_prefetch_area_demand_points(coordinates, now=now, max_concurrency=max_concurrency)
    now = now or datetime.now(timezone.utc)
    try:
        parking_history.ensure_running()
        snapshot, reason = _matrix_servable(now)
    except Exception as exc:  # noqa: BLE001 — 예열은 최적화다(_rpc_prefetch_area_demand_points 독스트링)
        logger.warning("area_demand_matrix_failed", kind="prefetch", error_type=type(exc).__name__,
                       error=str(exc)[:300])
        snapshot, reason = None, "matrix_failed"
    if snapshot is not None:
        return 0
    return await _answer_via_rpc(
        reason,
        lambda: _rpc_prefetch_area_demand_points(coordinates, now=now, max_concurrency=max_concurrency),
        served=False,
    )


async def prewarm_single_lot_forecast(*, now: datetime | None = None) -> None:
    """수집이 이력에 한 줄을 더하면 전망 메모가 모두 빈다. 주차장이 한 곳이면 시설 전체가 56일 백테스트 하나를 나눠 쓰므로
    (_quality_key) 그것만 미리 계산한다. 행렬이 답할 수 없으면 아무것도 하지 않는다 — 예열이 RPC 로 DB 를 읽지 않게."""
    if parking_history.mode() != "matrix":
        return
    # 56일 창의 맨 앞 행도 10분마다 이 무렵 빠진다. 지금 시각의 창으로 채우면 곧 어긋날 수 있어 1분 뒤의 창으로 채운다.
    now = (now or datetime.now(timezone.utc)) + timedelta(minutes=1)
    snapshot, _reason = _matrix_servable(now)
    if snapshot is None or len(snapshot.columns) != 1:
        return
    lot = snapshot.columns[0]
    await get_historical_area_demand_forecast(lot.latitude, lot.longitude, now + timedelta(minutes=30), now=now)


# ── shadow(AREA_DEMAND_SOURCE=shadow) — 답은 RPC 경로 그대로, 행렬로도 계산해 차이만 센다 ──────────────────────────────
# 손님에게 나가는 값은 한 글자도 바뀌지 않는다: 요청 경로는 RPC 경로의 답을 그대로 돌려주고, 비교는 그 뒤에 스레드에서 돈다(응답은
# 비교를 기다리지 않는다). 비교 쪽의 어떤 예외도 세고 기록할 뿐이다. 승격(shadow → matrix) 판단 기준은 스펙 §5.3.
#
# 비교 재료는 두 곳이다.
#   · 요청 경로 — 이 호출이 **직접** RPC 로 받아 격자 캐시에 넣은 시계열만 쓴다(fetched_here). 캐시 적중이거나 다른 호출이 받는
#     중인 격자는 어느 정확한 좌표의 시계열인지 알 수 없어 비교하지 않는다(_load_points 에 갈고리를 달지 않는다 — 원본 고정).
#   · 자기 탐침 — 적재 스레드가 꼬리 동기화에 성공할 때마다 한 번(하루 ≤288), 고정 좌표(중심·반경 경계 안/밖·주차장 하나·먼 곳)와
#     최근 요청 좌표를 돌아가며 RPC 를 한 번 읽어 비교한다. 병합도 그 스레드에서만 일어나므로 탐침의 스냅샷이 곧 그때의 저장소다.
# 판정(스펙 §3.4(f)): equal · ulp(≤1e-12 — PG 합산 순서·float 표기) · edge(끝자락 — 저장소가 최신 버킷을 아직 못 받았거나
# :06 재시도·비교 중 병합) · rows(안쪽 행 차이 — 진짜 결함) · value(>1e-12). 시계열이 equal/ulp 이고 끝자락 차이가 없으면 전망·품질도
# 비교한다. 기준은 캐시를 거치지 않는 backtest_forecast_points(R) 이다 — 격자 품질 캐시는 같은 격자의 다른 좌표 품질을 줄 수 있다(crit7).
# 예산(10분 창): 요청 비교 ≤10(동시 1), 전망 비교 ≤12, 차이 기록 ≤5. 창이 닫히면 요약 한 줄(비교 또는 적재 꼬리 단계가 낸다).

_SHADOW_WINDOW_S = 600.0
_SHADOW_REQUEST_BUDGET = 10
_SHADOW_REQUEST_INFLIGHT_MAX = 1
_SHADOW_FORECAST_BUDGET = 12
_SHADOW_DIFF_BUDGET = 5
_SHADOW_ULP = 1e-12
_RECENT_COORDS_MAX = 32  # 최근 요청의 정확한 좌표(중복 없음, 메모리에만)
_PROBE_RECENT_MAX = 24
_PROBE_FACILITY_SEEN_MAX = 4096  # distinct_facility_coords 를 세는 집합의 상한
_PROBE_CENTER = (35.8361, 129.2105)
_PROBE_FAR = (35.70, 129.0)
_PROBE_ARRIVAL_AFTER = timedelta(minutes=90)
_PROBE_TIE_CLEARANCE_M = 0.01  # 탐침 좌표는 모든 열까지의 반올림 전 거리가 .x5 경계에서 이만큼 떨어져야 한다(R11)
_PROBE_FIXED = ("center", "edge_in", "edge_out", "one_lot", "far")
# /health.parking_history.shadow — 정수만(스펙 §7.3). 요약 로그는 여기에 건너뜀·실패 수·종류별 탐침 수를 더 싣는다.
_SHADOW_HEALTH_KEYS = (
    "compared", "equal", "ulp", "edge", "rows", "value", "forecast_compared", "forecast_mismatch", "repr_only",
    "served_grid_quality_differs", "probes", "probe_failed", "distinct_facility_coords",
)
_SHADOW_COUNTERS = _SHADOW_HEALTH_KEYS[:-1] + (
    "skipped_budget", "skipped_busy", "skipped_not_servable", "forecast_skipped", "failed",
)


class _ShadowStats:
    """shadow 숫자 한 벌(부팅 뒤 누적 또는 10분 창 하나). 조작은 _SHADOW_LOCK 아래에서만."""

    __slots__ = ("counts", "by_class", "facility")

    def __init__(self) -> None:
        self.counts = dict.fromkeys(_SHADOW_COUNTERS, 0)
        self.by_class = dict.fromkeys(_PROBE_FIXED + ("facility",), 0)  # 비교를 끝낸 탐침 수(던짐·skipped 제외)
        self.facility: set[tuple[float, float]] = set()

    def as_log(self) -> dict[str, Any]:
        return {
            **self.counts,
            "probes_by_class": dict(self.by_class),
            "distinct_facility_coords": len(self.facility),
        }


_SHADOW_LOCK = threading.Lock()  # 이벤트 루프(요청)·기본 풀(요청 비교)·적재 스레드(탐침)가 함께 쓴다
_shadow_total = _ShadowStats()
_shadow_window = _ShadowStats()
_shadow_window_started: float | None = None
_shadow_budget = {"request": 0, "forecast": 0, "diff": 0}
_shadow_request_inflight = 0  # 이벤트 루프에서만 바뀐다
_shadow_tasks: set[asyncio.Task] = set()  # 요청 비교 태스크의 강한 참조(끝나면 빠진다)
_recent_coords: OrderedDict[tuple[float, float], None] = OrderedDict()
_probe_position = 0


def _shadow_mono() -> float:
    """shadow 10분 창의 시계. 시험이 바꿔 끼운다."""
    return time.monotonic()


def _shadow_utcnow() -> datetime:
    """자기 탐침의 now. 시험이 바꿔 끼운다."""
    return datetime.now(timezone.utc)


def _shadow_roll_locked(now: float) -> dict[str, Any] | None:
    """(_SHADOW_LOCK 아래) 창이 닫혔으면 요약을 떼어 내고 새 창을 연다. 첫 호출은 창만 연다."""
    global _shadow_window, _shadow_window_started
    if _shadow_window_started is None:
        _shadow_window_started = now
        return None
    elapsed = now - _shadow_window_started
    if elapsed < _SHADOW_WINDOW_S:
        return None
    summary = {"window_s": round(elapsed), "window": _shadow_window.as_log(), "total": _shadow_total.as_log()}
    _shadow_window = _ShadowStats()
    _shadow_window_started = now
    for name in _shadow_budget:
        _shadow_budget[name] = 0
    return summary


def _shadow_emit_summary(summary: dict[str, Any] | None) -> None:
    if summary is not None:
        logger.info("area_demand_shadow_summary", **summary)


def _shadow_tick() -> None:
    with _SHADOW_LOCK:
        summary = _shadow_roll_locked(_shadow_mono())
    _shadow_emit_summary(summary)


def _shadow_flush() -> None:
    """(종료 때 한 번 — parking_history.stop) 부팅 뒤 누적을 마지막 요약 한 줄로 남긴다(final=True).

    요약은 10분 창이 닫힐 때만 나오므로, 재시작(배포·env 변경)이 오면 마지막 창의 숫자가 로그에 없다. 게이트는 재시작을 넘어
    누적을 합산하므로 종료 직전 total 을 여기서 남긴다. shadow 모드가 아니거나 창을 연 적이 없으면 아무것도 하지 않는다.
    """
    if parking_history.mode() != "shadow":
        return
    with _SHADOW_LOCK:
        if _shadow_window_started is None:
            return
        summary = {
            "window_s": round(max(0.0, _shadow_mono() - _shadow_window_started)),
            "window": _shadow_window.as_log(),
            "total": _shadow_total.as_log(),
            "final": True,
        }
    logger.info("area_demand_shadow_summary", **summary)


async def _shadow_drain(timeout: float) -> int:
    """(종료 때 한 번 — parking_history.stop, shadow 모드, final 요약 직전) 아직 도는 요청 비교를 최대 timeout 초 기다린다 →
    그 안에 못 끝난 수. 비교 결과가 final 줄의 total 에 들어가게 한다(취소하지 않는다)."""
    loop = asyncio.get_running_loop()
    tasks = [task for task in _shadow_tasks if not task.done() and task.get_loop() is loop]
    if not tasks:
        return 0
    _, pending = await asyncio.wait(tasks, timeout=max(0.0, timeout))
    return len(pending)


def _shadow_take(budget: str, limit: int) -> bool:
    """이 10분 창의 예산에서 하나를 쓴다. 남아 있지 않으면 False."""
    with _SHADOW_LOCK:
        summary = _shadow_roll_locked(_shadow_mono())
        allowed = _shadow_budget[budget] < limit
        if allowed:
            _shadow_budget[budget] += 1
    _shadow_emit_summary(summary)
    return allowed


def _shadow_count(*names: str) -> None:
    with _SHADOW_LOCK:
        for stats in (_shadow_total, _shadow_window):
            for name in names:
                stats.counts[name] += 1


def _shadow_failed(origin: str, exc: BaseException) -> None:
    """shadow 쪽 실패 — 세고, 차이 기록 예산 안에서만 한 줄(오류 원문은 내부 로그에만, /health 에는 수만)."""
    _shadow_count("failed")
    if _shadow_take("diff", _SHADOW_DIFF_BUDGET):
        logger.warning("area_demand_shadow_failed", origin=origin, error_type=type(exc).__name__, error=str(exc)[:300])


def _shadow_health() -> dict[str, int]:
    with _SHADOW_LOCK:
        body = {name: _shadow_total.counts[name] for name in _SHADOW_HEALTH_KEYS[:-1]}
        body["distinct_facility_coords"] = len(_shadow_total.facility)
    return body


def _norm(value: Any) -> Any:
    """값으로 비교하려고 -0.0 을 0.0 으로(모든 float x → x + 0.0). dict·list·tuple 을 따라 내려가며 사본을 만든다."""
    if isinstance(value, float):
        return value + 0.0
    if isinstance(value, dict):
        return {key: _norm(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_norm(item) for item in value]
    return value


def _remember_coordinate(latitude: float, longitude: float) -> None:
    """(이벤트 루프) 최근 요청 좌표 고리 — 자기 탐침이 'facility' 로 돌아가며 쓴다. 메모리에만, 최대 32개."""
    if not (math.isfinite(latitude) and math.isfinite(longitude)):
        return
    key = (float(latitude), float(longitude))
    with _SHADOW_LOCK:
        _recent_coords[key] = None
        _recent_coords.move_to_end(key)
        while len(_recent_coords) > _RECENT_COORDS_MAX:
            _recent_coords.popitem(last=False)


def _will_fetch_here(key: tuple[float, float]) -> bool:
    """(이벤트 루프, 순수 읽기 — 무엇도 바꾸지 않는다) 이 호출이 곧 _load_points_uncached 를 **직접** 부를 것인가.

    _load_points 는 이 판정 뒤 await 없이 곧바로 같은 캐시를 보고, 비어 있으면 격자 락을 잡는다. 경합 없는 asyncio.Lock 획득은
    양보하지 않으므로, '신선한 캐시 없음 + 락이 없거나 비어 있고 기다리는 쪽도 없음' 이면 바로 이 호출이 받는다. 기다리는 쪽이 있으면
    (예: 앞선 보유자가 실패하고 막 풀었다) 그쪽이 먼저 받으므로 False. 락의 대기열(_waiters, CPython 3.11 내부)을 볼 수 없으면
    추측하지 않고 False — 요청 비교만 줄고 자기 탐침은 그대로다(R10).
    """
    hit = _points_cache.get(key)
    if hit is not None and time.monotonic() - hit[0] < _POINTS_CACHE_TTL_SECONDS:
        return False
    lock = _points_locks.get(key)
    if lock is None:
        return True
    if not hasattr(lock, "_waiters"):
        return False
    return not lock.locked() and not lock._waiters


async def _serve_shadow_forecast(
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
) -> dict[str, Any] | None:
    """shadow 모드의 전망: RPC 경로로 답한다(값 그대로). 이 호출이 시계열을 직접 받았으면 행렬과의 비교를 뒤에 띄운다."""
    key: tuple[float, float] | None = None
    before = None
    started = 0.0
    try:
        # ── 여기서 RPC 호출까지 await 없음: fetched_here 판정이 _load_points 의 판단과 같은 순간을 본다 ──
        parking_history.ensure_running()
        _remember_coordinate(latitude, longitude)
        grid = _grid_key(latitude, longitude)
        if _will_fetch_here(grid):
            key = grid
        before = parking_history.current()  # g0 — RPC 가 DB 를 읽기 전의 저장소
        started = time.monotonic()
    except Exception as exc:  # noqa: BLE001 — shadow 는 답을 절대 바꾸거나 막지 않는다
        key = None
        _shadow_failed("request", exc)
    served = await _rpc_get_historical_area_demand_forecast(latitude, longitude, arrival, now=now)
    if key is not None:
        try:
            _shadow_after_fetch(latitude, longitude, arrival, now, key, before, started, served)
        except Exception as exc:  # noqa: BLE001
            _shadow_failed("request", exc)
    return served


def _shadow_after_fetch(
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
    key: tuple[float, float],
    before: parking_history.HistorySnapshot | None,
    started: float,
    served: dict[str, Any] | None,
) -> None:
    """(이벤트 루프) 이 호출이 넣은 격자 캐시 항목이 있으면 예산 안에서 비교 태스크를 띄운다(기다리지 않는다)."""
    global _shadow_request_inflight
    entry = _points_cache.get(key)
    if entry is None or entry[0] < started:
        return  # RPC 가 실패했다(답은 None) — 비교할 시계열이 없다
    if before is None:
        _shadow_count("skipped_not_servable")
        return
    latest = parking_history.current()
    generation_changed = latest is None or latest.generation != before.generation
    if _shadow_request_inflight >= _SHADOW_REQUEST_INFLIGHT_MAX:
        _shadow_count("skipped_busy")
        return
    if not _shadow_take("request", _SHADOW_REQUEST_BUDGET):
        _shadow_count("skipped_budget")
        return
    _shadow_request_inflight += 1
    task = asyncio.get_running_loop().create_task(_shadow_request_compare(
        latitude, longitude, arrival, now, entry[1], before, generation_changed, _norm(served),
    ))
    _shadow_tasks.add(task)
    task.add_done_callback(_shadow_tasks.discard)


async def _shadow_request_compare(*args: Any) -> None:
    global _shadow_request_inflight
    try:
        await asyncio.to_thread(_shadow_compare, "request", *args)
    except Exception as exc:  # noqa: BLE001
        _shadow_failed("request", exc)
    finally:
        _shadow_request_inflight = max(0, _shadow_request_inflight - 1)


def _shadow_reference(
    points: list[AreaDemandPoint], arrival: datetime, now: datetime
) -> tuple[dict[str, Any], dict[str, Any] | None]:
    """RPC 시계열만으로 낸 기준 (품질, 전망) — 캐시 없음. 전망은 RPC 경로의 계산(색인·격자 품질 캐시 없이)과 usable 기준 그대로."""
    quality = backtest_forecast_points(points)
    forecast = _forecast_from_points(points, arrival, now, None)
    if forecast is None:
        return quality, None
    usable = bool(
        quality["sample_count"] >= 30
        and quality["mae"] is not None
        and quality["mae"] <= 0.15
        and quality["improvement_rate"] is not None
        and quality["improvement_rate"] >= 0.20
    )
    if not usable:
        return quality, None
    forecast["validation"] = quality
    return quality, forecast


def _shadow_compare(
    origin: str,
    latitude: float,
    longitude: float,
    arrival: datetime,
    now: datetime,
    rpc_points: Sequence[AreaDemandPoint],
    before: parking_history.HistorySnapshot | None,
    generation_changed: bool,
    served: Any,
) -> str:
    """RPC 시계열 R 과 스냅샷 before(g0)의 행렬 시계열 M 을 비교해 센다 → 판정 이름('skipped' 면 세지 않음).

    작업 스레드 또는 적재 스레드에서 돈다. servable()·kick·ensure_running 을 부르지 않는다. served 는 요청 경로가 실제로 돌려준 값
    (_norm 사본), 탐침이면 None.
    """
    _shadow_tick()
    since = _matrix_since(now)
    if (
        before is None
        or parking_history.to_us(since) < before.floor_us
        or len(before.columns) > parking_history.MAX_COLUMNS
    ):
        _shadow_count("skipped_not_servable")
        return "skipped"
    start = parking_history.window_start(before, since)
    matrix_points, _ = _matrix_series(before, latitude, longitude, start)
    r_len, m_len = len(rpc_points), len(matrix_points)
    # 공통 지평까지만 본다: 한쪽에만 있는 맨 끝(저장소가 아직 못 받은 버킷 등)은 trailing 으로 따로 센다.
    r_cut, m_cut = r_len, m_len
    if r_len and m_len:
        horizon = min(rpc_points[-1].observed_at, matrix_points[-1].observed_at)
        r_cut = bisect.bisect_right(rpc_points, horizon, key=attrgetter("observed_at"))
        m_cut = bisect.bisect_right(matrix_points, horizon, key=attrgetter("observed_at"))
    trailing = (r_len - r_cut) + (m_len - m_cut)
    first_diff: int | None = None
    max_diff = 0.0
    for position in range(min(r_cut, m_cut)):
        rpc_point, matrix_point = rpc_points[position], matrix_points[position]
        if rpc_point.observed_at != matrix_point.observed_at or rpc_point.lot_count != matrix_point.lot_count:
            first_diff = position
            break
        max_diff = max(max_diff, abs(rpc_point.level - matrix_point.level))
    if first_diff is None and r_cut != m_cut:
        first_diff = min(r_cut, m_cut)
    if r_len == 0 and m_len == 0:
        kind = "equal"
    elif r_cut == 0 or m_cut == 0:
        kind = "edge" if generation_changed else "rows"
    elif first_diff is not None:
        # 마지막 공유 자리에서만 갈렸다(:06 재시도가 최신 버킷을 바꿈) 또는 비교 중 병합 → 끝자락. 그보다 안쪽이면 구멍(B3 결함).
        kind = "edge" if generation_changed or first_diff >= min(r_cut, m_cut) - 1 else "rows"
    elif max_diff == 0.0:
        kind = "equal" if trailing == 0 else "edge"
    elif max_diff <= _SHADOW_ULP:
        kind = "ulp"
    else:
        kind = "value"

    check: dict[str, Any] | None = None
    if kind in ("equal", "ulp") and trailing == 0:
        if _shadow_take("forecast", _SHADOW_FORECAST_BUDGET):
            reference_quality, reference = _shadow_reference(list(rpc_points), arrival, now)
            matrix_start = _matrix_window_start(before, now)
            view, near_entry = _matrix_series(before, latitude, longitude, matrix_start)
            matrix_quality = _matrix_quality_for(before, latitude, longitude, matrix_start, view, near_entry)
            matrix_forecast = _matrix_forecast(before, latitude, longitude, arrival, now)
            check = {
                "ok": (_norm(reference_quality) == _norm(matrix_quality)
                       and _norm(reference) == _norm(matrix_forecast)),
                "repr_differs": repr((reference_quality, reference)) != repr((matrix_quality, matrix_forecast)),
                "served_differs": origin == "request" and served != _norm(reference),
                "reference": reference, "reference_quality": reference_quality,
                "matrix": matrix_forecast, "matrix_quality": matrix_quality,
            }
        else:
            _shadow_count("forecast_skipped")

    counted = ["compared", kind]
    if check is not None:
        counted.append("forecast_compared")
        if not check["ok"]:
            counted.append("forecast_mismatch")
        elif check["repr_differs"]:
            counted.append("repr_only")
        if check["served_differs"]:
            counted.append("served_grid_quality_differs")
    _shadow_count(*counted)

    event_kind = "forecast" if check is not None and not check["ok"] else (None if kind == "equal" else kind)
    if event_kind is not None and _shadow_take("diff", _SHADOW_DIFF_BUDGET):
        at = None
        if first_diff is not None:
            at = (rpc_points[first_diff] if first_diff < r_cut else matrix_points[first_diff]).observed_at.isoformat()
        reference = check["reference"] if check is not None else None
        matrix_forecast = check["matrix"] if check is not None else None
        log = logger.info if event_kind in ("edge", "ulp") else logger.warning
        log(
            "area_demand_shadow_diff",
            origin=origin, kind=event_kind, lat3=round(latitude, 3), lng3=round(longitude, 3),
            rpc_rows=r_len, matrix_rows=m_len, trailing=trailing, first_diff_at=at,
            max_abs_level_diff=max_diff, gen_changed=generation_changed,
            ref_level=reference["level"] if reference else None,
            matrix_level=matrix_forecast["level"] if matrix_forecast else None,
            ref_usable=None if check is None else reference is not None,
            matrix_usable=None if check is None else matrix_forecast is not None,
            ref_quality=check["reference_quality"] if check is not None else None,
            matrix_quality=check["matrix_quality"] if check is not None else None,
            generation=before.generation,
        )
    return kind


# ── 자기 탐침(적재 스레드) ──────────────────────────────────────────────────────────────────────────


def _raw_distance_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """calculate_haversine_distance(spot/travel.py) 의 반올림 전 값 — 같은 식·같은 순서. 탐침 좌표를 고르는 데만 쓴다."""
    r_lat1, r_lng1, r_lat2, r_lng2 = map(math.radians, [lat1, lng1, lat2, lng2])
    d_lat = r_lat2 - r_lat1
    d_lng = r_lng2 - r_lng1
    a = math.sin(d_lat / 2)**2 + math.cos(r_lat1) * math.cos(r_lat2) * math.sin(d_lng / 2)**2
    return 6371000 * (2 * math.asin(min(1.0, math.sqrt(a))))


def _clear_of_ties(latitude: float, longitude: float, columns: Sequence[parking_history.LotColumn]) -> bool:
    for column in columns:
        tenths = _raw_distance_m(latitude, longitude, column.latitude, column.longitude) * 10.0
        if abs((tenths - math.floor(tenths)) - 0.5) < _PROBE_TIE_CLEARANCE_M * 10.0:
            return False
    return True


def _north_of_column(column: parking_history.LotColumn, meters: float) -> tuple[float, float]:
    """열에서 정북으로 반올림 전 거리가 meters 인 좌표(위도 이분 탐색)."""
    low, high = column.latitude, column.latitude + 0.05
    for _ in range(100):
        middle = (low + high) / 2.0
        if _raw_distance_m(middle, column.longitude, column.latitude, column.longitude) < meters:
            low = middle
        else:
            high = middle
    return high, column.longitude


def _clear_point_north(
    column: parking_history.LotColumn, meters: float, columns: Sequence[parking_history.LotColumn]
) -> tuple[float, float] | None:
    # 같은 반올림 칸 안에서 조금씩 옮겨 가며, 모든 열까지의 거리가 .x5 경계에서 0.01m 이상 떨어진 첫 좌표.
    for nudge in (0.0, -0.02, 0.02, -0.03, 0.03):
        point = _north_of_column(column, meters + nudge)
        if _clear_of_ties(*point, columns):
            return point
    return None


@lru_cache(maxsize=4)
def _probe_fixed_targets(
    columns: tuple[parking_history.LotColumn, ...],
) -> tuple[tuple[str, tuple[float, float]], ...]:
    """열 구성에서 정하는 고정 탐침 좌표: 중심, 반경 경계 안(반올림 2000.0 m)·밖(2000.1 m — 중심에서 가장 가까운 열의 정북),
    주차장 하나(다른 열에서 가장 먼 열의 정북 300 m), 먼 곳. 열이 없으면 중심·먼 곳만."""
    targets: list[tuple[str, tuple[float, float]]] = [("center", _PROBE_CENTER)]
    if columns:
        nearest = min(columns, key=lambda c: _raw_distance_m(*_PROBE_CENTER, c.latitude, c.longitude))
        for probe_class, meters in (("edge_in", 2000.0), ("edge_out", 2000.1)):
            point = _clear_point_north(nearest, meters, columns)
            if point is not None:
                targets.append((probe_class, point))
        lonely = max(columns, key=lambda c: min(
            (_raw_distance_m(c.latitude, c.longitude, o.latitude, o.longitude) for o in columns if o != c),
            default=math.inf,
        ))
        point = _clear_point_north(lonely, 300.0, columns)
        if point is not None:
            targets.append(("one_lot", point))
    targets.append(("far", _PROBE_FAR))
    return tuple(targets)


def _next_probe_target(snapshot: parking_history.HistorySnapshot) -> tuple[str, tuple[float, float]]:
    """돌림 순서 [center, edge_in, edge_out, one_lot, far] + 최근 요청 좌표 24개(facility)에서 다음 하나."""
    global _probe_position
    fixed = _probe_fixed_targets(tuple(snapshot.columns))
    with _SHADOW_LOCK:
        recent = list(reversed(_recent_coords))[:_PROBE_RECENT_MAX]
        cycle = list(fixed) + [("facility", coordinate) for coordinate in recent]
        target = cycle[_probe_position % len(cycle)]
        _probe_position += 1
    return target


def _shadow_self_probe(snapshot: parking_history.HistorySnapshot) -> str | None:
    """(적재 스레드, 꼬리 동기화 성공 뒤 한 번) 다음 탐침 좌표를 RPC 로 한 번 읽어 그 스냅샷과 비교한다 → 판정 이름.

    RPC 인자는 _fetch_points_via_rpc 와 같다(그 함수는 이벤트 루프용이라 여기서 부르지 않는다). 실패는 probe_failed 로 셀 뿐 적재
    상태와 무관하다. probes 는 시도 수, probes_by_class·distinct_facility_coords 는 비교를 **끝낸** 수다 — 비교가 던지거나
    건너뛴('skipped') 탐침은 표본으로 치지 않는다(그 종류가 한 번도 비교되지 않았는데 게이트의 표본 수를 채우지 않게)."""
    if parking_history.mode() != "shadow":
        return None
    _shadow_tick()
    probe_class, (latitude, longitude) = _next_probe_target(snapshot)
    now = _shadow_utcnow()
    _shadow_count("probes")
    try:
        since = (now - timedelta(days=_LOOKBACK_DAYS)).astimezone(timezone.utc).isoformat()
        response = supabase_admin.rpc(_POINTS_RPC, {
            "p_latitude": float(latitude),
            "p_longitude": float(longitude),
            "p_since": since,
            "p_radius_m": _RADIUS_M,
            "p_source": _SOURCE,
        }).execute()
        rpc_points = _points_from_payload(getattr(response, "data", None))
    except Exception as exc:  # noqa: BLE001
        _shadow_count("probe_failed")
        logger.warning("area_demand_shadow_probe_failed", probe_class=probe_class,
                       error_type=type(exc).__name__, error=str(exc)[:300])
        return None
    try:
        kind = _shadow_compare(
            f"probe:{probe_class}", latitude, longitude, now + _PROBE_ARRIVAL_AFTER, now,
            rpc_points, snapshot, False, None,
        )
    except Exception as exc:  # noqa: BLE001
        _shadow_failed(f"probe:{probe_class}", exc)
        return None
    if kind != "skipped":
        with _SHADOW_LOCK:
            for stats in (_shadow_total, _shadow_window):
                stats.by_class[probe_class] += 1
                if probe_class == "facility" and len(stats.facility) < _PROBE_FACILITY_SEEN_MAX:
                    stats.facility.add((latitude, longitude))
    return kind


def _health_extra() -> dict[str, Any]:
    """/health.parking_history 에 더할 숫자 — 정수만(좌표·키·오류 원문 없음). 메모리만 읽는다. shadow 칸은 shadow 모드에서만."""
    body: dict[str, Any] = {
        "memo": {
            "series": len(_SERIES_MEMO.entries),
            "near": len(_NEAR_MEMO.entries),
            "quality": len(_MQUALITY.entries),
        },
        "fallback_served": _fallback_served,
    }
    if parking_history.mode() == "shadow":
        body["shadow"] = _shadow_health()
    return body


def reset_source_dispatch() -> None:
    """테스트 전용 — 분기 상태(폴백 수·기록 억제·캐시 더러움·진행 중 수·차선)와 shadow 숫자·창·예산·최근 좌표를 비운다."""
    global _lanes, _rpc_caches_dirty, _rpc_fallback_inflight, _fallback_served
    global _shadow_total, _shadow_window, _shadow_window_started, _shadow_request_inflight, _probe_position
    _lanes = None
    _rpc_caches_dirty = False
    _rpc_fallback_inflight = 0
    _fallback_served = 0
    _fallback_logged.clear()
    with _SHADOW_LOCK:
        _shadow_total = _ShadowStats()
        _shadow_window = _ShadowStats()
        _shadow_window_started = None
        for name in _shadow_budget:
            _shadow_budget[name] = 0
        _recent_coords.clear()
        _probe_position = 0
    _shadow_request_inflight = 0
    _shadow_tasks.clear()
    _probe_fixed_targets.cache_clear()


# 주차 이력 모듈은 이 모듈을 import 하지 않는다(순환) — 대신 여기서 알려 둔다. 대입뿐이다(스레드·I/O·로그 없음).
parking_history.register_health_extra(_health_extra)
parking_history.register_shadow_probe(_shadow_self_probe)
parking_history.register_shadow_flush(_shadow_flush)
parking_history.register_shadow_drain(_shadow_drain)
