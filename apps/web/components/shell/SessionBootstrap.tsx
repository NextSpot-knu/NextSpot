"use client";

import { useEffect } from "react";
import { reconcileUserData } from "@/lib/userData";
import { syncSaved } from "@/lib/savedFacilities";
import { flushRecommendationOutcomes } from "@/lib/recommendationOutcomes";
import { ensureAnonymousSession } from "@/lib/anonymousSession";
import { discardCapturedGuestData, mergeCapturedGuestData } from "@/lib/auth";
import { createPublicClient } from "@/lib/supabase";

/**
 * SessionBootstrap — 관광객 무마찰(frictionless) 익명 세션 부트스트랩.
 *
 * 관광객 로그인 UI 없이 모든 방문자에게 '진짜' per-device 세션을 만들어 준다. 마운트 시 현재 세션을
 * 확인하고, 없으면 Supabase 익명 로그인(signInAnonymously)을 1회 시도한다. 성공하면 개인화 필수
 * 엔드포인트(/recommendations, /courses/recommend, /coupons/*, /users/me/vector)가 실제 JWT 로 동작하고,
 * 저장/쿠폰이 이어진다. 혼잡·영업 제보(/reports/*)는 예외다 — 익명 세션은 403, 계정 로그인부터 받는다
 * (apps/api/app/routers/reports.py '게스트 차단'). 세션은 lib/supabase.ts 의 persistSession 으로
 * localStorage 에 지속돼 새로고침·재방문에도 같은 사용자로 유지된다.
 *
 * 그레이스풀 폴백: typeof window 가드 + try/catch 로 완전히 감싼다. 프로젝트에서 익명 로그인이
 * 비활성이면 공개 화면은 유지하되 인증 필수 요청은 명시적으로 실패하고 로컬 규칙 추천으로 전환한다.
 * 존재하지 않는 고정 mock 사용자 ID를 서버에 보내지는 않는다.
 *
 * ⚠️ 이 기능을 실제로 활성화하려면 Supabase 프로젝트 설정 두 가지가 필요하다:
 *   1) Authentication → Sign In / Providers → "Allow anonymous sign-ins" 를 켠다.
 *   2) 마이그레이션 supabase/migrations/20260710160000_handle_new_user.sql 를 적용한다.
 *      (auth.users INSERT → public.users 행 자동 생성. 없으면 recommendations.fetch_user 가 404 → 추천 차단.)
 *   둘 중 하나라도 빠지면 익명 로그인이 실패하거나 추천이 404 가 되고, 위 폴백으로 예전 동작이 된다.
 */
export default function SessionBootstrap() {
  useEffect(() => {
    // 정적 export(SSR) 프리렌더 시점에는 실행되지 않게 브라우저 가드.
    if (typeof window === "undefined") return;

    let cancelled = false;

    const syncForSession = async (session: Awaited<ReturnType<typeof ensureAnonymousSession>>) => {
      if (cancelled) return;
      reconcileUserData(session?.user?.id ?? null);
      if (session?.user?.id) {
        await mergeCapturedGuestData();
        if (cancelled) return;
        void syncSaved();
        void flushRecommendationOutcomes();
      }
    };

    // 자가 회복(2026-10-06 감사 I22): 익명 로그인이 거절되면(IP 한도 429 등) 예전에는 마운트 때 한 번으로
    // 끝이었다 — 한도가 풀려도 /waiting·/course·/explore/recommend 는 새로고침 전까지 실패 화면에 머물렀다.
    // 거절 뒤에는 다음 창(lib/anonymousSession BACKOFF_MS)에 맞춰 한 번 더 묻는다. 성공하면 supabase-js 가
    // SIGNED_IN 을 내고, 각 화면의 기존 auth 리스너가 실제 id 로 다시 불러온다. 숨긴 탭에서는 묻지 않는다.
    let healTimer: ReturnType<typeof setTimeout> | null = null;
    let waitingForVisible = false;
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !waitingForVisible) return;
      waitingForVisible = false;
      document.removeEventListener("visibilitychange", onVisible);
      void heal();
    };
    const armHeal = () => {
      if (cancelled || healTimer !== null || waitingForVisible) return;
      healTimer = setTimeout(() => {
        healTimer = null;
        if (document.visibilityState === "hidden") {
          waitingForVisible = true;
          document.addEventListener("visibilitychange", onVisible);
          return;
        }
        void heal();
      }, Math.max(1000, ensureAnonymousSession.retryInMs()));
    };
    const heal = async () => {
      if (cancelled) return;
      const session = await ensureAnonymousSession();
      if (cancelled) return;
      if (!session) armHeal();
      // 저장된 세션을 되찾은 경우에는 SIGNED_IN 이 오지 않는다 — 여기서 맞춘다.
      else await syncForSession(session);
    };
    const ensureThenSync = async () => {
      const session = await ensureAnonymousSession();
      await syncForSession(session);
      if (!session) armHeal();
    };

    (async () => {
      try {
        await ensureThenSync();
      } catch (err) {
        // 네트워크 오류/설정 부재 등 예외 — 앱을 막지 않고 조용히 폴백.
        console.warn(
          "[SessionBootstrap] 세션 부트스트랩 예외 — 목업 방문자 동작으로 폴백합니다(무회귀).",
          err,
        );
      }
    })();

    // 같은 SPA 실행 중 이메일 계정 전환·로그아웃이 일어나도 최신 uid로 즉시 재동기화한다.
    const { data: authSubscription } = createPublicClient().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        discardCapturedGuestData();
        setTimeout(() => {
          // 앞 세션의 확인 실패로 걸린 대기 시간이 새 게스트 세션을 늦추지 않게 한다. 그 실패는 이 이벤트 뒤에 적히므로 여기서 푼다.
          ensureAnonymousSession.resetBackoff();
          void ensureThenSync();
        }, 0);
      } else if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        setTimeout(() => { void syncForSession(session); }, 0);
      }
    });

    return () => {
      cancelled = true;
      if (healTimer !== null) clearTimeout(healTimer);
      document.removeEventListener("visibilitychange", onVisible);
      authSubscription.subscription.unsubscribe();
    };
  }, []);

  return null;
}
