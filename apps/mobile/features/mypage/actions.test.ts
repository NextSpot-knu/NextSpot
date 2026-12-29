// 사용자 확인 실패(getUser error)를 '세션 없음'과 가르는가 — 이름 저장 · 이메일 가입. 실제 모듈에 가짜 Supabase 클라이언트를 끼운다.
import assert from 'node:assert/strict';
import Module from 'node:module';

import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js';

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};

let userError: Error | null = null;
let signUps = 0;
const client = {
  auth: {
    getUser: async () => ({ data: { user: null }, error: userError }),
    signUp: async () => { signUps += 1; return { data: { session: null }, error: null }; },
  },
};

type Loader = { _load: (request: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const load = loader._load;
loader._load = function (request, ...rest) {
  if (request.endsWith('lib/core/supabase') || request === './supabase') return { createPublicClient: () => client };
  // 화면·네이티브에 묶인 이웃은 이 검사에 쓰지 않는다.
  if (/lib\/core\/(apiClient|guestMerge)$|oauthSession$|shareUrls$|^react-native$/.test(request)) return {};
  return load.call(this, request, ...rest);
};

async function main() {
  const { saveNickname } = await import('./actions');
  const { signUpWithEmail } = await import('../auth/authService');

  // 확인 실패 — 저장도 가입도 하지 않고 실패로 알린다.
  userError = new AuthRetryableFetchError('Network request failed', 0);
  await assert.rejects(saveNickname('별'));
  assert.equal(store.get('nextspot_display_name'), undefined);
  const failed = await signUpWithEmail('a@example.com', 'secret1');
  assert.ok(failed.error && failed.reason, '실패로 돌려준다');
  assert.equal(signUps, 0);

  // 세션이 정말 없음 — 이름은 기기에, 가입은 새로.
  userError = new AuthSessionMissingError();
  await saveNickname('별');
  assert.equal(store.get('nextspot_display_name'), '별');
  assert.deepEqual(await signUpWithEmail('a@example.com', 'secret1'), { error: null, reason: null, needsConfirmation: true });
  assert.equal(signUps, 1);

  console.log('actions.test OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
