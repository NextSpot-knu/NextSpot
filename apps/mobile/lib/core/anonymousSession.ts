// 앱 전체가 나눠 쓰는 익명 세션 보장 함수(웹 apps/web/lib/anonymousSession.ts 의 ensureAnonymousSession 과 같은 이름).
// 로직은 anonymousSessionCore.ts — 이 파일은 앱의 Supabase 클라이언트에 묶기만 한다.
import {
  createAnonymousSessionEnsurer,
  endSessionWith,
  type AnonymousAuthClient,
  type SignOutClient,
} from './anonymousSessionCore';
import { createPublicClient } from './supabase';

export { BACKOFF_MS, backoffDelayMs, type AnonymousSessionEnsurer } from './anonymousSessionCore';

export const ensureAnonymousSession = createAnonymousSessionEnsurer(
  () => createPublicClient().auth as unknown as AnonymousAuthClient,
);

/** 로그아웃 — 오류가 나도 이 기기의 세션은 반드시 끝난다. storageKey 는 타입만 protected 라 클라이언트가 쓰는 값을 그대로 읽는다. */
export function endSession(scope?: 'global' | 'local'): Promise<void> {
  return endSessionWith(createPublicClient() as unknown as SignOutClient, globalThis.localStorage, scope);
}
