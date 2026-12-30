import { expect, test, type Page } from '@playwright/test';
import { stubExternalServices } from './support/stubs';

// /waiting 을 켜 둔 채 오래 두면(진단 D4) — 추정은 관측 뒤 60분까지만 '지금'이다(lib/congestionEstimate).
// 예전에는 받을 때 한 번만 재고 숫자만 남겨, 몇 시간이 지나도 처음 받은 등급이 '지금'으로 남았다.
// 보드(추천) 자체도 받은 지 한 시간이 지나면 조용히 다시 받는다 — 도착 전망·대기 분·오늘 휴무가 처음 값으로 굳지 않게.
// 시계는 가짜다: 앞으로 돌릴 때마다 가짜 서버의 시각도 같이 간다(serverNow).

const START = Date.parse('2026-10-05T03:45:00Z'); // 월 12:45 KST
const MIN = 60_000;
const NAMES: Record<string, string[]> = {
  restaurant: ['황남 국밥', '구로 쌈밥', '교리 김밥'],
  cafe: ['한옥 찻집', '대릉원 커피', '첨성대 베이커리'],
};

/** 추천 응답에는 받은 때의 주변 수요(실시간 주차)가 같이 온다 — 추정이 끊기면 카드가 이것으로 말한다. */
const LIVE_AREA = {
  area_demand_level: 0.88, area_demand_mode: 'live',
  area_demand_parking_evidence: { level: 0.88, mode: 'live', observed_at: new Date(START - 5 * MIN).toISOString(), radius_m: 500 },
};

/** 주차 수집이 밀린 때 서버가 싣는 이력 전망 — 받은 때의 도착 시각에 대한 값이라 관측 시각으로는 낡음을 알 수 없다. */
const forecastArea = (level: number) => ({
  area_demand_level: level, area_demand_mode: 'forecast',
  area_demand_parking_evidence: { level, mode: 'forecast', observed_at: new Date(START - 40 * MIN).toISOString(), radius_m: 500 },
});

function item(kind: string, i: number, area: object, features: object) {
  const facility = {
    id: `${kind}${i}`, name: NAMES[kind][i], type: kind, latitude: 35.83 + i * 0.001, longitude: 129.21 + i * 0.001,
    capacity: 30, congestion: null, image_url: null, gallery_images: null, features,
    operating_hours: { open: '24시간', closed: '연중무휴' },
  };
  return {
    recommendation_id: `rec-${facility.id}`, facility, spot_score: 0.8 - i * 0.01,
    breakdown: { preference: 0.8, wait_time: null, travel_time: 3 + i * 2, incentive: 0, ...area },
    distance_m: 200 + i * 150, reason: '테스트 추천', reason_source: 'template',
    congestion_level: null, congestion_source: 'none', rank: i + 1, total_candidates: 3,
    open_status_at_arrival: 'open_expected', information_confidence: 'verified', eligibility_tier: 'verified_open_route',
    scoring_mode: 'area_stats_rules', model_version: null, prediction_source: 'unavailable',
  };
}

