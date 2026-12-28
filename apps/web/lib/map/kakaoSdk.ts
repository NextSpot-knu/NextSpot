import { useEffect, useState } from 'react';

// Kakao SDK 는 app/layout.tsx 가 하이드레이션 뒤에 붙인다 — 지도·장소 검색을 쓰는 화면은 여기서 기다린다.
const POLL_MS = 200;

/** SDK 스크립트가 뜨면 onReady 를, timeoutMs 안에 안 뜨면 onTimeout 을 한 번 부른다. 돌려준 함수로 기다림을 멈춘다. */
export function waitForKakaoSdk(onReady: () => void, timeoutMs = Infinity, onTimeout?: () => void): () => void {
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (window.kakao?.maps) {
      clearInterval(timer);
      onReady();
    } else if (Date.now() - startedAt > timeoutMs) {
      clearInterval(timer);
      onTimeout?.();
    }
  }, POLL_MS);
  return () => clearInterval(timer);
}

/** 지도 본체와 장소 검색(services)까지 쓸 수 있으면 true. SDK 가 끝내 안 뜨면 false 로 남는다. */
export function useKakaoMapsLoaded(): boolean {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    const load = () => window.kakao?.maps.load(() => { if (active) setLoaded(true); });
    if (window.kakao?.maps) load();
    else stop = waitForKakaoSdk(load);
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  return loaded;
}
