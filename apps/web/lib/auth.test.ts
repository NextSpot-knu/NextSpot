// 로그아웃이 저장된 세션을 끝내는가 · 사용자 확인 실패를 '세션 없음'과 가르는가. 실제 supabase-js 에 가짜 fetch·저장소만 끼운다.
import assert from 'node:assert/strict';

import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js';

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
// auth-js 는 window·document 가 있어야 localStorage 를 쓴다.
(globalThis as Record<string, unknown>).window = { location: { href: 'https://example.com/' }, addEventListener() {}, removeEventListener() {} };
(globalThis as Record<string, unknown>).document = { visibilityState: 'hidden' };
// 끊긴 네트워크마다 auth-js 가 남기는 오류 로그는 이 검사의 결과가 아니다.
const logError = console.error;
console.error = () => {};
globalThis.fetch = async () => { throw new TypeError('Network request failed'); };

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
function storedSession(secondsLeft: number): string {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft;
  return JSON.stringify({
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'member', exp })}.x`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'member' },
  });
}

async function main() {
  const { createPublicClient } = await import('./supabase');
  const { endSession, mergeCapturedGuestData, signInOAuth, signUpWithEmail } = await import('./auth');
  const auth = createPublicClient().auth;
  const key = (createPublicClient() as unknown as { storageKey: string }).storageKey;
  const events: string[] = [];
  auth.onAuthStateChange((event) => { events.push(event); });
  await auth.getSession();

  // 네트워크가 끊긴 채 로그아웃 — 토큰이 유효하든 만료됐든 저장된 세션이 남지 않고 SIGNED_OUT 이 온다.
  // auth-js 의 갱신 재시도 대기(약 25초)는 건너뛴다.
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as unknown as typeof setTimeout;
  try {
    for (const secondsLeft of [3000, -10]) {
      events.length = 0;
      store.set(key, storedSession(secondsLeft));
      await endSession();
      assert.equal(store.get(key), undefined, `남은 시간 ${secondsLeft}초`);
      assert.deepEqual(events, ['SIGNED_OUT']);
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }

  // 가입 — 사용자 확인이 실패하면 새로 가입하지 않고 실패로 돌려준다. 세션이 정말 없으면 새로 가입한다.
  let signUps = 0;
  const fake = auth as unknown as Record<string, unknown>;
  fake.signUp = async () => { signUps += 1; return { data: { session: null }, error: null }; };
  fake.getUser = async () => ({ data: { user: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
  const failed = await signUpWithEmail('a@example.com', 'secret1');
  assert.ok(failed.error && failed.reason);
  assert.equal(signUps, 0);
  fake.getUser = async () => ({ data: { user: null }, error: new AuthSessionMissingError() });
  assert.deepEqual(await signUpWithEmail('a@example.com', 'secret1'), { error: null, reason: null, needsConfirmation: true });
  assert.equal(signUps, 1);

  // 게스트 병합 — 회원이 갈아탈 때는 앞서 못 합친 것을 버리고, 합치는 사이 새로 잡힌 게스트의 것은 지우지 않는다.
  const MERGE_KEY = 'nextspot_guest_merge';
  const guest = (uid: string) => JSON.stringify({ token: `t-${uid}`, uid });
  (globalThis as Record<string, unknown>).sessionStorage = globalThis.localStorage;
  fake.signInWithOAuth = async () => ({ error: null });
  fake.getSession = async () => ({ data: { session: { access_token: 'm', user: { id: 'member' } } }, error: null });
  store.set(MERGE_KEY, guest('g1'));
  await signInOAuth('kakao');
  assert.equal(store.get(MERGE_KEY), undefined);
  store.set(MERGE_KEY, guest('g1'));
  globalThis.fetch = async () => { store.set(MERGE_KEY, guest('g2')); return new Response('{}', { status: 200 }); };
  assert.equal(await mergeCapturedGuestData(), true);
  assert.equal(store.get(MERGE_KEY), guest('g2'));

  console.log('auth tests passed');
  process.exit(0); // auth-js 의 자동 갱신 타이머를 기다리지 않는다
}

main().catch((err) => {
  logError(err);
  process.exit(1);
});
