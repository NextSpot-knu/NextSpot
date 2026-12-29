'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { REGION } from '@/lib/region';
import { apiClient, getInternalRegionInfrastructures } from './api-client';
import { useRegion } from './regionContext';
import type { RegionPack } from './regionPacks';

/**
 * 혼잡 알림(인앱 옵트인) 훅 — 정적 export 데모용.
 *
 * 서버 Web Push/VAPID 인프라 없이 브라우저 Notification API + 로컬 폴링만 사용한다.
 * 저장한 장소(localStorage: nextspot_saved_facilities)의 현재 혼잡도를
 * /api/v1/infrastructures(apiClient) 로 주기적으로 조회해, 어떤 장소가 '한산'(<0.3)으로
 * 바뀌면 로컬 Notification 을 띄운다. 같은 장소를 반복 알림하지 않도록 마지막 상태를
 * localStorage 에 기록해 '한산으로의 전이' 시점에만 1회 알린다.
 *
 * 모든 브라우저 전용 API 는 SSR/정적 export 안전하게 가드한다(절대 throw 하지 않음).
 */

// 저장한 장소 목록(app/saved/page.tsx 와 동일 키/스키마)
const SAVED_KEY = 'nextspot_saved_facilities';
// 알림 on/off 옵트인 상태
const ENABLED_KEY = 'nextspot_congestion_alerts_enabled';
// 시설별 마지막으로 관측한 '한산 여부' — 전이 감지 및 중복 알림 방지
const NOTIFIED_KEY = 'nextspot_congestion_alerts_notified';

// '한산' 임계값(이하이면 한산). main/page.tsx 의 혼잡 신호등(<0.25=blue/한산)과 정합적인
// 여유 상단 경계. 0.3 미만을 한산 트리거로 사용한다.
const CALM_THRESHOLD = 0.3;
// 폴링 주기(ms) — 데모에서 과도한 호출을 피하되 반응성 유지(3분).
const POLL_INTERVAL_MS = 3 * 60 * 1000;

export type AlertPermission = 'default' | 'granted' | 'denied' | 'unsupported';

interface SavedFacility {
  id: string;
  name: string;
  [k: string]: unknown;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined';
}

function notificationSupported(): boolean {
  return isBrowser() && typeof Notification !== 'undefined';
}

function readPermission(): AlertPermission {
  if (!notificationSupported()) return 'unsupported';
  try {
    return Notification.permission as AlertPermission;
  } catch {
    return 'unsupported';
  }
}

function readSavedFacilities(): SavedFacility[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (f): f is SavedFacility => !!f && typeof f.id === 'string' && typeof f.name === 'string',
    );
  } catch {
    return [];
  }
}

