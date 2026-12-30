import { expect, test, type Page } from '@playwright/test';
import { stubFakeKakaoMap, type KakaoFakeWindow } from './support/fakeKakaoMap';
import { stubMain, type E2eLocale } from './support/mainStubs';
import { stubExternalServices } from './support/stubs';

// 장소 목록(/infrastructures)은 소개글을 싣지 않는다 — 핀으로 연 카드는 그 장소 한 행을 Supabase 에서 읽는다(lib/usePlaceTexts).
// 잠그는 것: 한 장소는 한 번만 · 추천 카드는 응답의 글로 읽지 않음 · 소개가 없는 장소는 묻지도 자리를 비우지도 않음 ·
// 늦게 와도 아래 줄이 밀리지 않음 · 실패는 조용하고 다시 열면 다시 물음 · 저장하면 번역이 함께 남음.

test.beforeEach(async ({ page }) => stubExternalServices(page));

type Row = Record<string, unknown> & { id: string; name: string };
const KO = '천년 숲길 옆에 자리한 고분으로 봄이면 둘레길에 벚꽃이 핀다. '.repeat(8).trim();
const EN = 'An old royal tomb beside a thousand-year forest path, lined with cherry blossoms in spring. '.repeat(5).trim();

function place(id: string, name: string, i: number, extra: Record<string, unknown> = {}): Row {
  return {
    id, name, type: 'attraction', latitude: 35.8347 + i * 0.0008, longitude: 129.219 + i * 0.0004, capacity: 30,
    features: { source: 'kakao_discovery' }, congestion: null, overview: null, address: `경주시 ${name} 1`,
    operating_hours: { open: '24시간', closed: '연중무휴' }, ...extra,
  };
}
const tour = (id: string, name: string, i: number) =>
  place(id, name, i, { contentid: `9${i}`, contenttypeid: 12, features: { source: 'tourapi' } });
const TOP = tour('att-top', '경주 계림', 0);
const TOMB = tour('att-tomb', '숨은 고분', 2);
const PLAIN = place('att-plain', '동네 전망대', 4);

async function open(page: Page, answer: (id: string) => Promise<{ status?: number; body: unknown }>, locale: E2eLocale = 'ko') {
  const reads: string[] = [];
  await stubMain(page, {
    locale,
    facilities: [TOP, TOMB, PLAIN],
    byType: (type) => (type !== 'attraction' ? [] : [{
      recommendation_id: 'rec-top', rank: 1, total_candidates: 1, spot_score: 0.77, distance_m: 250, reason: '', reason_source: 'template',
      facility: { ...TOP, overview: '추천 응답이 준 소개', features: { source: 'tourapi', overview_i18n: { en: 'Intro from the recommendation' } } },
      congestion_level: null, congestion_source: 'none', open_status_at_arrival: 'open_expected', scoring_mode: 'area_stats_rules',
      prediction_source: 'unavailable', breakdown: { preference: 0.8, wait_time: null, travel_time: 4, incentive: 0 },
    }]),
  });
  await stubFakeKakaoMap(page);
  await page.addInitScript(() => localStorage.setItem('nextspot_setup_prefs', JSON.stringify({ version: 2, categories: ['attraction'], requiredAttributes: [] })));
  await page.route('**/rest/v1/facilities**', async (route) => {
    const url = new URL(route.request().url());
    if (!(url.searchParams.get('select') ?? '').includes('overview_i18n')) return route.fallback();
    expect(url.searchParams.get('select')).toBe('overview,overview_i18n:features->overview_i18n');
    const id = (url.searchParams.get('id') ?? '').replace('eq.', '');
    reads.push(id);
    const { status = 200, body } = await answer(id);
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
  });
  await page.setViewportSize({ width: 1280, height: 900 }); // 펼친 카드로 열리는 폭
  await page.goto('/main');
  await expect(card(page)).toContainText(TOP.name, { timeout: 30_000 });
  return reads;
}
const card = (page: Page) => page.getByTestId('recommendation-card').first();
const details = (page: Page) => card(page).getByTestId('details-toggle');
async function pin(page: Page, name: string) {
  await expect.poll(() => page.evaluate((n) => (window as unknown as KakaoFakeWindow).__kakaoFake?.click(n) ?? false, name)).toBe(true);
  await expect(card(page)).toContainText(name);
}
const row = [{ overview: KO, overview_i18n: { en: EN } }];

test('a pinned place reads its introduction once; recommended and plain places never ask', async ({ page }) => {
  const reads = await open(page, async () => ({ body: row }));
  await details(page).click();
  await expect(card(page).getByText('추천 응답이 준 소개')).toBeVisible();
  expect(reads).toEqual([]);

  await pin(page, TOMB.name);
  await details(page).click();
  await expect(card(page).getByText(KO)).toBeVisible();
  await pin(page, PLAIN.name);
  await details(page).click();
  await expect(card(page).getByText(`경주시 ${PLAIN.name} 1`)).toBeVisible();
  await expect(card(page).getByText('소개', { exact: true })).toHaveCount(0);
  await pin(page, TOMB.name);
  await details(page).click();
  await expect(card(page).getByText(KO)).toBeVisible();
  expect(reads).toEqual([TOMB.id]);
});

