import assert from 'node:assert/strict';
import { createClient, type Session } from '@supabase/supabase-js';

import {
  BACKOFF_MS,
  backoffDelayMs,
  createAnonymousSessionEnsurer,
  endSessionWith,
  type AnonymousAuthClient,
  type SignOutClient,
} from './anonymousSessionCore';

// 실제 auth-js 로 — 만료된 토큰을 갱신하지 못하는 상태에서도 로그아웃하면 저장된 세션이 없어지고 SIGNED_OUT 이 온다.
async function signOutEndsStoredSession() {
  const exp = Math.floor(Date.now() / 1000) - 10;
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const key = 'sb-demo-auth-token'; // supabase-js 기본 키(sb-<프로젝트>-auth-token)
  storage.setItem(key, JSON.stringify({
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'member', exp })}.x`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'member' },
  }));
  // auth-js 의 갱신 재시도 대기(약 25초)를 건너뛴다.
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as unknown as typeof setTimeout;
  try {
    const client = createClient('https://demo.supabase.co', 'anon', {
      auth: { storage, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: async () => { throw new TypeError('Network request failed'); } },
    });
    const events: string[] = [];
    client.auth.onAuthStateChange((event) => { events.push(event); });
    await endSessionWith(client as unknown as SignOutClient, storage);
    assert.equal(store.get(key), undefined, '저장된 세션이 남지 않는다');
    assert.ok(events.includes('SIGNED_OUT'), '새 게스트 세션을 만들 신호가 온다');
    assert.deepEqual((await client.auth.getSession()).data.session, null);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }

  // 정상 로그아웃은 한 번만 부른다.
  const scopes: unknown[] = [];
  await endSessionWith({
    storageKey: key,
    auth: { signOut: async (o) => { scopes.push(o?.scope); return { error: null }; } },
  }, storage);
  assert.deepEqual(scopes, ['global']);
}

async function main() {
  // 창: 5초·15초·45초·2분·5분, 이후 5분 유지.
  assert.deepEqual([...BACKOFF_MS], [5_000, 15_000, 45_000, 120_000, 300_000]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9].map(backoffDelayMs), [0, 5_000, 15_000, 45_000, 120_000, 300_000, 300_000, 300_000]);

  const origWarn = console.warn;
  console.warn = () => {};
  try {
    let clock = 1_000_000;
    let stored: Session | null = null;
    let signInCalls = 0;
    let succeed = false;
    const fakeSession = { user: { id: 'u1' } } as unknown as Session;
    const auth: AnonymousAuthClient = {
      getSession: async () => ({ data: { session: stored } }),
      signInAnonymously: async () => {
        signInCalls += 1;
        if (!succeed) return { data: { session: null }, error: { message: '429' } };
        stored = fakeSession;
        return { data: { session: fakeSession }, error: null };
      },
    };
    const ensure = createAnonymousSessionEnsurer(() => auth, () => clock);

    // 동시 호출은 하나의 시도를 나눈다.
    const [a, b] = await Promise.all([ensure(), ensure()]);
    assert.equal(a, null);
    assert.equal(b, null);
    assert.equal(signInCalls, 1);
    assert.equal(ensure.retryInMs(), 5_000);

    // 창 안에서는 네트워크 없이 null.
    clock += 4_999;
    assert.equal(await ensure(), null);
    assert.equal(signInCalls, 1);

    // 창이 지나면 다시 묻고, 실패하면 다음 창(15초).
    clock += 1;
    assert.equal(await ensure(), null);
    assert.equal(signInCalls, 2);
    assert.equal(ensure.retryInMs(), 15_000);

    // 사람이 누른 재시도는 창을 건너뛴다(실패 횟수는 남아 다음 창은 45초).
    ensure.resetBackoff();
    assert.equal(ensure.retryInMs(), 0);
    assert.equal(await ensure(), null);
    assert.equal(signInCalls, 3);
    assert.equal(ensure.retryInMs(), 45_000);

    // 성공하면 창이 지워진다.
    clock += 45_000;
    succeed = true;
    assert.equal(await ensure(), fakeSession);
    assert.equal(ensure.retryInMs(), 0);

    // 저장된 세션은 signIn 없이 바로 돌려준다.
    assert.equal(await ensure(), fakeSession);
    assert.equal(signInCalls, 4);

    // 예외도 실패로 센다.
    const throwing = createAnonymousSessionEnsurer(() => { throw new Error('boom'); }, () => clock);
    assert.equal(await throwing(), null);
    assert.equal(throwing.retryInMs(), 5_000);

    // 저장된 세션을 확인하지 못하면(토큰 갱신 실패) 새 게스트를 만들지 않고 기다린다. 되찾으면 그 세션을 준다.
    let lookupError: { message: string } | null = { message: '503' };
    let guestSignIns = 0;
    const waiting = createAnonymousSessionEnsurer(() => ({
      getSession: async () => ({ data: { session: lookupError ? null : fakeSession }, error: lookupError }),
      signInAnonymously: async () => {
        guestSignIns += 1;
        return { data: { session: fakeSession }, error: null };
      },
    }), () => clock);
    assert.equal(await waiting(), null);
    assert.equal(waiting.retryInMs(), 5_000);
    assert.equal(await waiting(), null);
    assert.equal(waiting.retryInMs(), 5_000, '창 안의 재확인은 다음 창을 늘리지 않는다');
    lookupError = null;
    assert.equal(await waiting(), fakeSession);
    assert.equal(guestSignIns, 0);

    await signOutEndsStoredSession();
  } finally {
    console.warn = origWarn;
  }
}

main().then(() => console.log('anonymousSessionCore.test OK')).catch((err) => {
  console.error(err);
  process.exit(1);
});