function readNotifiedMap(): Record<string, boolean> {
  if (!isBrowser()) return {};
  try {
    const raw = window.localStorage.getItem(NOTIFIED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeNotifiedMap(map: Record<string, boolean>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(NOTIFIED_KEY, JSON.stringify(map));
  } catch {
    /* 저장 실패는 무시(할당량 초과 등) — 절대 throw 하지 않음 */
  }
}

/** /api/v1/infrastructures 응답에서 시설 id -> 최신 혼잡도(0~1|null) 맵을 만든다. */
function buildCongestionMap(items: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if (!Array.isArray(items)) return out;
  for (const raw of items) {
    const f = raw as {
      id?: unknown;
      congestion?: { level?: unknown; isCurrent?: unknown } | null;
    };
    if (!f || typeof f.id !== 'string') continue;
    // 서버가 '지금이 아니다' 라고 판정한 관측(30분 초과·단건)으로는 알림을 보내지 않는다.
    // 이 알림 문구는 "지금 한산해요" 다 — 한 달 전 0.2 로 휴대폰을 울리면, 앱을 열었을 때
    // 카드가 말하는 '추정 · 혼잡' 과 정반대의 약속을 한 셈이 된다(2026-09-20 적대적 검토).
    // 판정이 없는 구 서버 응답(undefined)은 종전대로 통과시킨다.
    const notNow = f.congestion?.isCurrent === false;
    const level =
      !notNow && f.congestion && typeof f.congestion.level === 'number' ? f.congestion.level : null;
    out[f.id] = level;
  }
  return out;
}

export interface UseCongestionAlerts {
  /** 옵트인(사용자가 켠 상태) 여부 */
  enabled: boolean;
  /** 브라우저 알림 권한 상태 */
  permission: AlertPermission;
  /** Notification API 지원 여부 */
  supported: boolean;
  /** 마지막 폴링에서 오류가 있었는지(백엔드 다운 등) — UI 힌트용, 동작은 계속됨 */
  lastCheckFailed: boolean;
  /** 토글: 켜져 있으면 끄고, 꺼져 있으면 권한 요청 후 켠다. */
  toggle: () => Promise<void>;
  /** 명시적으로 끄기 */
  disable: () => void;
}

/**
 * @param packOverride 지역 묶음. 주지 않으면 지금 지역(useRegion — 프로바이더 밖이면 경주). 경주는 오늘과 같은 공개
 *   /infrastructures 를 같은 REGION.bounds 로 묻고, 내부 지역은 내부 계정 전용 경로(/internal/regions/{id}/infrastructures)를
 *   그 지역 경계로 묻는다 — 공개 경로는 경주 행만 주므로 내부 지역 저장 장소의 혼잡이 거기에는 없다.
 */
export function useCongestionAlerts(packOverride?: RegionPack): UseCongestionAlerts {
  const regionPack = useRegion().pack;
  const pack = packOverride ?? regionPack;
  const internalRegionId = pack.features.supabaseFallback ? null : pack.id;
  const internalBounds = pack.bounds;
  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<AlertPermission>('default');
  const [lastCheckFailed, setLastCheckFailed] = useState(false);

  // 폴링 타이머 및 재진입 방지 플래그
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const runningRef = useRef(false);

  // 초기 마운트: 클라이언트에서만 권한/옵트인 상태 복원(SSR 안전)
  useEffect(() => {
    setPermission(readPermission());
    if (!isBrowser()) return;
    try {
      const saved = window.localStorage.getItem(ENABLED_KEY);
      // 권한이 실제로 granted 일 때만 '켜짐'으로 복원(권한이 나중에 회수된 경우 방지)
      setEnabled(saved === 'true' && readPermission() === 'granted');
    } catch {
      /* noop */
    }
  }, []);

  /** 저장한 장소들의 혼잡도를 조회해 '한산 전이'에 대해 알림을 띄운다. */
  const check = useCallback(async () => {
    if (!notificationSupported() || readPermission() !== 'granted') return;
    if (runningRef.current) return; // 이전 폴링이 아직 진행 중이면 건너뜀
    runningRef.current = true;

    const saved = readSavedFacilities();
    if (saved.length === 0) {
      runningRef.current = false;
      return;
    }

    try {
      // 저장한 장소의 혼잡도만 보면 되는데 예전에는 **시설 전체**를 받아 왔다(황리단길
      // bbox 만 해도 542곳). 3분마다 그걸 반복하면 화면에 쓰지도 않는 수백 KB 가 계속 오간다.
      // 서비스 지역은 경주 황리단길 하나이고 저장 장소도 그 안에 있으므로, 메인 화면과
      // 같은 REGION.bounds 를 그대로 걸어 받아 올 범위를 좁힌다(동작은 그대로).
      const items = internalRegionId
        ? (await getInternalRegionInfrastructures(internalRegionId, {
            minLat: internalBounds.minLat,
            maxLat: internalBounds.maxLat,
            minLng: internalBounds.minLng,
            maxLng: internalBounds.maxLng,
          })).items
        : await apiClient.get('/api/v1/infrastructures', {
        timeoutMs: 20000, // 목록 전체의 본문을 받는 시간까지 잰다
        params: {
          minLat: String(REGION.bounds.minLat),
          maxLat: String(REGION.bounds.maxLat),
          minLng: String(REGION.bounds.minLng),
          maxLng: String(REGION.bounds.maxLng),
        },
      });
      setLastCheckFailed(false);

      const congestion = buildCongestionMap(items);
      const notified = readNotifiedMap();
      let changed = false;

      for (const place of saved) {
        const level = congestion[place.id];
        if (typeof level !== 'number') continue; // 데이터 없음 → 판단 보류

        const isCalm = level < CALM_THRESHOLD;
        const wasCalm = notified[place.id] === true;

        if (isCalm && !wasCalm) {
          // 한산으로 '전이' — 1회 알림
          //
          // 깃발은 **알림이 실제로 만들어졌을 때만** 세운다. 예전에는 catch 로 삼킨 뒤에도
          // notified[id] = true 를 찍었는데, 그러면 알림이 뜨지 않은 전이가 '이미 알렸다' 로
          // 기록돼 **그 한산은 영영 사라진다** — 다시 붐볐다가 또 한산해질 때까지 기회가 없다.
          // (권한이 세션 중 취소되거나 브라우저가 생성을 막으면 생성자는 던진다.)
          // 실패해서 깃발이 안 서면 다음 주기에 다시 시도하는데, 그 시점에도 isCalm 을 새로
          // 판정하므로 '이미 붐벼진 곳' 에 뒤늦게 알리는 일은 없다.
          let delivered = false;
          try {
            new Notification('한산해졌어요 🍃', {
              body: `'${place.name}'이(가) 지금 한산해요. 다녀오기 좋은 때예요!`,
              tag: `nextspot-calm-${place.id}`, // 같은 장소 알림은 OS 레벨에서도 대체
              icon: '/icon.svg',
            });
            delivered = true;
          } catch {
            /* 생성 실패 — 깃발을 세우지 않아 다음 주기에 다시 시도한다 */
          }
          if (delivered) {
            notified[place.id] = true;
            changed = true;
          }
        } else if (!isCalm && wasCalm) {
          // 다시 붐빔 → 플래그 해제(다음 전이에서 재알림 허용)
          notified[place.id] = false;
          changed = true;
        }
      }

      // 더 이상 저장돼 있지 않은 장소의 잔여 플래그 정리
      const savedIds = new Set(saved.map((s) => s.id));
      for (const id of Object.keys(notified)) {
        if (!savedIds.has(id)) {
          delete notified[id];
          changed = true;
        }
      }

      if (changed) writeNotifiedMap(notified);
    } catch {
      // 백엔드 미기동/네트워크 실패 → 조용히 무시하고 다음 주기에 재시도
      setLastCheckFailed(true);
    } finally {
      runningRef.current = false;
    }
  }, [internalRegionId, internalBounds]);

  // enabled + 권한 granted 일 때만 폴링 시작(즉시 1회 + 주기)
  useEffect(() => {
    if (!enabled || !notificationSupported() || permission !== 'granted') {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    // 백그라운드 탭에서는 폴링을 건너뛴다(숨은 탭이 전체 데이터셋을 계속 조회하지 않도록).
    const pollIfVisible = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void check();
    };

    pollIfVisible(); // 켜자마자(보이는 경우) 즉시 1회 확인
    timerRef.current = setInterval(pollIfVisible, POLL_INTERVAL_MS);

    // 탭이 다시 보이게 되면 즉시 한 번 재확인(숨어 있는 동안 놓친 전이 반영).
    const onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) void check();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [enabled, permission, check]);

  const disable = useCallback(() => {
    setEnabled(false);
    if (isBrowser()) {
      try {
        window.localStorage.setItem(ENABLED_KEY, 'false');
      } catch {
        /* noop */
      }
    }
  }, []);

  const toggle = useCallback(async () => {
    // 지원하지 않으면 아무 동작도 하지 않음
    if (!notificationSupported()) {
      setPermission('unsupported');
      return;
    }

    // 이미 켜져 있으면 끈다
    if (enabled) {
      disable();
      return;
    }

    // 권한 요청(반드시 사용자 명시적 동작에서 호출)
    let result: AlertPermission = readPermission();
    if (result === 'default') {
      try {
        result = (await Notification.requestPermission()) as AlertPermission;
      } catch {
        result = readPermission();
      }
    }
    setPermission(result);

    if (result === 'granted') {
      setEnabled(true);
      if (isBrowser()) {
        try {
          window.localStorage.setItem(ENABLED_KEY, 'true');
        } catch {
          /* noop */
        }
      }
    } else {
      // denied/default → 켜지 않음
      disable();
    }
  }, [enabled, disable]);

  return {
    enabled,
    permission,
    supported: notificationSupported(),
    lastCheckFailed,
    toggle,
    disable,
  };
}
