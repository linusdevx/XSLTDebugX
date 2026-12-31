import { test, expect } from '@playwright/test';

for (const width of [828, 1280, 1600, 1920]) {
  test('editor actions stay visible at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); setWorkspaceView('all'); });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => setWorkspaceTheme(theme), theme);
      for (const explorerOpen of [false, true]) {
        await page.evaluate(open => toggleExplorer(open), explorerOpen);
        await expect.poll(() => page.locator('#colLeft').evaluate(el => el.getAnimations().length)).toBe(0);
        for (const id of ['colLeft', 'colCenter', 'colRight']) {
          const selector = { colLeft: '#xmlPaneBar .pane-actions', colCenter: '#colCenter > .pane-bar .pane-actions', colRight: '#outputSection > .pane-bar .pane-actions' }[id];
          const actions = page.locator(selector);
          await expect(actions).toBeVisible();
          expect(await actions.evaluate(el => {
            const title = el.closest('.pane-bar').querySelector('.pane-title').getBoundingClientRect();
            return [...el.querySelectorAll('button')].every(button => {
              const rect = button.getBoundingClientRect();
              return Math.abs(rect.y + rect.height / 2 - title.y - title.height / 2) < 2;
            });
          })).toBe(true);
          expect(await actions.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          for (const button of await actions.locator('button').all()) {
            await expect(button).toBeInViewport();
            expect(await button.evaluate(el => {
              const button = el.getBoundingClientRect();
              const pane = el.closest('.col').getBoundingClientRect();
              return button.left >= pane.left && button.right <= pane.right;
            })).toBe(true);
          }
        }
      }
    }
  });
}

test('phone Settings keeps complete action labels visible', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.locator('#sessionMenuTrigger').click();
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  for (const label of ['Export case', 'Import case', 'Reset layout']) {
    const button = page.getByRole('button', { name: label, exact: true });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    expect(await button.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
