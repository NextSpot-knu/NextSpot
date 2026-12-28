// public/sw.js 의 캐시 규칙 — 워커 전역을 흉내 낸 vm 에서 실제 파일을 돌린다.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const ORIGIN = 'https://app.test';

type Req = { url: string; method: string; mode: string; headers: Headers; cache?: string };
const req = (path: string, extra: Partial<Req> = {}): Req => ({
  url: new URL(path, ORIGIN).href, method: 'GET', mode: 'cors', headers: new Headers(), ...extra,
});

const stores = new Map<string, Map<string, Response>>([['nextspot-v2', new Map()]]);
const added: Req[] = [];
let fetched: string[] = [];
let online = true;
const open = async (name: string) => {
  if (!stores.has(name)) stores.set(name, new Map());
  const store = stores.get(name)!;
  return {
    add: async (r: Req) => { added.push(r); },
    match: async (r: Req | string) => store.get(new URL(typeof r === 'string' ? r : r.url, ORIGIN).href)?.clone(),
    put: async (r: Req, res: Response) => { store.set(r.url, res); },
  };
};
type Listener = (event: Record<string, unknown>) => void;
const listeners: Record<string, Listener> = {};
runInNewContext(readFileSync(join(publicDir, 'sw.js'), 'utf8'), {
  URL,
  Request: function (path: string, init: { cache?: string }) { return req(path, init); },
  fetch: async (r: Req) => {
    fetched.push(new URL(r.url).pathname);
    if (!online) throw new TypeError('offline');
    return new Response('network');
  },
  caches: {
    open,
    match: async (r: Req) => (await open('nextspot-v3')).match(r),
    keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name),
  },
  self: {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => { listeners[type] = listener; },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  },
});

const lifecycle = async (type: string) => {
  let work: unknown;
  listeners[type]({ waitUntil: (p: unknown) => { work = p; } });
  await work;
};
/** 워커가 준 응답 본문(가로채지 않으면 undefined). */
const ask = async (request: Req) => {
  fetched = [];
  let answer: Promise<Response> | undefined;
  listeners.fetch({ request, respondWith: (p: Promise<Response>) => { answer = p; } });
  return answer && (await answer).text();
};

void (async () => {
  await lifecycle('install');
  const paths = added.map((r) => new URL(r.url).pathname);
  const fonts = paths.filter((p) => p.startsWith('/fonts/'));
  assert.equal(fonts.length, 6);
  for (const font of fonts) assert.ok(existsSync(join(publicDir, font)), `${font} 파일이 없다`);
  for (const r of added) assert.equal(r.cache, r.url.includes('/fonts/') ? 'default' : 'reload', r.url);

  await lifecycle('activate');
  assert.deepEqual([...stores.keys()], ['nextspot-v3'], '옛 캐시가 남았다');
  const store = stores.get('nextspot-v3')!;
  const seed = (path: string) => store.set(new URL(path, ORIGIN).href, new Response('cached'));

  // 해시가 붙은 파일 — 있으면 네트워크를 부르지 않는다. 없으면 받아서 넣는다.
  seed('/_next/static/chunks/a.js');
  assert.equal(await ask(req('/_next/static/chunks/a.js')), 'cached');
  assert.deepEqual(fetched, []);
  assert.equal(await ask(req('/_next/static/chunks/b.js')), 'network');
  assert.ok(store.has(`${ORIGIN}/_next/static/chunks/b.js`));

  // 이름이 그대로인 파일 — 캐시로 답하고 뒤에서 다시 받는다.
  seed('/icon.svg');
  assert.equal(await ask(req('/icon.svg')), 'cached');
  assert.deepEqual(fetched, ['/icon.svg']);

  // 화면 이동 페이로드 — 네트워크 먼저, 오프라인이면 캐시, 둘 다 없으면 실패(Next 가 문서 이동으로 바꾼다).
  seed('/main.txt?_rsc=1');
  assert.equal(await ask(req('/main.txt?_rsc=1')), 'network');
  seed('/main.txt?_rsc=1');
  online = false;
  assert.equal(await ask(req('/main.txt?_rsc=1')), 'cached');
  await assert.rejects(ask(req('/course.txt?_rsc=1')), /offline/);

  // 문서 — 오프라인이면 캐시, 없으면 오프라인 페이지.
  seed('/offline.html');
  assert.equal(await ask(req('/course', { mode: 'navigate' })), 'cached');

  // API·교차 출처는 가로채지 않는다.
  assert.equal(await ask(req('/api/v1/freshness')), undefined);
  assert.equal(await ask(req('https://dapi.kakao.com/v2/maps/sdk.js')), undefined);

  console.log('serviceWorker tests passed');
})();
