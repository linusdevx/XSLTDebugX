import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(true);
    setWorkspaceView('all');
    await resetPaneLayout();
  });
});

async function expectContained(page) {
  await expect.poll(() => page.evaluate(() => {
    const workspace = document.querySelector('.workspace');
    const edge = workspace.getBoundingClientRect().right - parseFloat(getComputedStyle(workspace).paddingRight);
    return Math.abs(document.getElementById('colRight').getBoundingClientRect().right - edge);
  })).toBeLessThan(4);
  await expect(page.locator('#colRight')).not.toHaveClass(/collapsed/);
}

for (const splitterId of ['paneSplitterPrimary', 'paneSplitterSecondary']) {
  test('first drag of ' + splitterId + ' keeps Output contained and preset restores defaults', async ({ page }) => {
    const untouchedId = splitterId === 'paneSplitterPrimary' ? 'colRight' : 'colLeft';
    const untouchedWidth = (await page.locator('#' + untouchedId).boundingBox()).width;
    const splitter = await page.locator('#' + splitterId).boundingBox();
    await page.mouse.move(splitter.x + splitter.width / 2, splitter.y + 120);
    await page.mouse.down();
    await page.mouse.move(splitter.x + splitter.width / 2 + 80, splitter.y + 120, { steps: 5 });
    await expectContained(page);
    expect(Math.abs((await page.locator('#' + untouchedId).boundingBox()).width - untouchedWidth)).toBeLessThan(3);
    await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
    for (const delta of [2000, -2000]) {
      await page.mouse.move(splitter.x + delta, splitter.y + 120);
      await expectContained(page);
    }
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('paneLayout:xslt'))).not.toBeNull();
    await page.locator('#workspaceViewSwitcher [data-workspace-view="all"]').click();
    await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('paneLayout:xslt'))).toBeNull();
    await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="all"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.workspace')).not.toHaveClass(/custom-pane-layout/);
    await expectContained(page);
  });
}

test('Explorer widening preserves Output and selecting All discards the manual width', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#workspaceExplorer').evaluate(el => { el.style.width = '360px'; });
  await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('explorerWidth'))).toBe(360);
  await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
  await expectContained(page);
  await page.locator('#workspaceViewSwitcher [data-workspace-view="all"]').click();
  await expect.poll(() => page.locator('#workspaceExplorer').evaluate(el => el.getBoundingClientRect().width)).toBe(260);
  await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expectContained(page);
});

test('manual collapse leaves presets unselected and each preset restores its panes', async ({ page }) => {
  for (const mode of ['xslt', 'xpath']) {
    await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
    await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe(mode.toUpperCase());
    await page.evaluate(() => setWorkspaceView('all'));
    await page.evaluate(() => toggleSideCol('right'));
    await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
    await page.locator('#workspaceViewSwitcher [data-workspace-view="output"]').click();
    await expect(page.locator('#colLeft')).toHaveClass(/collapsed/);
    await expectContained(page);
    await page.locator('#workspaceViewSwitcher [data-workspace-view="all"]').click();
    await expect(page.locator('#colLeft')).not.toHaveClass(/collapsed/);
    await expectContained(page);
    await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="all"]')).toHaveAttribute('aria-pressed', 'true');
  }
});

for (const mode of ['xslt', 'xpath']) {
  for (const explorerOpen of [true, false]) {
    for (const preset of ['edit', 'all', 'output']) {
      test(mode + ' custom drag/collapse to ' + preset + ' with Explorer ' + explorerOpen, async ({ page }) => {
        await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
        await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe(mode.toUpperCase());
        await page.evaluate(async ({ explorerOpen, preset }) => {
          toggleExplorer(explorerOpen);
          setWorkspaceView(preset);
          await resetPaneLayout();
        }, { explorerOpen, preset });
        const measure = () => page.evaluate(() => ['colLeft', 'colCenter', 'colRight'].map(id => {
          const pane = document.getElementById(id);
          return { id, collapsed: pane.classList.contains('collapsed'), width: pane.getBoundingClientRect().width };
        }));
        await page.waitForTimeout(250);
        const baseline = await measure();
        await page.evaluate(async () => { setWorkspaceView('all'); await resetPaneLayout(); });
        if (explorerOpen) {
          await page.locator('#workspaceExplorer').evaluate(el => { el.style.width = '340px'; });
          await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('explorerWidth'))).toBe(340);
        }
        await page.locator('#paneSplitterPrimary').press('Shift+ArrowRight');
        await expect.poll(() => page.evaluate(key => workspaceStore.getSetting('paneLayout:' + key), mode)).not.toBeNull();
        await page.evaluate(() => toggleSideCol('left'));
        await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
        await page.locator('#workspaceViewSwitcher [data-workspace-view="' + preset + '"]').click();
        await expect.poll(() => page.evaluate(key => workspaceStore.getSetting('paneLayout:' + key), mode)).toBeNull();
        await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="' + preset + '"]')).toHaveAttribute('aria-pressed', 'true');
        await expect.poll(async () => {
          const restored = await measure();
          return restored.every((pane, i) => pane.collapsed === baseline[i].collapsed && Math.abs(pane.width - baseline[i].width) < 4);
        }).toBe(true);
      });
    }
  }
}

test('custom widths remain independent through mode switches and reload', async ({ page }) => {
  for (const mode of ['xslt', 'xpath']) {
    await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
    await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe(mode.toUpperCase());
    await page.evaluate(async () => { setWorkspaceView('all'); await resetPaneLayout(); });
    await page.locator('#paneSplitterPrimary').press('Shift+ArrowRight');
    await expect.poll(() => page.evaluate(key => workspaceStore.getSetting('paneLayout:' + key), mode)).not.toBeNull();
  }
  const saved = await page.evaluate(async () => ({ xslt: await workspaceStore.getSetting('paneLayout:xslt'), xpath: await workspaceStore.getSetting('paneLayout:xpath') }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; });
  for (const mode of ['xslt', 'xpath']) {
    await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
    await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe(mode.toUpperCase());
    await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
    await expectContained(page);
    expect(await page.evaluate(key => workspaceStore.getSetting('paneLayout:' + key), mode)).toEqual(saved[mode]);
  }
  await page.locator('#workspaceViewSwitcher [data-workspace-view="all"]').click();
  await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('paneLayout:xpath'))).toBeNull();
  expect(await page.evaluate(() => workspaceStore.getSetting('paneLayout:xslt'))).toEqual(saved.xslt);
});

test('shared custom Explorer width leaves presets unselected after changing language', async ({ page }) => {
  await page.locator('#workspaceExplorer').evaluate(el => { el.style.width = '340px'; });
  await expect.poll(() => page.evaluate(() => workspaceStore.getSetting('explorerWidth'))).toBe(340);
  await page.locator('#modeBtnXpath').click();
  await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
  await expectContained(page);
  await page.locator('#workspaceViewSwitcher [data-workspace-view="all"]').click();
  await expect.poll(() => page.locator('#workspaceExplorer').evaluate(el => el.getBoundingClientRect().width)).toBe(260);
  await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="all"]')).toHaveAttribute('aria-pressed', 'true');
});
