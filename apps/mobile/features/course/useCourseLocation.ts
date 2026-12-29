// 코스 기준 위치 — 대안 화면과 같은 읽기(useRecommendLocation: 동의 → 이미 허용된 권한 → 8초 제한 → 지역 밖·실패면 경주 중심 + 안내 토스트).
// 권한 묻기는 이 화면에서 하지 않는다. 첫 계획은 위치를 1초까지만 기다리고, 그보다 늦게 온 위치는(8초를 넘겨도) 계획을 한 번 더 짜게 한다.
import { useEffect, useState } from 'react';

import { useRecommendLocation } from '~/features/explore/useRecommendLocation';
import { useT } from '~/lib/i18n/I18nProvider';

export interface CourseCoords {
  lat: number;
  lng: number;
}

const NO_PARAMS = { lat: null, lng: null };
const FIRST_PLAN_WAIT_MS = 1000;

export function useCourseLocation(): { coords: CourseCoords; ready: boolean } {
  const { coords, ready } = useRecommendLocation(NO_PARAMS, useT(), true);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), FIRST_PLAN_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return { coords, ready: ready || waited };
}
