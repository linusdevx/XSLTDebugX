import { test, expect } from '@playwright/test';

for (const fallbackFont of [false, true]) {
for (const width of [1600,1280,828,390,320]) {
  test('mode buttons stay in place when switching languages at ' + width + 'px' + (fallbackFont ? ' with fallback font' : ''), async ({ page }) => {
    if (fallbackFont) await page.route(/https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await page.setViewportSize({ width, height:900 });
    await page.goto('/', { waitUntil:'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await page.evaluate(async () => { await window.initialSessionRestore; await document.fonts.ready; });
    for (const theme of ['light','dark']) {
      await page.evaluate(theme => { setWorkspaceTheme(theme); modeManager.setMode('XSLT'); },theme);
      const before = await Promise.all(['modeBtnXslt','modeBtnXpath','runBtn'].map(id => page.locator('#'+id).boundingBox()));
      await page.locator('#modeBtnXpath').click();
      for (const button of await page.locator('#runtimeProfileSwitcher button').all()) await expect(button).toBeDisabled();
      if (width > 767) await expect(page.locator('#runtimeProfileSwitcher')).toBeVisible();
      const after = await Promise.all(['modeBtnXslt','modeBtnXpath','runBtn'].map(id => page.locator('#'+id).boundingBox()));
      for (let i=0; i<before.length; i++) {
        const geometry = JSON.stringify({ theme, width, index: i, before: before[i], after: after[i] });
        expect(Math.abs(after[i].x-before[i].x), geometry).toBeLessThanOrEqual(1);
        expect(Math.abs(after[i].width-before[i].width), geometry).toBeLessThanOrEqual(1);
      }
      await expect(page.locator('#modeSwitcher')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.locator('#modeBtnXslt').click();
      for (const button of await page.locator('#runtimeProfileSwitcher button').all()) await expect(button).toBeEnabled();
      expect(await page.evaluate(() => runtimeProfile)).toBe('cpi');
    }
  });
}
}
