import { expect, test } from '@playwright/test';
import { stubExternalServices } from './support/stubs';

// 설치 안내는 CSS 전환으로 열고 닫는다 — iOS 시트는 DOM 에 남으므로, 숨은 동안 화면을 막거나 읽히면 안 된다.
test.use({
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
});

test('returning iOS visitor: the install sheet opens, closes and never blocks the page while hidden', async ({ page }) => {
  await stubExternalServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('nextspot_onboarding_done', '1');
    localStorage.setItem('nextspot_visit_count', '5');
  });
  await page.goto('/mypage/privacy');

  const dialog = page.getByRole('dialog', { name: '홈 화면에 추가하기' });
  const install = page.getByRole('button', { name: '설치', exact: true });
  await expect(install).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await install.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('..')).toHaveCSS('opacity', '1');
  // 두 번 눌러도 둘째 누름이 닫히는 시트를 지나 바로 밑의 하단 탭에 닿지 않는다.
  await dialog.getByRole('button', { name: '확인' }).dblclick({ delay: 30 });
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/mypage\/privacy/);

  // 가려진 시트가 누름을 가로채면 이 클릭이 실패한다.
  await page.getByRole('button', { name: '나중에' }).click();
  await expect(install).toHaveCount(0);
});
