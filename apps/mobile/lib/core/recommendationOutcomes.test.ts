// 추천 결과 큐 — 전송하는 사이 쌓이거나 고쳐진 기록을 이어서 보내고, 일시 실패면 멈춘다. 실제 모듈에 가짜 apiClient 를 끼운다.
import assert from 'node:assert/strict';
import Module from 'node:module';

const KEY = 'nextspot_recommendation_outcome_queue';
const store = new Map<string, string>();
let writes = 0;
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { writes += 1; store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};

type Body = { stage: string; rating?: string };
const sent: Body[] = [];
let respond: (body: Body) => Promise<unknown> = async () => ({});
const api = {
  apiClient: { patch: async (_path: string, body: Body) => { sent.push(body); return respond(body); } },
  httpStatus: (err: unknown) => (err as { status?: number }).status,
};

type Loader = { _load: (request: string, ...rest: unknown[]) => unknown };
const loader = Module as unknown as Loader;
const load = loader._load;
loader._load = function (request, ...rest) {
  return request === './apiClient' ? api : load.call(this, request, ...rest);
};

const REC = '11111111-1111-4111-8111-111111111111';
const queued = () => JSON.parse(store.get(KEY) ?? '[]') as Body[];
const stages = (list: Body[]) => list.map((i) => i.stage);

async function main() {
  const { flushRecommendationOutcomes: flush, queueRecommendationOutcome: queue } = await import('./recommendationOutcomes');

  // 할 일이 없으면 요청도 쓰기도 없다.
  await flush();
  assert.deepEqual([sent.length, writes], [0, 0]);

  // 도착 전송 중에 남긴 평가도 같은 전송이 이어서 보낸다.
  respond = async () => { await new Promise((r) => setTimeout(r, 5)); return {}; };
  queue(REC, 'arrival_confirmed');
  queue(REC, 'rated', { rating: 'up' });
  await flush();
  assert.deepEqual(stages(sent), ['arrival_confirmed', 'rated']);
  assert.deepEqual(queued(), []);

  // 전송 중에 같은 단계를 고치면 고친 내용도 나간다.
  sent.length = 0;
  queue(REC, 'rated', { rating: 'up' });
  queue(REC, 'rated', { rating: 'down' });
  await flush();
  assert.deepEqual(sent.map((i) => i.rating), ['up', 'down']);
  assert.deepEqual(queued(), []);

  // 일시 실패면 다시 돌지 않고 멈춘다. 고친 내용은 한 항목으로 남아 다음 전송에 나간다.
  sent.length = 0;
  respond = async () => { await new Promise((r) => setTimeout(r, 5)); throw new Error('net'); };
  queue(REC, 'rated', { rating: 'up' });
  queue(REC, 'rated', { rating: 'down' });
  await flush();
  assert.equal(sent.length, 1);
  assert.deepEqual(queued().map((i) => i.rating), ['down']);
  respond = async () => ({});
  await flush();
  assert.equal(sent.at(-1)?.rating, 'down');
  assert.deepEqual(queued(), []);

  // 전송 중에 큐가 비워지면(계정 전환) 실패한 항목을 되살리지 않는다.
  respond = async () => { store.delete(KEY); throw new Error('net'); };
  queue(REC, 'navigation_started');
  await flush();
  assert.deepEqual(queued(), []);

  console.log('recommendationOutcomes.test OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
