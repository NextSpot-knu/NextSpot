// 현재 시각 칩 — "현재 14:32 기준"(웹 components/NowChip.tsx). 시계 11 + 맥동하는 6px 비취 점 + 10px 글자. 30초마다 갱신.
// 맥동 = Tailwind animate-ping 2s: 1.5초 동안 scale 1→2 · opacity .6→0 (cubic-bezier(0,0,.2,1)), 0.5초 쉼. 동작 줄이기에서는 고리를 그리지 않는다.
import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Clock } from '~/components/ui/icons';

import { useT } from '~/lib/i18n/I18nProvider';
import { appStateEnv, startVisibilityPoller } from '~/lib/platform/appState';
import { colors } from '~/lib/theme/tokens';

import { cn } from './cn';
import { Icon } from './Icon';
import { Text } from './Text';
import { useReduceMotion } from './useReduceMotion';

export function formatClock(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** 화면이 보이는 동안만 `run` 을 돈다 — 화면에 올 때 바로 한 번, 그 뒤 ms 마다. 가려진 탭은 계속 떠 있어 타이머를 직접 멈춰야 한다. */
export function useFocusedInterval(run: () => unknown, ms: number): void {
  const runRef = useRef(run);
  runRef.current = run;
  useFocusEffect(
    useCallback(() => {
      runRef.current();
      return startVisibilityPoller(() => runRef.current(), ms, {}, appStateEnv());
    }, [ms]),
  );
}

function PingRing() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, { duration: 1500, easing: Easing.bezier(0, 0, 0.2, 1) }),
        withTiming(1, { duration: 500 }),
      ),
      -1,
    );
    return () => cancelAnimation(p);
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - p.value), transform: [{ scale: 1 + p.value }] }));
  // Animated.View 에는 className 을 주지 않는다 — 웹 빌드에서 버려져 고리가 크기 0 이 된다(LoadingReveal 과 같은 이유).
  return <Animated.View style={[{ position: 'absolute', height: 6, width: 6, borderRadius: 9999, backgroundColor: colors.jade }, style]} />;
}

export function NowChip({ className }: { className?: string }) {
  const t = useT();
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const [now, setNow] = useState(() => formatClock(new Date()));
  useFocusedInterval(() => setNow(formatClock(new Date())), 30_000);
  return (
    <View
      className={cn(
        // self-start 를 두지 않는다 — 쓰는 곳이 모두 웹 `flex items-center` 줄이라 줄 가운데에 서야 한다(self-start 면 브랜드 칩보다
        // 2~3px 위, G4b-06·G5a-04). 세로 줄(column) 안에 둘 때는 부르는 쪽이 className 으로 self-start 를 준다.
        'flex-row items-center gap-[4px] rounded-full border border-line bg-hanji-deep/70 px-[8px] py-[2px]',
        className,
      )}
    >
      <Icon icon={Clock} size={11} color="muk-soft" />
      <View className="h-[6px] w-[6px] items-center justify-center" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {reduceMotion || !focused ? null : <PingRing />}
        <View className="h-[6px] w-[6px] rounded-full bg-jade" />
      </View>
      <Text className="text-[10px] leading-[15px] text-muk-soft" weight="medium">
        {t('common.nowTime', { time: now })}
      </Text>
    </View>
  );
}
