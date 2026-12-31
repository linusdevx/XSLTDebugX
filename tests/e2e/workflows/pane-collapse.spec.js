import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(false);
    setWorkspaceView('all');
    await workspaceStore.setSetting('paneLayout:xslt', { colLeft: .3, colCenter: .4, colRight: .3 });
    await restorePaneLayout();
  });
});

async function expectFilled(page) {
  await expect.poll(() => page.evaluate(() => {
    const workspace = document.querySelector('.workspace');
    const style = getComputedStyle(workspace);
    const expected = workspace.getBoundingClientRect().right - parseFloat(style.paddingRight);
    const panes = [...workspace.querySelectorAll(':scope > .col')].filter(el => getComputedStyle(el).display !== 'none');
    return Math.abs(expected - panes.at(-1).getBoundingClientRect().right);
  })).toBeLessThan(4);
}

test('saved widths fill the workspace when focusing Output and restoring All', async ({ page }) => {
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  await expectFilled(page);
  await expect(page.locator('#paneSplitterPrimary')).toBeHidden();
  await expect(page.locator('#paneSplitterSecondary')).toBeHidden();
  await page.getByRole('button', { name: 'All panes', exact: true }).click();
  await expect(page.locator('#colLeft')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#colCenter')).not.toHaveClass(/collapsed/);
  await expectFilled(page);
});

test('individual Input and Output collapse/expand preserve a filled layout', async ({ page }) => {
  for (const id of ['colLeft', 'colRight']) {
    await page.locator(id === 'colLeft' ? '#xmlPaneBar .collapse-btn' : '#outputSection .collapse-btn').click();
    await expect(page.locator('#' + id)).toHaveClass(/collapsed/);
    await expectFilled(page);
    await page.locator('#' + id + ' .col-tab').click();
    await expect(page.locator('#' + id)).not.toHaveClass(/collapsed/);
    await expectFilled(page);
  }
});

test('XPath results focus and restore fill the workspace with saved widths', async ({ page }) => {
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(async () => {
    await workspaceStore.setSetting('paneLayout:xpath', { colLeft: .4, colRight: .6 });
    await restorePaneLayout();
    setWorkspaceView('output');
  });
  await expectFilled(page);
  await page.evaluate(() => setWorkspaceView('all'));
  await expectFilled(page);
});

test('saved widths adapt when Explorer opens and the window narrows', async ({ page }) => {
  await page.locator('#explorerToggle').click();
  await expectFilled(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expectFilled(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expectFilled(page);
});

test('desktop saved widths do not override phone pane widths', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.locator('#colLeft').evaluate(el => Math.round(el.getBoundingClientRect().width))).toBe(378);
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  await expect(page.locator('#mobilePaneNav [data-pane="colRight"]')).toHaveAttribute('aria-current', 'true');
});

test('Run reveals a collapsed Output pane with a usable width', async ({ page }) => {
  await page.locator('#outputSection .collapse-btn').click();
  await expect(page.locator('#colRight')).toHaveClass(/collapsed/);
  await page.locator('#runBtn').click();
  await expect.poll(() => page.evaluate(() => eds.out.getValue()), { timeout: 20000 }).toContain('<order>');
  await expect(page.locator('#colRight')).not.toHaveClass(/collapsed/);
  await expect.poll(() => page.locator('#colRight').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(250);
  await expectFilled(page);
});

test('Input collapse state stays independent between language modes', async ({ page }) => {
  await page.locator('#xmlPaneBar .collapse-btn').click();
  await page.locator('#modeBtnXpath').click();
  await expect(page.locator('#colLeft')).not.toHaveClass(/collapsed/);
  await expect(page.locator('#xpathInput')).toBeVisible();
  await page.locator('#modeBtnXslt').click();
  await expect(page.locator('#colLeft')).toHaveClass(/collapsed/);
  await page.locator('#colLeft .col-tab').click();
  await expect(page.locator('#colLeft')).not.toHaveClass(/collapsed/);
  await expectFilled(page);
});
