import { expect, test } from '@playwright/test';
import { stubFakeKakaoMap, type KakaoFakeWindow } from './support/fakeKakaoMap';
import { stubMain } from './support/mainStubs';
import { stubExternalServices } from './support/stubs';

test.beforeEach(async ({ page }) => stubExternalServices(page));

// 지도 SDK 는 외부 서버라 늦게 온다 — 그동안에도 화면은 눌리고, 온 뒤에 지도와 카드의 카카오 장소 정보가 채워진다.
test('a late Kakao SDK does not block the screen, and the map and place details fill in once it arrives', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1536, height: 730 });
  const place = {
    id: 'late-1', name: '황남 쌈밥', type: 'restaurant', latitude: 35.8347, longitude: 129.222, capacity: 40, // 첫 지도 화면 밖
    features: {}, congestion: null, operating_hours: { open: '10:00~21:00' }, coupon_rate: 0,
  };
  await stubMain(page, {
    facilities: [place],
    byType: () => [{
      recommendation_id: 'rec-1', facility: place, spot_score: 0.7, distance_m: 200, rank: 1, total_candidates: 1,
      reason: '고정 추천 사유', reason_source: 'template', congestion_level: null, congestion_source: 'none',
      open_status_at_arrival: 'open_expected', scoring_mode: 'degraded_rules', prediction_source: 'unavailable',
      breakdown: { preference: 0.7, wait_time: null, travel_time: 4, incentive: 0 },
    }],
  });
  let sendSdk = () => {};
  await stubFakeKakaoMap(page, new Promise<void>((resolve) => { sendSdk = resolve; }));
  // 대역 SDK 에 없는 장소 검색(services)만 덧붙인다.
  await page.addInitScript(() => {
    localStorage.setItem('nextspot_setup_prefs', JSON.stringify({
      version: 2, categories: ['restaurant'], requiredAttributes: [], excludeVisited: false, visitedFacilityIds: [],
    }));
    let sdk: { maps: Record<string, unknown> } | undefined;
    Object.defineProperty(window, 'kakao', {
      get: () => sdk,
      set: (value) => {
        sdk = value;
        value.maps.services = {
          Status: { OK: 'OK' }, SortBy: { DISTANCE: 'distance' },
          Places: class {
            keywordSearch(name: string, done: (rows: unknown[], status: string) => void) {
              done([{ id: '1', place_name: name, distance: '10', address_name: '경북 경주시 포석로 1', phone: '054-000-0000', place_url: 'https://place.map.kakao.com/1' }], 'OK');
            }
          },
        };
      },
    });
  });
  await page.goto('/main', { waitUntil: 'commit' });

  const card = page.getByTestId('recommendation-card');
  await expect(card).toBeVisible({ timeout: 45_000 });
  await card.getByRole('button', { name: '상세 정보 펼치기' }).click();
  await expect(card.getByRole('button', { name: '상세 정보 접기' })).toBeVisible();
  await expect(card.locator('a[href^="tel:"]')).toHaveCount(0);

  sendSdk();
  await expect(card.locator('a[href^="tel:"]').first()).toHaveAttribute('href', /054-?000-?0000/, { timeout: 15_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as KakaoFakeWindow).__kakaoFake.markers().length), { timeout: 15_000 }).toBeGreaterThan(0);
  // 카드가 먼저 떴으니 지도는 뜬 뒤에 고른 곳으로 옮긴다.
  const pinSrc = await page.evaluate(() => (window as unknown as KakaoFakeWindow).__kakaoFake.pins().find((pin) => pin.title.includes('황남 쌈밥'))?.src);
  expect(pinSrc).toBeTruthy();
  await expect(page.locator(`.nextspot-main-map img[src="${pinSrc}"]`).first()).toBeInViewport();
});
