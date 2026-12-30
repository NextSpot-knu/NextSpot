import { expect, test, type Page } from '@playwright/test';
import { stubExternalServices } from './support/stubs';

// /explore/recommend · /main 음성 안내를 멈추거나 화면을 떠난 뒤에는 예약된 동작(길안내 · 다음 카드 · 듣기)이 실행되지 않는다(진단 D3).
//
// 진짜 브라우저의 speechSynthesis.cancel() 은 끊긴 발화에 onerror('interrupted') 를 **나중에** 낸다(Chrome·Edge·Chromium 실측
// 2026-12-30). 예전 코드는 그 onerror 를 '말이 끝났다' 로 읽어, 멈추자마자 길안내를 열거나 다음 카드를 읽었다.
// voice-controls.spec.ts 의 가짜 cancel 은 아무 이벤트도 내지 않아 이것을 못 잡는다 — 여기서는 브라우저처럼 낸다.

test.beforeEach(async ({ page }) => stubExternalServices(page));

const NAMES = ['고요한 찻집', '박물관 카페', '숲길 찻집'];
const alternatives = NAMES.map((name, i) => ({
  recommendation_id: `rec-${i}`,
  facility: {
    id: `alt-${i}`, name, type: 'cafe', latitude: 35.838 + i * 0.001, longitude: 129.209, capacity: 30,
    coupon_rate: 0, features: { indoor: true }, operating_hours: { open: '24시간', closed: '연중무휴' },
  },
  spot_score: 0.8 - i * 0.1, distance_m: 150 + i * 60, rank: i + 1, total_candidates: 3,
  breakdown: { preference: 0.8, wait_time: null, travel_time: 3, incentive: 0 },
  reason: `${name} 추천 사유`, reason_source: 'template',
  congestion_level: null, congestion_source: 'none', open_status_at_arrival: 'open_expected',
  scoring_mode: 'area_stats_rules', prediction_source: 'unavailable',
}));

type Speech = { spoken: string[]; listens: number; opened: string[]; end(): void; hear(text: string): void; refuse(): void };
const speech = <T,>(page: Page, read: (s: Speech) => T) => page.evaluate(`(${read.toString()})(window.__speech)`) as Promise<T>;

/** 브라우저처럼 취소를 늦게 알리는 가짜 음성 — 말은 test 가 end() 를 부를 때까지 이어지고, 듣기는 hear()/refuse() 를 기다린다. */
async function installSpeech(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('nextspot_onboarding_done', '1');
    type U = { text: string; onend?: () => void; onerror?: (e: { error: string }) => void };
    type R = { onresult?: (e: unknown) => void; onerror?: (e: { error: string }) => void; onend?: () => void; live: boolean };
    let queue: U[] = [];
    const mic: { rec: R | null } = { rec: null };
    const s = {
      spoken: [] as string[], listens: 0, opened: [] as string[],
      end() { const u = queue.shift(); u?.onend?.(); },
      hear(text: string) {
        const r = mic.rec!;
        r.live = false;
        r.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
        r.onend?.();
      },
      refuse() { const r = mic.rec!; r.live = false; r.onerror?.({ error: 'not-allowed' }); r.onend?.(); },
    };
    class Utterance { text: string; constructor(text: string) { this.text = text; } }
    class Recognition implements R {
      live = false; onresult?: (e: unknown) => void; onerror?: (e: { error: string }) => void; onend?: () => void;
      start() { this.live = true; mic.rec = this; s.listens += 1; }
      stop() { if (this.live) { this.live = false; setTimeout(() => this.onend?.(), 0); } }
      abort() { if (this.live) { this.live = false; setTimeout(() => { this.onerror?.({ error: 'aborted' }); this.onend?.(); }, 0); } }
    }
    Object.assign(window, { __speech: s, SpeechSynthesisUtterance: Utterance, SpeechRecognition: Recognition });
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [], onvoiceschanged: null,
      speak: (u: U) => { if (u.text.trim()) { queue.push(u); s.spoken.push(u.text); } },
      cancel: () => { const cut = queue; queue = []; for (const u of cut) setTimeout(() => u.onerror?.({ error: 'interrupted' }), 0); },
    } });
    window.open = (url) => { s.opened.push(String(url)); return window; };
  });
}

/** 추천 세 곳이 뜬 화면. */
async function open(page: Page) {
  const feedback: string[] = [];
  await installSpeech(page);
  await page.route('**/rest/v1/**', (route) => route.fulfill(route.request().url().includes('/facilities')
    ? { status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'origin-cafe', name: '황리단길 카페', type: 'cafe', features: {}, congestion_logs: [] }) }
    : { status: 200, headers: { 'content-range': '0-0/1' }, body: '[]' }));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/recommendations')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(alternatives) });
    if (path.includes('feedback')) feedback.push(JSON.stringify(route.request().postDataJSON()));
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.goto('/explore/recommend?facilityId=origin-cafe&lat=35.838&lng=129.209');
  await expect(page.locator('section.space-y-4 h4')).toHaveText(NAMES, { timeout: 30_000 });
  return { feedback };
}