/** 가짜 서버와 가짜 시계를 함께 돌린다. */
async function openBoard(page: Page, preset = 'now', start = START) {
  const server = {
    now: start,
    /** 추정 피드가 답하는가. */
    up: true,
    level: 0.88,
    /** 추천(by-type)이 답하는가 · 붙잡는가 · 무엇을 싣는가. */
    boardUp: true,
    /** 이 유형만 계속 실패한다. */
    failKind: '',
    hold: null as Promise<void> | null,
    area: (preset === 'now' ? LIVE_AREA : {}) as object,
    features: (_i: number): object => ({}),
    golden: { available: false } as object,
    /** 화면이 뜬 뒤 보낸 API 요청 — 'estimates', 'forecast', … */
    calls: [] as string[],
    arrivals: [] as string[],
    inFlight: 0,
  };
  await page.addInitScript((p) => {
    localStorage.setItem('nextspot_onboarding_done', '1');
    localStorage.setItem('nextspot_assumed_at', p);
  }, preset);
  await page.clock.install({ time: start });
  await page.route('**/predict/golden-hour**', (route) => {
    server.calls.push('golden-hour');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(server.golden) }).catch(() => {});
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1\//, '');
    server.calls.push(path);
    const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
    if (path === 'recommendations/by-type') {
      const kind = String((route.request().postDataJSON() as { facility_type?: string }).facility_type ?? '');
      await server.hold;
      if (!server.boardUp || kind === server.failKind) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }).catch(() => {});
      return json((NAMES[kind] ?? []).map((_, i) => item(kind, i, server.area, server.features(i))));
    }
    if (path === 'congestion/estimates') {
      if (!server.up) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      const observed_at = new Date(server.now - 5 * MIN).toISOString(); // 수집은 10분 박자
      const estimates = Object.fromEntries(Object.entries(NAMES).flatMap(([k, names]) => names.map((_, i) => [`${k}${i}`, { source: 'estimated', level: server.level, observed_at }])));
      return json({ available: true, estimates });
    }
    if (path === 'area-demand/forecast') {
      server.arrivals.push(url.searchParams.get('arrival_at') ?? '');
      return json({ available: true, forecast: { level: 0.6 } });
    }
    return json([]);
  });
  await page.goto('/waiting');
  await boardLoaded(page);
  await settle(page);
  const pass = async (minutes: number, step = 5) => {
    for (let m = 0; m < minutes; m += step) {
      server.now += step * MIN;
      await page.clock.fastForward(step * MIN);
      await settle(page);
    }
  };
  return { server, pass };
}

/** 네 유형을 다 받았다 — 첫 구역만 보고 요청을 세기 시작하면 남은 유형이 섞인다. */
const boardLoaded = (page: Page) => expect(page.locator('main [aria-busy]')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });

/** 가짜 시계를 돌린 뒤 실제 응답이 돌아올 틈(가짜 시계만 먼저 가면 8초 제한이 요청을 끊는다). */
const settle = (page: Page) => page.waitForTimeout(150);

const setHidden = (page: Page, hidden: boolean) => page.evaluate((h) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

const areaLine = (page: Page) => page.getByTestId('waiting-area-line');
const BUSY = '지금 경주 시내 중심 혼잡 · 추정';
const BOARD = 'recommendations/by-type';
const count = (calls: string[], path: string) => calls.filter((c) => c === path).length;

test.beforeEach(async ({ page }) => stubExternalServices(page));

test('an open board follows fresh estimates and asks the server only a few times an hour', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  await expect(areaLine(page)).toContainText(BUSY);

  server.calls.length = 0;
  server.arrivals.length = 0;
  server.level = 0.1; // 그사이 한산해졌다
  await pass(60, 1);
  await expect(areaLine(page)).toHaveCount(1);
  await expect(areaLine(page)).not.toContainText('혼잡 · 추정');

  // 켜 둔 화면 한 시간: 추정은 수집 박자(10분), 곡선은 정시마다 한 번(6점), 무거운 추천은 한 시간에 한 벌(4유형)까지.
  test.info().annotations.push({ type: 'requests per hour', description: JSON.stringify(server.calls) });
  expect(count(server.calls, 'congestion/estimates')).toBeGreaterThan(0);
  expect(count(server.calls, 'congestion/estimates')).toBeLessThanOrEqual(6);
  expect(server.arrivals.length).toBe(6);
  expect(count(server.calls, BOARD)).toBeLessThanOrEqual(4);
});

test('when the refresh keeps failing, the last estimate stays for its 60 minutes and is then no longer "now"', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  server.up = false;
  await pass(50);
  await expect(areaLine(page)).toContainText(BUSY); // 관측 뒤 55분 — 한 번의 실패로 지우지 않는다
  await pass(10);
  await expect(areaLine(page)).toHaveCount(0);
  await expect(page.getByText('추정 혼잡')).toHaveCount(0);
  await expect(page.getByText('주변 수요: 혼잡')).toHaveCount(0);
  await expect(page.getByText('황남 국밥').first()).toBeVisible(); // 보드는 그대로 남는다
});

