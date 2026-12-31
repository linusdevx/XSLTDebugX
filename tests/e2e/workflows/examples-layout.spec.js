import { test, expect } from '@playwright/test';

for (const width of [1600, 940, 390, 320]) {
  test('Example cards remain readable with single-line actions at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await page.evaluate(async () => { await window.initialSessionRestore; openExModal(); });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => setWorkspaceTheme(theme), theme);
      await expect(page.locator('.ex-modal')).toBeVisible();
      const cards = page.locator('.ex-card:visible');
      expect(await cards.count()).toBe(66);
      await expect(page.locator('.ex-card-tag')).toHaveCount(0);
      const metrics = await cards.evaluateAll(elements => elements.map(card => {
        const action = card.querySelector('.ex-card-load');
        const actionBox = action.getBoundingClientRect();
        const cardBox = card.getBoundingClientRect();
        const style = getComputedStyle(action);
        const range = document.createRange(); range.selectNodeContents(action.firstChild);
        return {
          inside: actionBox.left >= cardBox.left && actionBox.right <= cardBox.right,
          nowrap: style.whiteSpace,
          lines: [...range.getClientRects()].map(r => Math.round(r.top)),
          scroll: card.scrollWidth <= card.clientWidth + 1,
        };
      }));
      expect(metrics.every(m => m.inside && m.nowrap === 'nowrap' && new Set(m.lines).size === 1 && m.scroll)).toBe(true);
      const grid = await page.locator('.ex-grid').first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(grid).toBe(width === 1600 ? 3 : width === 940 ? 2 : 1);
      expect(await page.locator('.ex-modal').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
  });
}

test('Example search, category filtering and keyboard loading work after card redesign', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; openExModal(); });
  await page.locator('#exModalSearch').fill('Copy XML as-is');
  await expect(page.locator('.ex-card:visible')).toHaveCount(1);
  await expect(page.locator('#exModalCount')).toHaveText('1 example');
  await page.locator('#exModalSearch').fill('nothing matches this phrase');
  await expect(page.locator('.ex-no-results')).toBeVisible();
  await page.locator('#exModalSearch').fill('');
  await page.locator('#exSidebar [data-cat="transform"]').click();
  await expect(page.locator('.ex-card:visible')).toHaveCount(8);
  const card = page.locator('.ex-card[data-ex-key="identityTransform"]');
  await card.press('Enter');
  await expect(page.locator('#exModalBackdrop')).not.toHaveClass(/open/);
  await expect(page.locator('#outputRunStatus')).toContainText('Completed');
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<order>');
});
