// 홈 주차장 탭의 자료 — 웹 app/main/page.tsx 주차장 탭 effect(1231-1279)의 앱판(G2-25 5번).
// 탭이 켜져 있을 때만 묻는다(공개 GET, 반경 5km, 6초). 위치가 바뀌거나 '다시 시도'를 누르면 다시 묻는다. 실패는 목록·선택을 비우고
// error 를 켠다. 선택은 같은 id 를 이어 가고, 없으면 첫 주차장(가장 가까운 곳)을 고른다 — 웹과 같이 탭을 열면 카드가 바로 뜬다.
// 탭을 켜 둔 동안 PARKING_REFRESH_MS 마다 조용히 다시 받는다(홈이 보일 때만) — '불러오는 중' 은 띄우지 않고, 실패하거나
// 빈 목록이 오면 보던 것을 그대로 둔다.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getParkingLots } from '~/lib/core/apiClient';
import { usePolling } from '~/lib/platform/appState';

import { keepParkingSelection, mapParkingLots, PARKING_RADIUS_M, refreshParkingSelection, type ParkingLot } from './parkingModel';

const PARKING_REFRESH_MS = 5 * 60_000;

export interface ParkingLotsState {
  lots: ParkingLot[];
  loading: boolean;
  error: boolean;
  selected: ParkingLot | null;
  /** 핀을 눌렀을 때(웹 마커 click → setSelectedParkingLot). 카메라 이동은 화면 몫(panToVisible). */
  select: (lot: ParkingLot | null) => void;
  /** '다시 시도'(웹 parkingReloadNonce). */
  reload: () => void;
}

export function useParkingLots(active: boolean, location: { lat: number; lng: number }): ParkingLotsState {
  const [lots, setLots] = useState<ParkingLot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<ParkingLot | null>(null);
  const [nonce, setNonce] = useState(0);
  // 마지막으로 끝난 요청의 키 — 탭을 켠 첫 그림에서(효과가 돌기 전) '못 찾았어요' 가 한 번 번쩍이지 않게 그때도 '불러오는 중' 으로 본다.
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const { lat, lng } = location;
  const key = `${lat},${lng},${nonce}`;
  const liveKeyRef = useRef<string | null>(null);
  const fetchedAtRef = useRef(0);
  liveKeyRef.current = active ? key : null;

  useEffect(() => {
    if (!active) return;
    let alive = true;
    setLoading(true);
    setError(false);
    getParkingLots({ lat, lng }, { radiusM: PARKING_RADIUS_M })
      .then((response) => {
        if (!alive) return;
        const mapped = mapParkingLots(response);
        fetchedAtRef.current = Date.now();
        setLots(mapped);
        setSelected((current) => keepParkingSelection(current, mapped));
      })
      .catch(() => {
        if (!alive) return;
        setLots([]);
        setSelected(null);
        setError(true);
      })
      .finally(() => {
        if (!alive) return;
        setLoading(false);
        setDoneKey(`${lat},${lng},${nonce}`);
      });
    return () => {
      alive = false;
    };
  }, [active, lat, lng, nonce]);

  // 상태가 아니라 ref — 탭을 옮길 때 홈을 다시 그리지 않는다.
  const focusedRef = useRef(false);
  const refresh = async () => {
    if (!active || !focusedRef.current) return;
    const mapped = mapParkingLots(await getParkingLots({ lat, lng }, { radiusM: PARKING_RADIUS_M }));
    // 받는 동안 탭을 끄거나 위치가 바뀌었으면 버린다.
    if (liveKeyRef.current !== key || mapped.length === 0) return;
    fetchedAtRef.current = Date.now();
    setLots(mapped);
    setSelected((current) => refreshParkingSelection(current, lots, mapped));
    setError(false);
  };
  usePolling(refresh, PARKING_REFRESH_MS);
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  // 다른 탭에 있는 동안은 받지 않는다 — 돌아왔을 때 낡았으면 다음 차례를 기다리지 않고 받는다.
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      if (fetchedAtRef.current && Date.now() - fetchedAtRef.current >= PARKING_REFRESH_MS) refreshRef.current().catch(() => {});
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );

  const select = useCallback((lot: ParkingLot | null) => setSelected(lot), []);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const pending = active && (loading || doneKey !== key);
  // 홈의 콜백이 이 객체를 의존으로 쥔다 — 내용이 같으면 같은 객체여야 지도의 memo 가 듣는다.
  return useMemo(() => ({ lots, loading: pending, error, selected, select, reload }), [lots, pending, error, selected, select, reload]);
}
