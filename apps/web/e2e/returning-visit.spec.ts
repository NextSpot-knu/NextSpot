import { expect, test, type Page } from '@playwright/test';
import { stubMain } from './support/mainStubs';
import { stubExternalServices } from './support/stubs';

// 다시 온 사람의 /main — 저장된 장소 목록으로 먼저 추천을 묻고, 새 목록이 오면 같은 질문을 또 보내지 않고 그 답을 새 목록 위에 다시 얹는다.
// 잠그는 것: 요청 수 · 새 목록에만 있는 곳과 바뀐 값이 카드에 들어옴 · 받던 답을 끊고 처음부터 다시 받지 않음 · 받던 답이 실패하면 한 번 새로 물음.

test.beforeEach(async ({ page }) => stubExternalServices(page));

type Row = Record<string, unknown> & { id: string; name: string };
const place = (id: string, name: string, i: number): Row => ({
  id, name, type: 'attraction', latitude: 35.8347 + i * 0.0008, longitude: 129.219 + i * 0.0004, capacity: 30, features: {}, congestion: null,
  operating_hours: { open: '24시간', closed: '연중무휴' },
});
const TOP = place('att-new', '새로 생긴 숲길', 0);
const SECOND = place('att-second', '경주 향교', 1);
const cachedRow = ({ operating_hours, ...row }: Row, extra = {}) => ({ ...row, operatingHours: operating_hours, congestionLevel: null, ...extra });
const rec = (row: Row, rank: number) => ({
  recommendation_id: `rec-${row.id}`, facility: { id: row.id, name: row.name, type: row.type, latitude: row.latitude, longitude: row.longitude }, rank, total_candidates: 2,
  spot_score: 0.8 - rank * 0.05, distance_m: 200 + rank * 50, reason: '', reason_source: 'template', congestion_level: null, congestion_source: 'none',
  open_status_at_arrival: 'open_expected', scoring_mode: 'area_stats_rules', prediction_source: 'unavailable', breakdown: { preference: 0.8, wait_time: null, travel_time: 4, incentive: 0 },
});
const card = (page: Page) => page.getByTestId('recommendation-card').first();

function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => { open = resolve; });
  return { open, opened };
}

/** 저장된 목록에는 1위가 없고 2위는 옛 이름이다. 새 목록은 list.open() 뒤에 온다. */
async function comeBack(page: Page, answer: (nth: number) => Promise<number | void>) {
  const list = gate();
  let asks = 0;
  await stubMain(page, { facilities: [], byType: () => [] });
  await page.route('**/api/v1/infrastructures**', async (route) => {
    await list.opened;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([TOP, SECOND]) }).catch(() => {});
  });
  await page.route('**/api/v1/recommendations/by-type', async (route) => {
    asks += 1;
    const status = (await answer(asks)) ?? 200;
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? [rec(TOP, 1), rec(SECOND, 2)] : { detail: 'x' }) }).catch(() => {});
  });
  await page.addInitScript((facilities) => {
    localStorage.setItem('nextspot_setup_prefs', JSON.stringify({ version: 2, categories: ['attraction'], requiredAttributes: [] }));
    localStorage.setItem('nextspot_facilities_cache_v3', JSON.stringify({ savedAt: Date.now(), facilities }));
  }, [cachedRow(SECOND, { name: '옛 향교' })]);
  await page.goto('/main');
  await expect.poll(() => asks, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(800); // 개발 서버의 두 번 실행 · 위치 판정이 끝난 뒤부터 센다
  return { openList: list.open, asks: () => asks };
}

test('a refreshed list reuses the answer it already has and shows the places it was missing', async ({ page }) => {
  const visit = await comeBack(page, async () => {});
  await expect(card(page)).toContainText('옛 향교');
  const before = visit.asks();
  visit.openList();
  await expect(card(page)).toContainText(TOP.name);
  await page.waitForTimeout(500);
  expect(visit.asks()).toBe(before);
});

test('an answer older than the request limit is asked again', async ({ page }) => {
  const visit = await comeBack(page, async () => {});
  await expect(card(page)).toContainText('옛 향교');
  const before = visit.asks();
  await page.evaluate(() => { const now = Date.now.bind(Date); Date.now = () => now() + 21_000; });
  visit.openList();
  await expect(card(page)).toContainText(TOP.name);
  await expect.poll(visit.asks).toBe(before + 1);
});

test('a refreshed list waits for the answer in flight instead of starting over', async ({ page }) => {
  const answer = gate();
  const visit = await comeBack(page, () => answer.opened);
  const before = visit.asks();
  visit.openList();
  await page.waitForTimeout(500);
  expect(visit.asks()).toBe(before);
  answer.open();
  await expect(card(page)).toContainText(TOP.name);
  expect(visit.asks()).toBe(before);
});

test('when the answer in flight fails after the list arrived, it is asked once more', async ({ page }) => {
  const failing = gate();
  let failed = 0;
  const visit = await comeBack(page, async (nth) => { if (!failed || nth <= failed) { await failing.opened; return 400; } });
  failed = visit.asks();
  visit.openList();
  await page.waitForTimeout(500);
  expect(visit.asks()).toBe(failed);
  failing.open();
  await expect(card(page)).toContainText(TOP.name);
  await page.waitForTimeout(500);
  expect(visit.asks()).toBe(failed + 1);
});
