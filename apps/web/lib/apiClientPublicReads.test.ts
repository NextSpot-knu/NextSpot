// 로그인을 보지 않는 공개 조회 — 세션을 기다리지 않고 CORS 사전 요청을 부르는 머리글 없이 나간다. 목록에 없는 요청은 예전 그대로다.
import assert from 'node:assert/strict';
import { apiClient, httpStatus } from './api-client';
import { PUBLIC_REGION_ID, setActiveRegion } from './regionRuntime';
import { createPublicClient } from './supabase';

const PUBLIC_READS = [
  '/api/v1/infrastructures', '/api/v1/congestion/estimates', '/api/v1/freshness', '/api/v1/system/public-settings',
  '/api/v1/weather', '/api/v1/restrooms', '/api/v1/events', '/api/v1/area-demand/forecast', '/api/v1/area-demand/parking-lots',
];
const LOGIN_HEADERS = ['authorization', 'content-type', 'x-supabase-authorization'];

void (async () => {
  const auth = createPublicClient().auth;
  const realFetch = globalThis.fetch;
  let sessionReads = 0;
  auth.getSession = (async () => {
    sessionReads += 1;
    return { data: { session: { access_token: 'tok' } }, error: null };
  }) as unknown as typeof auth.getSession;

  const seen: { url: string; headers: string[] }[] = [];
  let reply: () => Promise<Response> = async () => Response.json({ snake_key: 1 });
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    seen.push({ url: String(url), headers: [...new Headers(init?.headers).keys()].sort() });
    return reply();
  }) as typeof fetch;

  try {
    // 공개 조회: 세션을 읽지 않고 머리글이 하나도 없다. 질의·응답 변환은 그대로다.
    for (const path of PUBLIC_READS) {
      assert.deepEqual(await apiClient.get(path, { params: { radiusM: '500' } }), { snakeKey: 1 });
      const { url, headers } = seen.at(-1)!;
      assert.deepEqual(headers, [], `${path} 에 머리글이 붙어 사전 요청이 생긴다`);
      assert.ok(url.endsWith(`${path}?radius_m=500`), url);
    }
    // 질의를 주소에 붙여 부르는 조회(골든타임 배지)도 같다.
    await apiClient.get('/predict/golden-hour?facilityId=f1');
    assert.deepEqual(seen.at(-1)!.headers, []);
    assert.ok(seen.at(-1)!.url.endsWith('/predict/golden-hour?facilityId=f1'));
    assert.equal(sessionReads, 0, '공개 조회가 세션을 기다린다');

    // 목록에 없는 조회와, 경로가 같아도 GET 이 아닌 요청은 토큰을 싣는다.
    await apiClient.get('/api/v1/account/me');
    assert.deepEqual(seen.at(-1)!.headers, LOGIN_HEADERS);
    await apiClient.get('/api/v1/infrastructures/live-detail/1');
    assert.deepEqual(seen.at(-1)!.headers, LOGIN_HEADERS, '하위 경로까지 공개로 봤다');
    await apiClient.post('/api/v1/events', {});
    assert.deepEqual(seen.at(-1)!.headers, LOGIN_HEADERS);

    // 내부 지역을 보는 동안에는 예전 길(세션 + 지역 머리글).
    setActiveRegion('testbed');
    await apiClient.get('/api/v1/freshness');
    assert.deepEqual(seen.at(-1)!.headers, [...LOGIN_HEADERS, 'x-nextspot-region'].sort());
    setActiveRegion(PUBLIC_REGION_ID);

    // 재시도 규칙은 공개 조회도 같다 — 네트워크 실패만 한 번 더, 응답이 오면 다시 보내지 않는다.
    let sent = seen.length;
    reply = async () => { if (seen.length === sent + 1) throw new TypeError('failed'); return Response.json([]); };
    assert.deepEqual(await apiClient.get('/api/v1/weather'), []);
    assert.equal(seen.length - sent, 2);
    sent = seen.length;
    reply = async () => new Response('{}', { status: 503 });
    await assert.rejects(apiClient.get('/api/v1/weather'), (err) => httpStatus(err) === 503);
    assert.equal(seen.length - sent, 1);
  } finally {
    globalThis.fetch = realFetch;
    setActiveRegion(PUBLIC_REGION_ID);
  }
  console.log('api-client public reads tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
