import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

// 버튼마다 기기에 따로 묻지 않게 값·구독을 앱에 하나만 둔다. 첫 화면부터 끝까지 쓰므로 기기 구독은 풀지 않는다.
let current: boolean | undefined;
let started = false;
const listeners = new Set<() => void>();

function set(value: boolean): void {
  current = value;
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  if (!started) {
    started = true;
    AccessibilityInfo.addEventListener('reduceMotionChanged', set);
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (current === undefined) set(v); // 그 사이 온 바뀜 알림이 더 새 값이다
      })
      .catch(() => undefined);
  }
  return () => {
    listeners.delete(notify);
  };
}

/**
 * 기기의 '동작 줄이기' — 켜고 끄면 바로 따라간다. Reanimated 의 useReducedMotion 은 앱 시작 때 한 번 읽은 값이라
 * 첫 값으로만 쓰고, 이후 바뀜은 AccessibilityInfo 의 reduceMotionChanged 로 받는다.
 */
export function useReduceMotion(): boolean {
  const initial = useReducedMotion();
  return useSyncExternalStore(subscribe, () => current ?? initial);
}
