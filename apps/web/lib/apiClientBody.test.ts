// 헤더만 오고 본문이 멈춘 응답 — 제한 시간·취소가 본문을 다 읽을 때까지 듣고, 응답을 받은 요청은 다시 보내지 않는다.
import assert from 'node:assert/strict';
import { apiClient, isRequestTimeout, isServiceUnavailable } from './api-client';

let calls = 0;
/** 브라우저처럼 신호가 끊기면 본문 읽기가 AbortError 로 끝나는 멈춘 응답. */
function stalledFetch(status: number): typeof fetch {
  return (async (_url: unknown, init?: RequestInit) => {
    calls += 1;
    return new Response(new ReadableStream({
      start(c) { init?.signal?.addEventListener('abort', () => c.error(init.signal?.reason)); },
    }), { status });
  }) as typeof fetch;
}

void (async () => {
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = stalledFetch(200);
    await assert.rejects(apiClient.post('/x', {}, { timeoutMs: 20 }), isRequestTimeout);
    assert.equal(calls, 1, '본문이 멈춘 POST 를 다시 보냈다');

    for (const status of [200, 503]) {
      globalThis.fetch = stalledFetch(status);
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 20);
      await assert.rejects(
        apiClient.get('/x', { signal: controller.signal, timeoutMs: 5000 }),
        (err) => err instanceof DOMException && err.name === 'AbortError',
      );
    }

    globalThis.fetch = stalledFetch(503);
    await assert.rejects(apiClient.get('/x', { timeoutMs: 20 }), isServiceUnavailable, '멈춘 오류 본문은 상태 코드로 알린다');

    // 본문을 받다 끊김 — 서버가 이미 처리했으니 다시 보내지 않고 오류를 그대로 던진다.
    calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(new ReadableStream({ start(c) { c.error(new TypeError('terminated')); } }), { status: 200 });
    }) as typeof fetch;
    await assert.rejects(apiClient.post('/x', {}), TypeError);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('api-client body tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
