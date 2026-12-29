// '지금' 곡선의 10분 칸 캐시 — 전송 실패는 담지 않고(다음에 다시 묻는다), 받은 빈 곡선(전망 없음)은 담는다.
import assert from 'node:assert/strict';
import Module from 'node:module';

let get: () => Promise<unknown> = async () => { throw new Error('offline'); };
type Loader = { _load: (request: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const load = loader._load;
loader._load = function (request, ...rest) {
  return request.endsWith('lib/core/apiClient') ? { apiClient: { get: () => get() } } : load.call(this, request, ...rest);
};

async function main() {
  const { sessionAreaDemandCurve } = await import('./api');
  const now = Date.parse('2026-12-29T04:05:00Z'); // KST 13:05
  let calls = 0;
  get = async () => { calls += 1; throw new Error('offline'); };

  await assert.rejects(sessionAreaDemandCurve(now), /offline/);
  const failedCalls = calls;
  get = async () => { calls += 1; return { available: false }; };
  assert.deepEqual(await sessionAreaDemandCurve(now), {});
  assert.ok(calls > failedCalls, '실패가 캐시됐다');
  const asked = calls;
  await sessionAreaDemandCurve(now);
  assert.equal(calls, asked, '빈 곡선을 같은 칸에서 다시 물었다');
}

main().then(() => console.log('waiting api.test OK'));