const start = (page: Page) => page.getByRole('button', { name: 'AI 음성 추천 듣기' });
const stop = (page: Page) => page.getByRole('button', { name: '음성 안내 정지' });

/** 첫 카드를 다 듣고 대답한다 — 확인 멘트를 말하는 중에 멈춘 상태로 돌려준다. */
async function answer(page: Page, text: string) {
  await start(page).click();
  await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
  await speech(page, (s) => s.end());
  await expect.poll(() => speech(page, (s) => s.listens)).toBe(1); // 말이 끝나고 0.5초 뒤 듣기
  await page.evaluate((t) => (window as unknown as { __speech: Speech }).__speech.hear(t), text);
  await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(2);
}

/** 늦은 onerror(0ms)와 듣기 예약(500ms)이 모두 지나갈 만큼 기다린 뒤, 그 사이 새로 일어난 일. */
async function after(page: Page) {
  await page.waitForTimeout(1200);
  return speech(page, (s) => ({ spoken: s.spoken.length, listens: s.listens, opened: s.opened.length }));
}

const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name, exact: true });
async function leave(page: Page) {
  await tab(page, '마이').click();
  await expect(page).toHaveURL(/\/mypage/, { timeout: 30_000 });
}

const trip = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /trip/i.test(k)));

test('stopping while the route is being confirmed does not open the route', async ({ page }) => {
  const { feedback } = await open(page);
  await answer(page, '좋아');
  await stop(page).click();
  expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
  expect(await trip(page)).toEqual([]);
  expect(feedback).toEqual([]);
  await expect(start(page)).toBeVisible();
});

test('stopping while "next" is being said does not read the next card', async ({ page }) => {
  await open(page);
  await answer(page, '다음');
  await stop(page).click();
  expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
  await expect(start(page)).toBeVisible();
});

test('stopping while a card is being read turns the voice off instead of opening the microphone', async ({ page }) => {
  await open(page);
  await start(page).click();
  await stop(page).click();
  expect(await after(page)).toEqual({ spoken: 1, listens: 0, opened: 0 });
  await expect(start(page)).toBeVisible();
});

test('leaving the page while the route is being confirmed does not open the route', async ({ page }) => {
  await open(page);
  await answer(page, '좋아');
  await leave(page);
  expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
  expect(await trip(page)).toEqual([]);
});

test('leaving the page while a card is being read does not open the microphone', async ({ page }) => {
  await open(page);
  await start(page).click();
  await leave(page);
  expect(await after(page)).toEqual({ spoken: 1, listens: 0, opened: 0 });
});

test('leaving the page while it is listening says nothing more', async ({ page }) => {
  await open(page);
  await start(page).click();
  await speech(page, (s) => s.end());
  await expect.poll(() => speech(page, (s) => s.listens)).toBe(1);
  await leave(page);
  expect(await after(page)).toEqual({ spoken: 1, listens: 1, opened: 0 });
});

test('hiding the tab while the route is being confirmed does not open the route', async ({ page }) => {
  await open(page);
  await answer(page, '좋아');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
});

test('a new question asked right after a stop is not cut off by the old answer', async ({ page }) => {
  await open(page);
  await answer(page, '다음');
  await stop(page).click();
  await start(page).click(); // 첫 카드부터 다시 읽는다
  expect(await after(page)).toEqual({ spoken: 3, listens: 1, opened: 0 });
  await expect(stop(page)).toHaveAttribute('data-voice-state', 'speaking');
});

test('refusing the microphone ends the voice and nothing runs later', async ({ page }) => {
  await open(page);
  await start(page).click();
  await speech(page, (s) => s.end());
  await expect.poll(() => speech(page, (s) => s.listens)).toBe(1);
  await speech(page, (s) => s.refuse());
  expect(await after(page)).toEqual({ spoken: 1, listens: 1, opened: 0 });
  await expect(start(page)).toBeVisible();
});

test('muting while the route is being confirmed still opens it once', async ({ page }) => {
  await open(page);
  await answer(page, '좋아');
  await page.getByRole('button', { name: '음성 안내 끄기' }).click();
  await expect.poll(() => speech(page, (s) => s.opened.length)).toBe(1);
  expect((await after(page)).opened).toBe(1);
});

