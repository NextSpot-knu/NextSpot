import { expect, test, type Page, type Route } from '@playwright/test';
import { stubExternalServices } from './support/stubs';

// 관제 콘솔의 두 약속 — 실계정·실서버는 쓰지 않는다(전부 스텁).
//   · '잠시 후 자동으로 표시됩니다' 라고 적은 화면은 실패한 조각만 60초마다 다시 부르고, 받으면 멈춘다.
//   · 늦게 온 응답(문의 저장 · 앞 장소의 추이)이 지금 보고 있는 것을 바꾸지 않는다.

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const KST_DAYS = (n: number) =>
  Array.from({ length: n }, (_, i) => new Date(Date.now() + 9 * 3_600_000 - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
const trend = (days: number) => ({
  days,
  daily: KST_DAYS(days).map((date) => ({
    date, avg_congestion: 0.4, samples: 10, rec_total: 40, rec_accepted: 3, decisions: 4, accepted: 3, rejected: 1,
  })),
  truncated: false,
});

/** 관리자 세션 + API 호출 횟수. `answer` 가 false 를 돌려주면 빈 객체로 닫는다. */
async function stubAdmin(page: Page, answer: (path: string, route: Route) => unknown) {
  const calls: Record<string, number> = {};
  await stubExternalServices(page);
  await page.route('**/rest/v1/**', (route) => json(route, 200, []));
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/account/me') {
      return json(route, 200, {
        id: '00000000-0000-4000-8000-0000000000ad', role: 'admin', is_anonymous: false,
        nickname: '관제 담당자', owned_facilities: [], pending_verification: false,
      });
    }
    calls[path] = (calls[path] ?? 0) + 1;
    if ((await answer(path, route)) === false) await json(route, 200, {});
  });
  return calls;
}

test.use({ viewport: { width: 1440, height: 900 } });

// 개발 서버(StrictMode)는 첫 조회를 두 번 부른다 — 횟수는 첫 조회가 끝난 뒤의 늘어난 수로 잰다.
test('성과 리포트 — 실패한 추이만 60초 뒤 다시 부르고, 받으면 멈춘다', async ({ page }) => {
  await page.clock.install();
  let down = true;
  const calls = await stubAdmin(page, (path, route) => {
    if (path === '/admin/metrics/trend') return down ? json(route, 500, {}) : json(route, 200, trend(30));
    return false;
  });
  await page.goto('/admin/report');
  await expect(page.getByText('잠시 후 자동으로 다시 불러옵니다.').first()).toBeVisible();
  down = false;
  const before = { ...calls };
  await page.clock.runFor(61_000);
  await expect(page.getByText('잠시 후 자동으로 다시 불러옵니다.')).toHaveCount(0);
  await page.clock.runFor(181_000);
  expect(calls).toEqual({ ...before, '/admin/metrics/trend': before['/admin/metrics/trend'] + 1 });
});

test('대시보드 — 서버 오류(500)만 다시 부르고, 권한 없음(403)과 받은 조각은 다시 부르지 않는다', async ({ page }) => {
  await page.clock.install();
  let down = true;
  const calls = await stubAdmin(page, (path, route) => {
    if (path === '/admin/metrics') return json(route, 403, {});
    if (path === '/admin/metrics/trend') return down ? json(route, 500, {}) : json(route, 200, trend(30));
    return false;
  });
  await page.goto('/admin/dashboard');
  await expect.poll(() => calls['/admin/metrics/trend'] ?? 0).toBeGreaterThan(0);
  // 첫 조회의 콜드 스타트 재시도(+1초 · +3.5초)를 끝까지 보낸다.
  for (let i = 0; i < 10; i++) {
    await page.clock.runFor(1_000);
    await page.waitForTimeout(100);
  }
  down = false;
  const before = { ...calls };
  await page.clock.runFor(61_000);
  await expect.poll(() => calls['/admin/metrics/trend']).toBe(before['/admin/metrics/trend'] + 1);
  await page.waitForTimeout(300);
  await page.clock.runFor(121_000);
  await page.waitForTimeout(300);
  for (const path of ['/admin/metrics', '/admin/dashboard/today', '/admin/dashboard/briefing']) {
    expect(calls[path], path).toBe(before[path]);
  }
  expect(calls['/admin/metrics/trend']).toBe(before['/admin/metrics/trend'] + 1);
});

