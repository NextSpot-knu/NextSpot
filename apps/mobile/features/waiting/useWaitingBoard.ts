// 대기 보드 데이터 훅 — 웹 apps/web/app/waiting/page.tsx 의 조회 흐름을 옮겼다(내부 지역·구역 줄 제외).
//
// 같은 것: 익명 세션 먼저 확인 → 4유형을 **하나씩 차례로**(서버가 동시 요청에 503 을 낸다) 45초 제한으로 묻고, 도착하는 섹터부터
// 그린다 → 실패한 유형만 2초 뒤 한 번 더 → 전부 실패했을 때만 오류 화면. 503 은 0.5초 뒤, 그 밖의 전멸은 2.5초 뒤 자동 1회.
// 캐시가 이미 그려져 있으면 이후 조회는 조용히 돌고 실패해도 화면을 갈아치우지 않는다(스테일-우선).
// 세션이 나중에 생기면(SIGNED_IN) 실패 화면을 스스로 다시 채운다(웹 I22).
// 가정 시각 프리셋(D11 ①, G5a-05): 고른 시각을 by-type `assumed_at`·대기 기준 시각·권역 곡선·캐시에 쓴다. 바꾸면 로더부터 다시.
// 화면에 돌아올 때(D16 ⓑ, G5a-24): 웹은 라우트가 다시 마운트되며 캐시를 먼저 그린 뒤 로더 없이 다시 받는다 — 앱은 포커스마다 같게.
// 켜 둔 '지금' 보드는 받은 지 한 시간이 지나면 조용히 다시 받는다(웹과 같은 boardRefetchDue) — 도착 전망·대기 분·오늘 휴무는 받은 때의 답이다.
// '다시 시도'(D16 ⓓ, G5a-23): 웹처럼 백오프만 풀고 다시 받는다. 자동 재시도 표식은 되돌리지 않는다.
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAssumedPreset } from '~/components/AssumedTimeSelect';
import { useFocusedInterval } from '~/components/ui/NowChip';
import { estimatesFromFeed } from '~/features/home/homeModel';
import { ensureAnonymousSession } from '~/lib/core/anonymousSession';
import { isServiceUnavailable, loadSharedCongestionEstimates, recommendByType } from '~/lib/core/apiClient';
import { assumedAtIsoForPreset } from '~/lib/core/assumedTime';
import { createPublicClient } from '~/lib/core/supabase';
import { useI18n } from '~/lib/i18n/I18nProvider';
import { REGION } from '@/lib/region';
import { arrivalHourOf, boardRefetchDue, boardWaitBaseMs, estimateWait, type WaitEstimate } from '@/lib/waitEstimate';

import { fetchAreaDemandCurve, sessionAreaDemandCurve } from './api';
import { curveBaseKey, curveForBase, mergeAreaCurve, usableCurve, type AreaDemandCurve } from './areaCurve';
import {
  BOARD_FILLS_WEAKER_TIERS,
  BOARD_TYPES,
  PER_TYPE_LIMIT,
  buildSector,
  dropStaleLiveDemand,
  estimateLevelsOf,
  mergeSectors,
  type BoardRow,
  type Sector,
} from './boardData';
import { loadBoardCache, saveBoardCache } from './boardCache';

/** 추정 피드·'지금' 곡선을 다시 받는 박자. 피드는 4분 공유 캐시, 곡선은 10분 칸(api.ts)이 요청 수를 막는다. */
const AUX_REFRESH_MS = 5 * 60 * 1000;
const USER_LOCATION = { lat: REGION.center.lat, lng: REGION.center.lng };

interface Run {
  id: number;
  controller: AbortController;
  /** 끝났거나 끊긴 시각. 도는 중(예약된 자동 재시도만 남은 run 포함)이면 null. 새로고침이 받는 중인 조회를 끊지 않게 쓴다. */
  endedAt: number | null;
}

type Settled = PromiseSettledResult<Awaited<ReturnType<typeof recommendByType>>>;