test('under an assumed time an expired estimate goes too', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page, 'sat_afternoon');
  await expect(areaLine(page)).toContainText('토 14:00 기준 경주 시내 중심 혼잡 · 추정');
  server.up = false;
  await pass(60);
  await expect(areaLine(page)).toHaveCount(0);
  expect(server.arrivals).toEqual([]); // 창 밖 프리셋은 곡선을 묻지 않는다
});

test('a hidden tab asks nothing, and coming back refreshes at once', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  await setHidden(page, true);
  server.calls.length = 0;
  server.level = 0.1;
  await pass(70, 10);
  expect(server.calls.filter((c) => c === 'congestion/estimates' || c === 'area-demand/forecast')).toEqual([]);

  server.up = false;
  await setHidden(page, false);
  await expect(areaLine(page)).toHaveCount(0); // 75분 전 관측은 돌아온 순간부터 '지금'이 아니다
  expect(count(server.calls, 'congestion/estimates')).toBe(1);

  server.up = true;
  await pass(10);
  await expect(areaLine(page)).toHaveCount(1);
  await expect(areaLine(page)).not.toContainText('혼잡 · 추정');
});

test('a board received an hour ago is asked again, so an old forecast does not stay "now"', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  server.area = forecastArea(0.88);
  server.up = false; // 추정 피드가 끊겨 카드는 추천에 실린 전망으로 말한다
  await page.evaluate(() => localStorage.removeItem('nextspot_waiting_board_v2'));
  await page.reload();
  await expect(areaLine(page)).toContainText(BUSY);
  await boardLoaded(page);

  server.calls.length = 0;
  server.area = forecastArea(0.1);
  await pass(55);
  expect(count(server.calls, BOARD)).toBe(0); // 한 시간 안에는 다시 묻지 않는다
  await pass(10);
  expect(count(server.calls, BOARD)).toBe(4);
  await expect(areaLine(page)).not.toContainText('혼잡 · 추정');
  await pass(50);
  expect(count(server.calls, BOARD)).toBe(4); // 다음은 또 한 시간 뒤
});

test('coming back after midnight, yesterday\'s closing day is gone', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page, 'now', Date.parse('2026-10-05T14:10:00Z')); // 월 23:10 KST
  server.features = (i) => (i === 2 ? { rest_date_raw: '매주 월요일' } : {});
  await page.evaluate(() => localStorage.removeItem('nextspot_waiting_board_v2'));
  await page.reload();
  await expect(page.getByText('오늘 휴무').first()).toBeVisible();
  await boardLoaded(page);

  await setHidden(page, true);
  server.calls.length = 0;
  await pass(70, 10);
  expect(count(server.calls, BOARD)).toBe(0);
  await setHidden(page, false);
  await expect(page.getByText('오늘 휴무')).toHaveCount(0);
  expect(count(server.calls, BOARD)).toBe(4);
});

test('a refresh that keeps failing leaves the board alone and asks every five minutes at most', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  await page.evaluate(() => {
    window.scrollTo(0, 300);
    const card = document.querySelector('[data-testid="waiting-top-cards"] button');
    Object.assign(window, { __card: card, __busy: 0 });
    new MutationObserver(() => {
      if (document.querySelector('main [aria-busy="true"]') || !document.querySelector('[data-testid="waiting-top-cards"]')) (window as unknown as { __busy: number }).__busy++;
    }).observe(document.querySelector('main')!, { subtree: true, childList: true, attributes: true });
  });
  const kept = () => page.evaluate(() => {
    const w = window as unknown as { __card: HTMLElement; __busy: number };
    return { y: window.scrollY, sameCard: w.__card.isConnected, loader: w.__busy };
  });
  const before = await kept();
  expect(before.y).toBeGreaterThan(0);

  server.boardUp = false;
  server.calls.length = 0;
  await pass(58, 1);
  expect(count(server.calls, BOARD)).toBe(0);
  await pass(32, 1); // 60분부터 90분까지 — 5분마다 한 번, 한 번에 4유형
  expect(count(server.calls, BOARD)).toBeGreaterThanOrEqual(4 * 5);
  expect(count(server.calls, BOARD)).toBeLessThanOrEqual(4 * 7);
  expect(await kept()).toEqual(before);

  server.boardUp = true;
  server.calls.length = 0;
  await pass(20, 1);
  expect(count(server.calls, BOARD)).toBe(4); // 한 번 성공하면 다시 한 시간을 쉰다
  expect(await kept()).toEqual(before); // 같은 곳이면 카드도 그대로다
});

