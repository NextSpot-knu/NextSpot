import assert from 'node:assert/strict';
import { createPublicClient } from './supabase';

// 일시 오류(끊김·401·408·429·5xx)는 그 묶음만 버리고 계속 보낸다. 그 밖의 오류는 그 탭에서 멈춘다.
const store = { getItem: () => 'id', setItem: () => {} };
const define = (key: string, value: unknown) => Object.defineProperty(globalThis, key, { value, configurable: true });
define('window', { location: { hostname: 'nextspot-nu.vercel.app', pathname: '/main' }, localStorage: store, sessionStorage: store, addEventListener: () => {} });
define('navigator', { webdriver: false, doNotTrack: null });
define('document', { documentElement: { lang: 'ko' } });

let sends = 0;
let answer: () => { error: unknown; status: number } = () => ({ error: null, status: 201 });
(createPublicClient() as unknown as { from: unknown }).from = () => ({ insert: async () => { sends += 1; return answer(); } });

async function run() {
  const { trackEvent } = await import('./usageEvents');
  // 20건이 차면 타이머 없이 바로 보낸다.
  const batch = async () => {
    for (let i = 0; i < 20; i += 1) trackEvent('page_view');
    await new Promise((resolve) => setImmediate(resolve));
  };
  let expected = 0;
  for (const status of [0, 401, 408, 429, 503]) {
    answer = () => ({ error: { message: 'x' }, status });
    await batch();
    assert.equal(sends, ++expected, `status ${status} 뒤에 더 보내지 않는다`);
  }
  answer = () => { throw new TypeError('Failed to fetch'); };
  await batch();
  assert.equal(sends, ++expected);
  answer = () => ({ error: null, status: 201 });
  await batch();
  assert.equal(sends, ++expected, '예외 뒤에 더 보내지 않는다');
  answer = () => ({ error: { message: 'no table' }, status: 404 });
  await batch();
  await batch();
  assert.equal(sends, ++expected, '영구 오류 뒤에도 계속 보낸다');
  console.log('usageEvents tests passed');
  process.exit(0); // window 를 흉내 내면 supabase 클라이언트의 타이머가 남는다
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