test('통계 리포트 — 실패한 추천 이력만 다시 부르고 주별 차트가 나타난다', async ({ page }) => {
  await page.clock.install();
  let down = true;
  const calls = await stubAdmin(page, (path, route) => {
    if (path === '/admin/metrics/trend') return down ? json(route, 500, {}) : json(route, 200, trend(28));
    return false;
  });
  await page.goto('/admin/reports');
  await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
  down = false;
  const before = { ...calls };
  await page.clock.runFor(61_000);
  await expect(page.getByText('4주차')).toBeVisible();
  await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
  await page.clock.runFor(121_000);
  expect(calls).toEqual({ ...before, '/admin/metrics/trend': before['/admin/metrics/trend'] + 1 });
});

test('문의 — 초안은 그 문의에만 남고, 늦게 끝난 저장이 보던 문의를 바꾸지 않는다', async ({ page }) => {
  let finishSave = () => {};
  const saving = new Promise<void>((resolve) => { finishSave = resolve; });
  const inquiry = (id: string, title: string) => ({
    id, user_name: '여행자', user_id: `u-${id}`, type: '기타 문의', title, content: `${title} 본문`,
    status: 'new', created_at: new Date().toISOString(), reply_body: null, replied_at: null,
  });
  await stubAdmin(page, async (path, route) => {
    if (path === '/admin/inquiries') return json(route, 200, [inquiry('a', '문의 가'), inquiry('b', '문의 나')]);
    if (path === '/admin/inquiries/a') {
      await saving;
      return json(route, 200, { reply_saved: true, reply_body: '가 답변', replied_at: new Date().toISOString() });
    }
    return false;
  });
  await page.goto('/admin/support');
  const reply = page.getByPlaceholder('문의자에게 보낼 답변을 작성하세요');
  const row = (title: string) => page.getByRole('heading', { level: 4, name: title });
  await reply.fill('가 답변');
  await row('문의 가').click(); // 같은 문의를 다시 눌러도 초안이 남는다
  await expect(reply).toHaveValue('가 답변');
  await page.getByRole('button', { name: '답변 저장 후 완료' }).click();
  await expect(reply).toHaveAttribute('readonly'); // 저장 중에 덧붙인 글을 잃지 않게
  await row('문의 나').click();
  await expect(reply).toHaveValue('');
  await reply.fill('나 초안');
  finishSave();
  await expect(page.getByText('답변을 저장했습니다.')).toBeVisible();
  await expect(reply).toHaveValue('나 초안');
  await expect(page.getByText('문의 나 본문')).toBeVisible();
});

test('장소 상세 — 앞 장소의 늦은 추이 응답이 지금 장소의 차트를 덮지 않는다', async ({ page }) => {
  let releaseFirst = () => {};
  const firstHeld = new Promise<void>((resolve) => { releaseFirst = resolve; });
  await stubAdmin(page, () => false);
  await page.route('**/rest/v1/facilities**', (route) => json(route, 200, [
    { id: '1', name: '가 식당', type: 'restaurant', capacity: 40 },
    { id: '2', name: '나 식당', type: 'restaurant', capacity: 40 },
  ]));
  await page.route('**/rest/v1/congestion_logs**', async (route) => {
    const first = route.request().url().includes('facility_id=eq.1');
    if (first) await firstHeld;
    const point = (level: number) => ({ timestamp: new Date().toISOString(), congestion_level: level });
    return json(route, 200, first ? [] : [point(0.3), point(0.6)]);
  });
  await page.goto('/admin/infrastructure');
  await page.getByText('나 식당').first().click();
  await expect(page.getByText('시간대별 혼잡도 추이 (금일)')).toBeVisible();
  await expect(page.locator('.recharts-line')).toBeVisible();
  const late = page.waitForResponse((r) => r.url().includes('facility_id=eq.1'));
  releaseFirst();
  await late;
  await page.waitForTimeout(300);
  await expect(page.locator('.recharts-line')).toBeVisible();
});