test('en: a recommended card shows the translation that came with the recommendation', async ({ page }) => {
  const reads = await open(page, async () => ({ body: row }), 'en');
  await details(page).click();
  await expect(card(page).getByText('Intro from the recommendation')).toBeVisible();
  expect(reads).toEqual([]);
});

test('a slow introduction does not push the lines below it', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await open(page, async () => { await gate; return { body: row }; });
  await pin(page, TOMB.name);
  await details(page).click();
  const address = card(page).getByText(`경주시 ${TOMB.name} 1`);
  await expect(address).toBeVisible();
  await page.waitForTimeout(800); // 상세가 열리는 움직임이 끝난 뒤에 잰다
  // 스크롤과 무관하게 '소개' 이름표에서 주소까지의 거리로 본다.
  const gap = () => card(page).evaluate((el, line) => {
    const find = (text: string) => [...el.querySelectorAll('span, p')].find((node) => node.textContent?.trim() === text)!.getBoundingClientRect().top;
    return find(line) - find('소개');
  }, `경주시 ${TOMB.name} 1`);
  const before = await gap();
  release();
  await expect(card(page).getByText(KO)).toBeVisible();
  expect(Math.abs((await gap()) - before)).toBeLessThanOrEqual(1);
});

test('a late answer never lands on another place', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const reads = await open(page, async () => { await gate; return { body: row }; });
  await pin(page, TOMB.name);
  await expect.poll(() => reads.length).toBe(1);
  await pin(page, PLAIN.name);
  await details(page).click();
  release();
  await page.waitForTimeout(500);
  await expect(card(page).getByText(KO)).toHaveCount(0);
  await expect(card(page).getByText('소개', { exact: true })).toHaveCount(0);
  await pin(page, TOMB.name);
  await details(page).click();
  await expect(card(page).getByText(KO)).toBeVisible();
  expect(reads).toEqual([TOMB.id]);
});

test('a failed read stays silent and is asked again the next time the place is opened', async ({ page }) => {
  let fail = true;
  const reads = await open(page, async () => (fail ? { status: 503, body: { message: 'x' } } : { body: row }));
  await pin(page, TOMB.name);
  await expect.poll(() => reads.length).toBe(1);
  // supabase-js 의 자동 재시도를 기다리느라 빈 소개 자리가 남지 않는다.
  await details(page).click();
  await expect(card(page).getByText(`경주시 ${TOMB.name} 1`)).toBeVisible();
  await expect(card(page).getByText('소개', { exact: true })).toHaveCount(0, { timeout: 2_000 });
  fail = false;
  await pin(page, PLAIN.name);
  await pin(page, TOMB.name);
  await details(page).click();
  await expect(card(page).getByText(KO)).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
});

test('keeping a pinned place stores the translation the saved detail shows', async ({ page }) => {
  const reads = await open(page, async () => ({ body: row }), 'en');
  await pin(page, TOMB.name);
  await details(page).click();
  await expect(card(page).getByText(EN)).toBeVisible();
  await card(page).getByRole('button', { name: 'Save this place and see the next pick' }).click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nextspot_saved_facilities') ?? '[]'));
  expect(saved[0].id).toBe(TOMB.id);
  expect(saved[0].features).toEqual({ source: 'tourapi', overviewI18n: { en: EN } });
  expect(reads).toEqual([TOMB.id]);
});

// 저장 상세는 번역만 보여 준다(한국어 원문은 저장하지 않는다) — 번역 없이 저장된 곳은 열 때 읽는다.
for (const [locale, asked] of [['en', 1], ['ko', 0]] as const) {
  test(`${locale}: a place saved without its translation is completed when the saved detail opens`, async ({ page }) => {
    const reads = await open(page, async () => ({ body: row }), locale);
    await page.evaluate((id) => localStorage.setItem('nextspot_saved_facilities', JSON.stringify([{
      id, name: '숨은 고분', category: '관광지', latitude: 35.8363, longitude: 129.2198, features: { source: 'tourapi' },
      trafficStatus: 'unknown', congestionLevel: null, waitTime: null, spot: { score: 70, expectedTravel: 4, timeToService: 4, expectedWait: 0, preferencePercent: 50 }, reason: '',
    }])), TOMB.id);
    await page.goto('/saved');
    await page.getByRole('button', { name: /숨은 고분/ }).first().click();
    await details(page).click();
    await expect(card(page).getByText(EN)).toHaveCount(asked);
    await expect(card(page).getByText(KO)).toHaveCount(0);
    expect(reads).toEqual(asked ? [TOMB.id] : []);
  });
}