test('muting while "next" is being said moves to the next card and keeps listening', async ({ page }) => {
  await open(page);
  await answer(page, '다음');
  await page.getByRole('button', { name: '음성 안내 끄기' }).click();
  expect(await after(page)).toEqual({ spoken: 2, listens: 2, opened: 0 }); // 듣기는 한 번만 열린다
  await expect(stop(page)).toHaveAttribute('data-voice-state', 'listening');
  await speech(page, (s) => s.hear('좋아')); // 소리 없이 이어지는 대화 — 다음 카드의 길안내가 열린다
  await expect.poll(() => speech(page, (s) => s.opened.length)).toBe(1);
  expect(decodeURIComponent((await speech(page, (s) => s.opened))[0])).toContain(NAMES[1]);
});

test('muting while a card is being read opens the microphone once', async ({ page }) => {
  await open(page);
  await start(page).click();
  await page.getByRole('button', { name: '음성 안내 끄기' }).click();
  expect(await after(page)).toEqual({ spoken: 1, listens: 1, opened: 0 });
  await expect(stop(page)).toHaveAttribute('data-voice-state', 'listening');
});

test('left alone, the confirmation is followed by the route', async ({ page }) => {
  await open(page);
  await answer(page, '좋아');
  await speech(page, (s) => s.end());
  await expect.poll(() => speech(page, (s) => s.opened.length)).toBe(1);
});

// 지도 화면은 공용 훅(lib/voice/useVoiceAssistant)을 쓴다. 정지 버튼·탭 숨김은 원래 멈췄고, 화면을 떠날 때와 답을 기다리다 다시 켤 때 새던 것.
test.describe('/main', () => {
  /** 추천 카드가 뜬 지도 — 음성 해석(/voice/turn)은 늘 '수락' 이고, holdTurn 이면 돌려준 함수를 부를 때까지 답을 미룬다. */
  async function openMain(page: Page, holdTurn = false) {
    let release = () => {};
    const gate = holdTurn ? new Promise<void>((resolve) => { release = resolve; }) : Promise.resolve();
    await installSpeech(page);
    await page.route('**/api/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith('/voice/turn')) await gate;
      const body = path.endsWith('/voice/turn') ? { action: 'accept', match_ids: [] }
        : path.endsWith('/infrastructures') ? alternatives.map((a) => ({ ...a.facility, congestion: null }))
          : path.includes('/recommendations') ? alternatives : [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.goto('/main');
    await expect(page.getByText(NAMES[0]).first()).toBeVisible({ timeout: 30_000 });
    return () => release();
  }

  test('leaving while a card is being read does not open the microphone', async ({ page }) => {
    await openMain(page);
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
    await leave(page);
    expect(await after(page)).toEqual({ spoken: 1, listens: 0, opened: 0 });
  });

  test('leaving while it is listening says nothing more', async ({ page }) => {
    await openMain(page);
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
    await speech(page, (s) => s.end());
    await expect.poll(() => speech(page, (s) => s.listens)).toBe(1);
    await leave(page);
    expect(await after(page)).toEqual({ spoken: 1, listens: 1, opened: 0 });
  });

  test('leaving while the route is being confirmed does not open the route', async ({ page }) => {
    await openMain(page);
    await answer(page, '좋아');
    await leave(page);
    expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
    expect(await trip(page)).toEqual([]);
  });

  test('leaving before the answer is understood does nothing when the answer arrives', async ({ page }) => {
    const release = await openMain(page, true);
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
    await speech(page, (s) => s.end());
    await expect.poll(() => speech(page, (s) => s.listens)).toBe(1);
    await speech(page, (s) => s.hear('좋아'));
    await leave(page);
    release();
    expect(await after(page)).toEqual({ spoken: 1, listens: 1, opened: 0 });
  });

  test('an answer dropped by the stop button stays dropped when the same card is read again', async ({ page }) => {
    const release = await openMain(page, true);
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
    await speech(page, (s) => s.end());
    await expect.poll(() => speech(page, (s) => s.listens)).toBe(1);
    await speech(page, (s) => s.hear('좋아'));
    await stop(page).click();
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(2);
    release();
    expect(await after(page)).toEqual({ spoken: 2, listens: 1, opened: 0 });
    await expect(stop(page)).toHaveAttribute('data-voice-state', 'speaking'); // 새로 읽는 카드는 끊기지 않았다
  });

  test('leaving and coming back starts a fresh session', async ({ page }) => {
    await openMain(page);
    await start(page).click();
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(1);
    await leave(page);
    await tab(page, '홈').click();
    await expect(page).toHaveURL(/\/main/, { timeout: 30_000 });
    await start(page).click(); // 떠나기 전 세션이 남아 있으면 '음성 안내 정지' 로 보인다
    await expect.poll(() => speech(page, (s) => s.spoken.length)).toBe(2);
    await speech(page, (s) => s.end());
    await expect.poll(() => speech(page, (s) => s.listens)).toBe(1); // 새 세션의 듣기는 정상으로 이어진다
  });
});
