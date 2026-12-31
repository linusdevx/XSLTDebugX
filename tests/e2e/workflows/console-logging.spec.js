import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(false);
    clearConsole();
    setConsoleState('normal');
  });
});

test('bounded logs keep the error badge accurate after eviction and Clear', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 0; i < 205; i++) clog('Failure ' + i, 'error');
  });
  await expect(page.locator('#consoleBody .log-line')).toHaveCount(200);
  await expect(page.locator('#consoleErrBadge')).toHaveText('200');
  await page.evaluate(() => {
    for (let i = 0; i < 3; i++) clog('Recovered ' + i, 'success');
  });
  await expect(page.locator('#consoleErrBadge')).toHaveText('197');
  await page.getByRole('button', { name: 'Clear console', exact: true }).click();
  await expect(page.locator('#consoleBody .log-line')).toHaveCount(0);
  await expect(page.locator('#consoleErrBadge')).not.toHaveClass(/visible/);
  await expect(page.locator('#consoleErrBadge')).toHaveText('0');
  expect(await page.evaluate(() => consoleErrCount)).toBe(0);
});

test('search applies to message text consistently for old and new logs', async ({ page }) => {
  await page.evaluate(() => clog('XML error at line 3', 'error'));
  await page.locator('#consolePanel').getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('#consoleSearch').fill('Go to line');
  await expect(page.locator('#consoleBody .log-line:visible')).toHaveCount(0);
  await page.evaluate(() => clog('XML error at line 4', 'error'));
  await expect(page.locator('#consoleBody .log-line:visible')).toHaveCount(0);
  await page.locator('#consoleSearch').fill('XML error');
  await expect(page.locator('#consoleBody .log-line:visible')).toHaveCount(2);
  await page.getByRole('button', { name: 'Info only', exact: true }).click();
  await page.locator('#consoleSearch').fill('completed');
  await page.evaluate(() => clog('Run completed', 'success'));
  await expect(page.locator('#consoleBody .log-line:visible .msg')).toHaveText(['Run completed']);
});

test('new logs preserve reading position and follow when already at the bottom', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 0; i < 80; i++) clog('Diagnostic ' + i, 'info');
    document.getElementById('consoleBody').scrollTop = 0;
  });
  await page.evaluate(() => clog('Diagnostic while reading', 'info'));
  expect(await page.locator('#consoleBody').evaluate(body => body.scrollTop)).toBeLessThan(25);
  await page.evaluate(() => {
    const body = document.getElementById('consoleBody');
    body.scrollTop = body.scrollHeight;
    clog('Latest diagnostic', 'info');
  });
  expect(await page.locator('#consoleBody').evaluate(body => body.scrollHeight - body.clientHeight - body.scrollTop)).toBeLessThan(2);
});

test('cancelled console drag releases resize state and restores its height', async ({ page }) => {
  const panel = page.locator('#consolePanel');
  const initialHeight = await panel.evaluate(el => el.getBoundingClientRect().height);
  const handle = await page.locator('.console-resize-handle').boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2, handle.y - 50);
  await expect(panel).toHaveClass(/dragging/);
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })));
  await expect(panel).not.toHaveClass(/dragging/);
  await page.mouse.up();
  expect(await panel.evaluate(el => el.getBoundingClientRect().height)).toBeCloseTo(initialHeight, 0);
});

for (const mode of ['xslt', 'xpath']) {
  test('successful ' + mode + ' runs retain the count of buffered errors', async ({ page }) => {
    if (mode === 'xpath') await page.locator('#modeBtnXpath').click();
    await page.evaluate(() => {
      clearConsole();
      clog('Earlier failed run', 'error');
      eds.xml.setValue('<order>42</order>');
      if (modeManager.isXslt) {
        setRuntimeProfile('standard');
        eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
      }
    });
    if (mode === 'xpath') await page.locator('#xpathInput').fill('//order');
    await page.locator('#runBtn').click();
    if (mode === 'xslt') await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    else await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
    await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(1);
    await expect(page.locator('#consoleErrBadge')).toHaveText('1');
    await page.evaluate(() => { for (let i = 0; i < 200; i++) clog('Next diagnostic ' + i, 'info'); });
    await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
    await expect(page.locator('#consoleErrBadge')).toHaveText('0');
  });
}

test('evicting old lines preserves the message being read', async ({ page }) => {
  await page.evaluate(() => {
    for (let i = 0; i < 200; i++) clog('Diagnostic ' + i, 'info');
    document.getElementById('consoleBody').scrollTop = 800;
  });
  const readingMessage = () => page.locator('#consoleBody').evaluate(body => {
    const top = body.getBoundingClientRect().top;
    const line = [...body.children].find(child => child.getBoundingClientRect().bottom > top + 1);
    return line?.querySelector('.msg')?.textContent;
  });
  const before = await readingMessage();
  await page.evaluate(() => clog('Newest diagnostic', 'info'));
  expect(await readingMessage()).toBe(before);
});
