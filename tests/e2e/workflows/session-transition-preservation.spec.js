import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; });
});

async function seedNamedModes(page) {
  return page.evaluate(async () => {
    const xslt = await workspaceStore.createSession({
      type: 'xslt', workspaceId: 'workspace-default', title: 'Layout safe mapping',
      source: {
        xml: '<order id="42"><note>  keep spaces  </note></order>',
        xslt: '<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:mode on-no-match="shallow-copy"/></xsl:stylesheet>',
        headers: [{ name: 'OrderId', value: ' 42 ' }], properties: [{ name: 'Quantity', value: '3' }],
        runtimeProfile: 'cpi', runOptions: { indent: false, custom: { preserve: 'mapping option' } },
      },
    });
    const xpath = await workspaceStore.createSession({
      type: 'xpath', workspaceId: 'workspace-default', title: 'Layout safe query',
      source: { xml: '<n:orders xmlns:n="urn:orders"><n:order id="42"/></n:orders>', expression: '/n:orders/n:order',
        namespaces: { n: 'urn:orders' }, evaluatorOptions: { strict: true, custom: 'query option' } },
    });
    await sessionController.restoreSession(xpath);
    await sessionController.restoreSession(xslt);
    await flushPendingSave();
    return { xslt, xpath };
  });
}

async function snapshot(page) {
  return page.evaluate(() => ({ xslt: sessionController.serializeDrafts().xslt.source, xpath: sessionController.serializeDrafts().xpath.source }));
}

async function switchMode(page, mode) {
  await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
  await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe(mode.toUpperCase());
}

test('layout changes preserve both named sources and do not create saved revisions', async ({ page, context }) => {
  const records = await seedNamedModes(page);
  const before = await snapshot(page);
  const second = await context.newPage();
  await second.goto('/', { waitUntil: 'domcontentloaded' });
  await second.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await second.evaluate(async () => { await window.initialSessionRestore; });
  for (const mode of ['xslt', 'xpath']) {
    await switchMode(page, mode);
    for (const preset of ['edit', 'all', 'output']) {
      await page.evaluate(value => setWorkspaceView(value), preset);
      expect(await snapshot(page)).toEqual(before);
    }
    await page.evaluate(() => { setWorkspaceView('all'); toggleExplorer(true); });
    await page.locator('#paneSplitterPrimary').press('Shift+ArrowRight');
    await page.evaluate(() => toggleSideCol('right'));
    expect(await snapshot(page)).toEqual(before);
  }
  await page.evaluate(async () => { await flushPendingSave(); await sessionController.saveChain; });
  const stored = await page.evaluate(async ids => ({ xslt: await workspaceStore.getSession(ids.xslt), xpath: await workspaceStore.getSession(ids.xpath) }), { xslt: records.xslt.id, xpath: records.xpath.id });
  expect(stored.xslt.source).toEqual(records.xslt.source);
  expect(stored.xpath.source).toEqual(records.xpath.source);
  expect(stored.xslt.revision).toBe(records.xslt.revision);
  expect(stored.xpath.revision).toBe(records.xpath.revision);
  expect(await snapshot(second)).toEqual(before);
  await expect(second.locator('#sessionConflictBackdrop')).not.toHaveClass(/open/);
  await second.close();
});

test('pending edits survive layouts, rapid mode changes, and named-session reload', async ({ page }) => {
  const records = await seedNamedModes(page);
  await page.evaluate(() => {
    eds.xml.setValue('<order id="edited"><note>  mapping edited  </note></order>');
    eds.xslt.setValue(eds.xslt.getValue() + '\n<!-- preserve edited stylesheet -->');
    setWorkspaceView('output');
  });
  await switchMode(page, 'xpath');
  await page.evaluate(() => xmlModelXpath.setValue('<n:orders xmlns:n="urn:orders"><n:order id="edited"/></n:orders>'));
  await page.locator('#xpathInput').fill('/n:orders/n:order/@id');
  await page.evaluate(() => { setWorkspaceView('edit'); toggleExplorer(true); });
  await switchMode(page, 'xslt');
  await page.evaluate(() => flushPendingSave());
  const before = await snapshot(page);
  expect(before.xslt.xml).toContain('mapping edited');
  expect(before.xpath.expression).toBe('/n:orders/n:order/@id');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; });
  expect(await snapshot(page)).toEqual(before);
  await expect(page.locator('#currentItemTitle')).toHaveText('Layout safe mapping');
  await switchMode(page, 'xpath');
  await expect(page.locator('#currentItemTitle')).toHaveText('Layout safe query');
  expect(await snapshot(page)).toEqual(before);
  const stored = await page.evaluate(async ids => ({ xslt: await workspaceStore.getSession(ids.xslt), xpath: await workspaceStore.getSession(ids.xpath) }), { xslt: records.xslt.id, xpath: records.xpath.id });
  expect({
    ...stored.xslt.source,
    headers: stored.xslt.source.headers.map(({ name, value }) => ({ name, value })),
    properties: stored.xslt.source.properties.map(({ name, value }) => ({ name, value })),
  }).toEqual(before.xslt);
  expect(stored.xpath.source).toEqual(before.xpath);
  expect(stored.xslt.revision).toBeGreaterThan(records.xslt.revision);
  expect(stored.xpath.revision).toBeGreaterThan(records.xpath.revision);
});

test('XPath editor preset and custom collapsed results survive mode changes without changing data', async ({ page }) => {
  await seedNamedModes(page);
  const before = await snapshot(page);
  await switchMode(page, 'xpath');
  await page.evaluate(() => setWorkspaceView('edit'));
  await expect(page.locator('#colRight')).toHaveClass(/collapsed/);
  await switchMode(page, 'xslt');
  await switchMode(page, 'xpath');
  await expect(page.locator('#colRight')).toHaveClass(/collapsed/);
  await expect(page.locator('#workspaceViewSwitcher [data-workspace-view="edit"]')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => { setWorkspaceView('all'); toggleSideCol('right'); });
  await switchMode(page, 'xslt');
  await switchMode(page, 'xpath');
  await expect(page.locator('#colRight')).toHaveClass(/collapsed/);
  await expect(page.locator('#workspaceViewSwitcher [aria-pressed="true"]')).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
});