export interface WaitingBoard {
  /** 다 찬(캐시 포함) 보드. */
  sectors: Sector[] | null;
  /** 로딩 중에 먼저 도착한 섹터(다 차면 null). 지금 프리셋의 것만 — 옛 프리셋 조각이 새 배지 아래 보이지 않는다. */
  partial: Sector[] | null;
  loading: boolean;
  failed: boolean;
  retry: () => void;
  estimateLevels: Record<string, number>;
  waitOf: (row: BoardRow) => WaitEstimate;
}

export function useWaitingBoard(): WaitingBoard {
  const { locale } = useI18n();
  const preset = useAssumedPreset();
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  // 조회 도중 프리셋이 바뀌면 옛 조회는 남은 유형을 묻지 않고 결과도 버린다.
  const presetRef = useRef(preset);
  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  // 캐시는 첫 렌더에서 한 번 읽는다(화면이 빈 로더를 거치지 않게). 다른 가정 시각의 캐시는 안 쓴다.
  const [initial] = useState(() => loadBoardCache(preset));
  const [sectors, setSectors] = useState<Sector[] | null>(initial?.sectors ?? null);
  const sectorsRef = useRef(sectors);
  sectorsRef.current = sectors;
  const [partialBoard, setPartialBoard] = useState<{ preset: string; sectors: Sector[] } | null>(null);
  const [loading, setLoading] = useState(initial === null);
  const [failed, setFailed] = useState(false);

  /** 화면의 결과를 받은 시각(캐시면 저장된 시각). 결과가 없으면 null. */
  const receivedAtRef = useRef<number | null>(initial?.savedAt ?? null);
  const renderedPresetRef = useRef<string | null>(initial !== null ? preset : null);
  const failedRef = useRef(false);
  const loadingRef = useRef(initial === null);
  const retriedRef = useRef(false);
  const unavailableRetriedRef = useRef(false);
  const runRef = useRef<Run | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // 화면이 포커스를 잃은 사이 프리셋이 바뀌어 조회를 미뤘다 — 돌아오면 포커스 새로고침이 받는다(L1).
  const staleOnFocusRef = useRef(false);
  const isFocused = useIsFocused();
  const focusedRef = useRef(isFocused);
  focusedRef.current = isFocused;

  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms));
  }, []);

  const fetchBoard = useCallback(
    // timed: 켜 둔 화면의 한 시간 새로고침 — 전부 실패하면 곧바로 되묻지 않는다(다음 시도가 5분 뒤에 있다).
    async (continued?: Run, timed = false) => {
      let run = continued;
      if (!run) {
        runRef.current?.controller.abort();
        if (runRef.current) runRef.current.endedAt = Date.now();
        run = { id: (runRef.current?.id ?? 0) + 1, controller: new AbortController(), endedAt: null };
        runRef.current = run;
      }
      const thisRun = run;
      const signal = thisRun.controller.signal;
      const stale = () => signal.aborted || runRef.current !== thisRun || presetRef.current !== preset;
      if (stale()) return;

      staleOnFocusRef.current = false;
      setPartialBoard(null);
      // 화면에 같은 가정 시각의 결과가 이미 있으면 조용한 새로고침(로더 생략) — 스테일-우선.
      const silent = receivedAtRef.current !== null && renderedPresetRef.current === preset;
      setLoading(!silent);
      loadingRef.current = !silent;
      setFailed(false);
      failedRef.current = false;
      const showFailed = () => {
        thisRun.endedAt = Date.now();
        setFailed(true);
        failedRef.current = true;
        setSectors(null);
        setPartialBoard(null);
        setLoading(false);
        loadingRef.current = false;
        receivedAtRef.current = null;
        renderedPresetRef.current = null;
      };
      const keepCached = () => {
        thisRun.endedAt = Date.now();
        setPartialBoard(null);
        setLoading(false);
        loadingRef.current = false;
      };
      const assumedAt = () => assumedAtIsoForPreset(preset);

      // 세션부터. 없으면 보드 요청을 보내지 않고 다음 가입 창 뒤에 한 번만 다시 묻는다(로더 유지).
      const session = await ensureAnonymousSession();
      if (stale()) return;
      if (!session) {
        if (!retriedRef.current) {
          retriedRef.current = true;
          later(() => void fetchBoard(thisRun), Math.min(5000, Math.max(2500, ensureAnonymousSession.retryInMs())));
          return;
        }
        if (silent) return keepCached();
        return showFailed();
      }

      const results: Settled[] = [];
      for (const type of BOARD_TYPES) {
        if (stale()) return;
        try {
          const value = await recommendByType(type, USER_LOCATION, [], PER_TYPE_LIMIT, undefined, undefined, signal, 45000, assumedAt(), BOARD_FILLS_WEAKER_TIERS);
          results.push({ status: 'fulfilled', value });
        } catch (reason) {
          results.push({ status: 'rejected', reason });
        }
        // 도착하는 대로 그린다. 앞 유형이 하나라도 실패했으면 마지막 커밋까지 기다린다(끼어들지 않게).
        if (!silent && !stale() && results.every((r) => r.status === 'fulfilled')) {
          const shown = results
            .map((r, i) => (r.status === 'fulfilled' ? buildSector(BOARD_TYPES[i], r.value, localeRef.current) : null))
            .filter((s): s is Sector => s !== null);
          if (shown.length > 0) setPartialBoard({ preset, sectors: shown });
        }
      }

      // 두 번째 패스: 실패한 유형만, 2초 뒤, 여전히 하나씩.
      if (results.some((r) => r.status === 'rejected') && (!timed || results.some((r) => r.status === 'fulfilled'))) {
        if (stale()) return;
        await new Promise((resolve) => setTimeout(resolve, 2000));
        for (let i = 0; i < BOARD_TYPES.length; i++) {
          if (results[i].status !== 'rejected') continue;
          if (stale()) return;
          try {
            const value = await recommendByType(BOARD_TYPES[i], USER_LOCATION, [], PER_TYPE_LIMIT, undefined, undefined, signal, 45000, assumedAt(), BOARD_FILLS_WEAKER_TIERS);
            results[i] = { status: 'fulfilled', value };
          } catch {
            /* 실패 유지 — 나머지 섹터로 보드는 뜬다 */
          }
        }
      }

      if (stale()) return; // 다른 프리셋으로 바뀌었다 — 이 결과는 그리지도 캐시하지도 않는다
      if (results.every((r) => r.status === 'rejected')) {
        if (timed) return keepCached();
        const allUnavailable = results.every((r) => r.status === 'rejected' && isServiceUnavailable(r.reason));
        if (allUnavailable && !unavailableRetriedRef.current) {
          unavailableRetriedRef.current = true;
          later(() => void fetchBoard(thisRun), 500);
          return;
        }
        // 첫 진입 직행 시 세션 부트스트랩이 끝나기 전 401 로 전멸할 수 있다 — 유예 후 자동 1회.
        if (!allUnavailable && !retriedRef.current) {
          retriedRef.current = true;
          later(() => void fetchBoard(thisRun), 2500);
          return;
        }
        if (silent) return keepCached();
        return showFailed();
      }

      const next = mergeSectors(
        results.map((r, i) => (r.status === 'fulfilled' ? buildSector(BOARD_TYPES[i], r.value, localeRef.current) : undefined)),
        silent ? (sectorsRef.current ?? []) : [],
      );
      const endedAt = Date.now();
      thisRun.endedAt = endedAt;
      setSectors(next);
      setPartialBoard(null);
      setLoading(false);
      loadingRef.current = false;
      renderedPresetRef.current = preset;
      receivedAtRef.current = endedAt; // 일부만 받았어도 한 시간 뒤에 다시 묻는다(웹과 같다)
      // 남긴 이전 구역이 있으면 저장하지 않는다 — 옛 구역이 새 저장 시각을 달고 24시간 한도를 넘겨 살지 않게.
      if (silent && results.some((r) => r.status === 'rejected')) return;
      saveBoardCache(next, preset, endedAt);
    },
    [later, preset],
  );

  // 효과·콜백이 fetchBoard 를 ref 로 부른다 — 프리셋이 바뀔 때 마운트 효과와 포커스 효과가 둘 다 받지 않게(L3).
  const fetchBoardRef = useRef(fetchBoard);
  fetchBoardRef.current = fetchBoard;

  // 프리셋이 바뀌면 이 효과가 이전 조회를 끊고(정리) 새 가정 시각으로 다시 시작한다.
  // 화면이 포커스를 잃은 사이(코스 탭에서 프리셋을 바꾼 경우)에는 받지 않고, 돌아올 때 포커스 새로고침이 받는다(L1).
  useEffect(() => {
    if (focusedRef.current) void fetchBoardRef.current();
    else staleOnFocusRef.current = true;
    const timers = timersRef.current;
    return () => {
      if (runRef.current) runRef.current.endedAt = Date.now();
      runRef.current?.controller.abort();
      timers.forEach(clearTimeout);
    };
  }, [preset]);

  // 화면으로 돌아올 때마다 조용히 다시 받는다(D16 ⓑ — 웹은 방문마다 마운트되며 캐시를 먼저 그린 뒤 로더 없이 다시 받는다.
  // 서버에 사용자별 180초 캐시가 있어 탭을 오가도 노출 행이 곧바로 쌓이지 않는다). 첫 포커스는 건너뛴다 — 마운트 효과가 이미 보냈다.
  // 결과가 없는 채 실패 화면이면 웹처럼 로더부터 다시 받고, 이미 받는 중이면 건드리지 않는다.
  const firstFocusRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusRef.current) {
        firstFocusRef.current = false;
        if (!staleOnFocusRef.current) return;
      }
      // 받는 중인 조회는 끊지 않는다(M2) — 이전 프리셋의 결과가 남아 있어도 진행 중이면 그대로 둔다.
      if (runRef.current && runRef.current.endedAt === null) return;
      if (staleOnFocusRef.current || receivedAtRef.current !== null || (failedRef.current && !loadingRef.current)) {
        void fetchBoardRef.current();
      }
    }, []),
  );

  // 자가 회복: 익명 세션이 나중에 생기면 실패 화면을 스스로 다시 채운다.
  useEffect(() => {
    const { data } = createPublicClient().auth.onAuthStateChange((event, session) => {
      // 끊겼던 세션을 되찾으면 SIGNED_IN 대신 TOKEN_REFRESHED 가 온다.
      if ((event !== 'SIGNED_IN' && event !== 'TOKEN_REFRESHED') || !session || !failedRef.current) return;
      retriedRef.current = false;
      later(() => void fetchBoardRef.current(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [later]);

  // 웹 '다시 시도' = 백오프를 풀고 다시 받는다(G5a-23). 자동 재시도 표식은 되돌리지 않는다.
  const retry = useCallback(() => {
    ensureAnonymousSession.resetBackoff();
    void fetchBoardRef.current();
  }, []);

  // 'now' 기준 시각은 상태로 고정한다 — 렌더 중 new Date() 는 숫자를 흔든다. 30초마다 갱신(도착 시각은 분까지 말한다),
  // 대기·순서·한산 시각은 5분 박자(boardWaitBaseMs)로만 다시 센다. 가정 시각이면 그 시각이 기준이다.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useFocusedInterval(() => setNowMs(Date.now()), 30 * 1000);

  // 받은 지 한 시간이 지난 '지금' 보드. 박자는 위 30초 시계다(다른 탭·백그라운드에서는 멈추고 돌아오면 바로).
  // 가정 시각은 묻지 않는다 — 정해 둔 시각에 대한 답이라 '지금'이라고 말하지 않는다.
  useEffect(() => {
    if (preset === 'now' && boardRefetchDue(nowMs, receivedAtRef.current, runRef.current?.endedAt ?? null)) {
      void fetchBoardRef.current(undefined, true);
    }
  }, [nowMs, preset]);

  // ── 보조 피드: 시설별 혼잡 추정 · 권역 수요 곡선. 둘 다 실패해도 내장 시간대 곡선으로 계속한다. ──
  // 추정은 관측 시각이 든 원본을 두고 계산할 때 60분을 본다(홈 useFacilities 와 같다).
  const [estimateById, setEstimateById] = useState<Record<string, unknown>>({});
  const estimateLevels = useMemo(() => estimateLevelsOf(estimateById, new Date(nowMs)), [estimateById, nowMs]);
  const loadEstimates = async () => {
    try {
      const feed = await loadSharedCongestionEstimates();
      if (feed?.available) setEstimateById(estimatesFromFeed(feed));
    } catch {
      /* 추정 피드 없음 — 직전 원본은 60분 판정에 맡긴다 */
    }
  };

  // 가정 시각이 가리키는 절대 시각 — 대기·한산 시각 계산의 기준점. 'now' 면 null.
  const assumedIso = assumedAtIsoForPreset(preset);
  const baseAtMs = assumedIso ? new Date(assumedIso).getTime() : null;
  const baseKey = curveBaseKey(baseAtMs, nowMs);

  // 권역 수요 곡선은 기준 시각별로 따로 둔다 — 프리셋을 바꿔도 오늘 곡선이 토요일 카드에 남지 않는다. 받은 기준으로 돌아가면 다시 받지 않는다.
  const [areaCurves, setAreaCurves] = useState<Record<string, AreaDemandCurve>>({});
  const loadCurve = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const curve =
          baseAtMs !== null
            ? await fetchAreaDemandCurve(signal, Date.now(), new Date(baseAtMs))
            : await sessionAreaDemandCurve();
        if (!signal?.aborted) setAreaCurves((prev) => mergeAreaCurve(prev, baseKey, usableCurve(curve) ?? {}));
      } catch {
        /* 곡선 없음 */
      }
    },
    [baseAtMs, baseKey],
  );
  useEffect(() => {
    const controller = new AbortController();
    void loadCurve(controller.signal);
    return () => controller.abort();
  }, [loadCurve]);
  useFocusedInterval(() => {
    void loadEstimates();
    if (baseAtMs === null) void loadCurve();
  }, AUX_REFRESH_MS);
  const areaCurve = curveForBase(areaCurves, baseKey);

  const effectiveBaseMs = baseAtMs ?? nowMs;
  const waitBaseMs = baseAtMs ?? boardWaitBaseMs(nowMs);

  const waitOf = useCallback(
    (row: BoardRow): WaitEstimate => ({
      ...estimateWait({
        facilityType: row.type,
        serverWaitMinutes: row.expectedWait,
        rankingWaitMinutes: row.rankingWait,
        baselineWaitMinutes: row.baselineWait,
        capacity: row.capacity,
        measuredLevel: row.congestionLevel,
        estimateLevel: estimateLevels[row.facilityId] ?? null,
        areaDemandLevel: row.areaDemandLevel,
        tourismRelativeIndex: row.areaDemandTourismEvidence?.relativeIndex ?? null,
        tourismDistanceM: row.areaDemandTourismEvidence?.distanceM ?? null,
        travelMinutes: row.expectedTravel,
        baseAt: new Date(waitBaseMs),
        areaCurve,
      }),
      arrivalHour: arrivalHourOf(new Date(effectiveBaseMs), row.expectedTravel),
    }),
    [estimateLevels, areaCurve, waitBaseMs, effectiveBaseMs],
  );

  const partial = partialBoard?.preset === preset ? partialBoard.sectors : null;
  return {
    sectors: dropStaleLiveDemand(sectors, nowMs),
    partial: dropStaleLiveDemand(partial, nowMs),
    loading,
    failed,
    retry,
    estimateLevels,
    waitOf,
  };
}
