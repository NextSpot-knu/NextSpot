// 하단 탭 막대 치수 훅 — 계산은 navMetricsCore.ts(docs/MOBILE_WEB_PARITY.md §4.2 F1).
// 화면 코드에 15·24·101·116 을 직접 쓰지 않는다 — 여기 export 와 tokens 의 NAV_BAR_HEIGHT·NAV_CLEARANCE 만 쓴다.
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { navInsetsFor, type NavInsets } from './navMetricsCore';

export { NAV_GAP, isTabRoute, navInsetsFor, type NavInsets } from './navMetricsCore';

/** 지금 경로의 치수 — 경로를 구독한다. 탭 안팎을 오가는 자리(토스트)만 쓴다. */
export function useNavInsets(): NavInsets {
  const pathname = usePathname();
  const { bottom } = useSafeAreaInsets();
  return navInsetsFor(pathname, bottom);
}

/** 탭 화면(app/(tabs)) 안에서 쓰는 치수. 탭 경로에서는 늘 같은 값이라 경로를 구독하지 않는다 — 구독하면 탭을 옮길 때마다 열어 둔 탭이 모두 다시 그려진다. */
export function useTabInsets(): NavInsets {
  const { bottom } = useSafeAreaInsets();
  return navInsetsFor('/', bottom);
}