test('when only one kind keeps failing, its cards stay and the board is still asked once an hour', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  server.failKind = 'cafe';
  server.calls.length = 0;
  await pass(115);
  expect(count(server.calls, BOARD)).toBe(5); // 네 유형 + 실패한 유형 한 번 더
  await expect(page.getByText('한옥 찻집').first()).toBeVisible();
});

test('a stored board counts from its stored time, and a running request is not doubled', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  await page.evaluate((h) => {
    const key = 'nextspot_waiting_board_v2';
    const board = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...board, savedAt: board.savedAt - 3 * h }));
  }, 60 * MIN);
  let release = () => {};
  server.hold = new Promise((resolve) => { release = resolve; });
  server.boardUp = false;
  server.calls.length = 0;
  await page.reload();
  await expect(page.getByText('황남 국밥').first()).toBeVisible(); // 3시간 전 저장본
  await expect.poll(() => count(server.calls, BOARD)).toBe(1);
  for (let i = 0; i < 40; i++) await page.clock.fastForward(1000); // 시계는 돌아도 받는 중이면 겹치지 않는다
  expect(count(server.calls, BOARD)).toBe(1);

  server.hold = null;
  release();
  await pass(1, 0.25); // 방문 때의 재시도까지 끝난다
  server.calls.length = 0;
  await pass(3, 1);
  expect(count(server.calls, BOARD)).toBe(0); // 실패한 뒤 5분은 쉰다
  await pass(4, 1);
  expect(count(server.calls, BOARD)).toBe(4);
});

test('under an assumed time the board is not asked again', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page, 'sat_afternoon');
  server.calls.length = 0;
  await pass(130, 10);
  expect(count(server.calls, BOARD)).toBe(0);
});

test('a golden hour alarm rings once, and the badge goes when its hour is over', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const rung: string[] = [];
    class FakeNotification { static permission = 'granted'; constructor(title: string) { rung.push(title); } }
    Object.assign(window, { __rung: rung, Notification: FakeNotification });
  });
  const rung = () => page.evaluate(() => (window as unknown as { __rung: string[] }).__rung.length);
  const { server, pass } = await openBoard(page);
  server.golden = { available: true, start: 15, end: 16 };
  await page.reload();
  await page.getByRole('button', { name: '15시 골든타임 알림 예약' }).first().click();
  await expect(page.getByText('예약됨')).toBeVisible();
  await pass(90, 10); // 14:15
  await expect(page.getByText('예약됨')).toBeVisible();
  expect(await rung()).toBe(0);
  await pass(60, 10); // 15:15
  expect(await rung()).toBe(1);
  await pass(60, 10); // 16:15
  await expect(page.getByText('오늘 한산:')).toHaveCount(0);
});

test('a golden hour that has passed is hidden and does not come back as "today" after midnight', async ({ page }) => {
  test.setTimeout(120_000);
  const { server, pass } = await openBoard(page);
  server.golden = { available: true, start: 13, end: 14 };
  await page.reload();
  await expect(page.getByText('오늘 한산: 13~14시').first()).toBeVisible();
  await boardLoaded(page);
  server.calls.length = 0;
  await pass(60, 10); // 13:45
  await expect(page.getByText('오늘 한산: 13~14시').first()).toBeVisible();
  await pass(30, 10); // 14:15
  await expect(page.getByText('오늘 한산:')).toHaveCount(0);
  await pass(600, 30); // 00:15
  await expect(page.getByText('오늘 한산:')).toHaveCount(0);
  expect(count(server.calls, 'golden-hour')).toBe(0);
});
