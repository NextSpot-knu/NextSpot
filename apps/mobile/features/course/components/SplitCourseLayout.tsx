// 펼친 화면(폭 600 이상)의 코스 — 전체 폭 지도 위 오른쪽에 카드. 손잡이를 끌어내리거나 누르면 카드가 아래로 접혀 지도가 다 보인다.
// 지도 크기는 바꾸지 않는다 — 구글 지도는 크기가 바뀌면 건드릴 때까지 일부가 검게 남는다(12-30 에뮬레이터).
// 놓았을 때 접을지 펼지는 홈 추천 카드와 같은 규칙(@/lib/sheetSnap)이다. 화면을 떠나면 펼친 상태로 돌아간다.
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { nextSheetState } from '@/lib/sheetSnap';
import { Pressable, Text } from '~/components/ui';
import { useT } from '~/lib/i18n/I18nProvider';
import { haptic } from '~/lib/platform/haptics';
import { springs } from '~/lib/theme/tokens';

export const SHEET_SHADOW = '0px -8px 30px rgba(43, 35, 32, 0.12)';
/** 접었을 때 남는 손잡이 줄의 높이. */
const HANDLE_HEIGHT = 48;
const SPRING = { ...springs.sheet, reduceMotion: ReduceMotion.System };

export function SplitCourseLayout({
  renderMap,
  cardWidth,
  scrollRef,
  children,
}: {
  /** 카드가 지금 가린 오른쪽 폭을 받아 지도를 그린다. */
  renderMap: (coveredRight: number) => ReactNode;
  cardWidth: number;
  scrollRef: RefObject<ScrollView | null>;
  children: ReactNode;
}) {
  const t = useT();
  const [open, setOpen] = useState(true);
  const drop = useSharedValue(0); // 0 펼침 · 1 접힘
  const dragStart = useSharedValue(0);
  const travel = useSharedValue(1); // 접힐 때 내려가는 거리

  const move = useCallback(
    (next: boolean) => {
      setOpen(next);
      drop.value = withSpring(next ? 0 : 1, SPRING);
    },
    [drop],
  );
  const openRef = useRef(open);
  openRef.current = open;
  const settle = useCallback(
    (offset: number, velocity: number) => {
      const next = nextSheetState(openRef.current ? 'normal' : 'minimized', offset, velocity) !== 'minimized';
      if (next !== openRef.current) haptic('selection');
      move(next);
    },
    [move],
  );
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-12, 12])
        .failOffsetX([-24, 24])
        .onStart(() => {
          dragStart.value = drop.value;
        })
        .onUpdate((e) => {
          drop.value = Math.min(1, Math.max(0, dragStart.value + e.translationY / travel.value));
        })
        .onEnd((e) => {
          runOnJS(settle)(e.translationY, e.velocityY);
        }),
    [drop, dragStart, travel, settle],
  );

  useFocusEffect(
    useCallback(
      () => () => {
        setOpen(true);
        drop.value = 0;
      },
      [drop],
    ),
  );

  // 스프링이 0 아래로 살짝 넘어도 카드 밑이 뜨지 않게 막는다.
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateY: Math.max(0, drop.value) * travel.value }] }));
  const label = t(open ? 'card.detailsCollapse' : 'card.detailsExpand');

  return (
    <View
      className="flex-1 overflow-hidden"
      onLayout={(e) => {
        travel.value = Math.max(1, e.nativeEvent.layout.height - HANDLE_HEIGHT);
      }}
    >
      {renderMap(open ? cardWidth : 0)}
      {/* 실제 지도에는 zIndex 1 이 걸린다(course.tsx) — 지도가 카드를 가리지 않게 그보다 위에 둔다. */}
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, right: 0, width: cardWidth, zIndex: 2 }, cardStyle]}>
        <View className="flex-1 rounded-t-3xl bg-white" style={{ boxShadow: SHEET_SHADOW }}>
          <GestureDetector gesture={pan}>
            <View collapsable={false}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ expanded: open }}
                onPress={() => {
                  haptic('selection');
                  move(!open);
                }}
                noFeedback
                className="items-center justify-center gap-[2px]"
                style={{ height: HANDLE_HEIGHT }}
              >
                <View className="h-[6px] w-[64px] rounded-full bg-muk/20" />
                <Text className="text-[11px] leading-[16px] text-gold-deep" weight="bold">
                  {label}
                </Text>
              </Pressable>
            </View>
          </GestureDetector>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1 }}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
            // 외장 키보드 초점은 위 설정을 따르지 않는다 — 접힌 카드 안으로 들어오면 펼친다.
            onFocus={open ? undefined : () => move(true)}
          >
            {children}
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}
