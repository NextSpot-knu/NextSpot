"use client";

import { useEffect } from "react";

/**
 * 첫 화면이 안 쓸 수 있는 굵은 글꼴 둘을 화면이 다 뜬 뒤에 미리 받는다. 그러지 않으면 탭을 옮겨 처음 쓰일 때
 * 글자 모양이 바뀌어 보이고, 먼저 받으면(preload) 화면 코드와 회선을 나눠 써 첫 카드가 늦는다.
 */
async function warmHeavyFonts() {
  if (document.readyState !== "complete") {
    await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
  }
  // load 뒤에도 장소 목록·첫 추천이 회선을 쓴다 — 화면을 받는 데 걸린 만큼(느린 회선일수록 길게, 최대 3초) 더 비켜 준다.
  await new Promise((resolve) => setTimeout(resolve, Math.min(performance.now(), 3000)));
  // Safari 에는 requestIdleCallback 이 없다.
  await new Promise<void>((resolve) => (window.requestIdleCallback ?? setTimeout)(() => resolve()));
  await Promise.all(["800", "900"].map((weight) => document.fonts.load(`${weight} 1em Freesentation`)));
}

/**
 * 굵은 글꼴 데우기 → 서비스 워커(/sw.js) 등록(설치형 PWA의 오프라인 복원력).
 *
 * - 브라우저 환경 + serviceWorker 지원 시에만 동작(SSR/정적 export 안전 가드).
 * - 개발(localhost, NODE_ENV !== 'production')에서는 등록을 건너뛴다 —
 *   dev 서버 HMR/캐시와의 충돌을 피하고 프로덕션 유사 환경에서만 캐싱한다.
 * - 어떤 실패도 페이지를 막지 않도록 조용히 삼킨다.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    const warmed = warmHeavyFonts().catch(() => {});
    if (!("serviceWorker" in navigator)) return;

    // 프로덕션 유사 환경에서만 등록(dev 서버에서는 스킵).
    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (process.env.NODE_ENV !== "production" || isLocalhost) {
      // 등록을 건너뛰는 것만으로는 부족하다 — 이전에 프로덕션 빌드 테스트 등으로 '이미 설치된' SW가
      // 남아 dev 를 장악하면 stale 번들(예: 수정 전 랜딩 페이지)을 계속 내준다. dev 에서는 능동적으로
      // 기존 SW 등록 해제 + 캐시 삭제로 정리한다(다음 로드부터 항상 최신 dev 코드).
      void (async () => {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
          if ("caches" in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
        } catch {
          /* 정리 실패는 무시 — dev 편의 기능일 뿐 */
        }
      })();
      return;
    }

    // 글꼴을 데운 뒤에 등록 — 설치가 글꼴 6개를 첫 화면과 다투며 받지 않고 방금 받은 것을 캐시에서 가져간다(sw.js CORE_ASSETS).
    void warmed.then(() => navigator.serviceWorker.register("/sw.js")).catch(() => {
      /* 등록 실패는 무시 — 오프라인 미지원일 뿐 앱 동작에는 영향 없음. */
    });
  }, []);

  return null;
}
