import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

test('editor toolbars copy, wrap, clear with Undo, and download real output', async ({ page }) => {
  test.setTimeout(90000);
  await page.getByRole('button', { name: 'Format XML', exact: true }).click();
  await page.getByRole('button', { name: 'Format XSLT', exact: true }).click();
  await page.getByRole('button', { name: 'Copy XML', exact: true }).click();
  await expect(page.locator('#toastRegion')).toContainText('Copied XML');
  await page.getByRole('button', { name: 'Copy XSLT', exact: true }).click();
  await expect(page.locator('#toastRegion')).toContainText('Copied XSLT');
  for (const [id, key] of [['wrapToggleXml', 'xml'], ['wrapToggleXslt', 'xslt'], ['wrapToggleOut', 'out']]) {
    await page.locator('#' + id).click();
    await expect(page.locator('#' + id)).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(name => eds[name].getRawOptions().wordWrap, key)).toBe('on');
  }
  await page.locator('#runBtn').click();
  await expect.poll(() => page.evaluate(() => eds.out.getValue()), { timeout: 20000 }).toContain('<order>');
  await page.getByRole('button', { name: 'Copy output', exact: true }).click();
  await expect(page.locator('#toastRegion')).toContainText('Copied OUT');
  const download = page.waitForEvent('download');
  await page.locator('#outDownloadBtn').click();
  expect((await download).suggestedFilename()).toBe('output.xml');
  await expect(page.getByRole('button', { name: 'Open XML file', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open XSLT file', exact: true })).toBeVisible();
  const before = await page.evaluate(() => eds.xslt.getValue());
  await page.getByRole('button', { name: 'Clear XSLT', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await page.evaluate(() => eds.xslt.getValue())).toBe(before);
});

test('Settings remembers editor text size and execution time limit', async ({ page }) => {
  test.setTimeout(90000);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.locator('#settingsEditorFontSize').selectOption('16');
  await page.locator('#settingsExecutionLimit').selectOption('120');
  expect(await page.evaluate(() => eds.xml.getRawOptions().fontSize)).toBe(16);
  expect(await page.evaluate(() => transformTimeLimitMs)).toBe(120000);
  await expect(page.getByRole('button', { name: 'Close settings', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'Close settings', exact: true }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await expect.poll(() => page.evaluate(() => eds.xml.getRawOptions().fontSize)).toBe(16);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('#settingsEditorFontSize')).toHaveValue('16');
  await expect(page.locator('#settingsExecutionLimit')).toHaveValue('120');
});

test('updated Help, Settings, and About are reachable on desktop and phone', async ({ page }, testInfo) => {
  test.setTimeout(90000);
  for (const width of [1600, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => setWorkspaceTheme(value), theme);
      for (const [button, item, title] of [
        ['Help — features & shortcuts', 'Help & shortcuts', 'Help'],
        ['Settings', 'Settings', 'Settings'],
        ['About XSLTDebugX', 'About XSLTDebugX', 'About XSLTDebugX'],
      ]) {
        if (width === 1600) await page.getByRole('button', { name: button, exact: true }).click();
        else {
          await page.locator('#sessionMenuTrigger').click();
          await page.getByRole('menuitem', { name: item, exact: true }).click();
        }
        const dialog = page.getByRole('dialog', { name: title, exact: true });
        await expect(dialog).toBeVisible();
        if (title === 'Help') await expect(dialog).toContainText('XPath namespaces');
        if (title === 'Settings') await expect(dialog).toContainText('Editor text size');
        if (title === 'About XSLTDebugX') await expect(dialog).toContainText('cancellable browser worker');
        await page.screenshot({ path: testInfo.outputPath(title + '-' + width + '-' + theme + '.png') });
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
      }
    }
  }
});

test('reduced-motion preference keeps mode, pane and dialog navigation immediate', async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); setWorkspaceView('all'); });
  expect(await page.evaluate(() => eds.xml.getRawOptions().smoothScrolling)).toBe(false);
  expect(await page.locator('#colLeft').evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  await page.locator('#modeBtnXpath').click();
  await expect(page.locator('#xpathInput')).toBeVisible();
  await page.getByRole('button', { name: 'Help — features & shortcuts', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Help', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Help', exact: true })).toBeHidden();
});

test('footer save feedback stays fully visible without a version badge', async ({ page }) => {
  test.setTimeout(60000);
  for (const width of [1600, 960, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(({ theme, width }) => {
        setWorkspaceTheme(theme);
        eds.xml.setValue('<saved width="' + width + '" theme="' + theme + '"/>');
        scheduleSave();
      }, { theme, width });
      const text = page.locator('#savedIndicatorText');
      await expect(text).toHaveText('Saved locally');
      await expect(text).toBeVisible();
      await expect(text).toBeInViewport();
      expect(await text.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await expect(page.locator('.stat-version-btn')).toHaveCount(0);
      if (width >= 768) {
        await expect(page.locator('#buildInfo')).toBeVisible();
        await expect(page.locator('#buildInfo')).toBeInViewport();
        expect(await page.locator('#buildInfo').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      } else await expect(page.locator('#buildInfo')).toBeHidden();
    }
  }
});
