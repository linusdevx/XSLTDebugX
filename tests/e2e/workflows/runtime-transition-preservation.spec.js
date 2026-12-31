import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

for (const persistence of ['named', 'draft']) {
  test(persistence + ' sources and metadata survive layouts, runtime changes, mode switches and reload', async ({ page }) => {
    test.setTimeout(90000);
    const seeded = await page.evaluate(async persistence => {
      const xsltSource = {
        xml: '<mapping>  source value  </mapping>\n',
        xslt: EXAMPLES.identityTransform.xslt,
        headers: [{ name: 'orderid', value: '  PO-42  ' }],
        properties: [{ name: 'quantity', value: '  3  ' }],
        runtimeProfile: 'cpi', runOptions: { retainedOption: 'exact value' },
      };
      const xpathSource = {
        xml: '<p:query xmlns:p="urn:query">  query value  </p:query>\n',
        expression: '/p:query', namespaces: { p: 'urn:query' },
        evaluatorOptions: { retainedOption: 'query value' },
      };
      if (persistence === 'named') {
        const mapping = await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Runtime mapping', source: xsltSource });
        const query = await workspaceStore.createSession({ type: 'xpath', workspaceId: 'workspace-default', title: 'Runtime query', source: xpathSource });
        await sessionController.restoreSession(mapping);
        await sessionController.restoreSession(query);
      } else {
        await workspaceStore.putDraft({ id: 'draft-xslt', type: 'xslt', source: xsltSource });
        await workspaceStore.putDraft({ id: 'draft-xpath', type: 'xpath', source: xpathSource });
        await sessionController.restoreQuickDrafts();
      }
      const snapshot = sessionController.serializeDrafts();
      return { xslt: snapshot.xslt.source, xpath: snapshot.xpath.source };
    }, persistence);

    for (const mode of ['xslt', 'xpath', 'xslt']) {
      await page.locator(mode === 'xslt' ? '#modeBtnXslt' : '#modeBtnXpath').click();
      for (const preset of ['edit', 'output', 'all']) {
        await page.locator('#workspaceViewSwitcher [data-workspace-view="' + preset + '"]').click();
        const actual = await page.evaluate(() => sessionController.serializeDrafts());
        expect(actual.xslt.source).toEqual(seeded.xslt);
        expect(actual.xpath.source).toEqual(seeded.xpath);
      }
      for (const runtime of ['standard', 'cpi']) {
        await page.evaluate(profile => setRuntimeProfile(profile), runtime);
        const actual = await page.evaluate(() => sessionController.serializeDrafts());
        expect(actual.xslt.source).toEqual({ ...seeded.xslt, runtimeProfile: runtime });
        expect(actual.xpath.source).toEqual(seeded.xpath);
      }
      await page.locator('#paneSplitterPrimary').press('Shift+ArrowRight');
      await page.evaluate(() => toggleSideCol('left'));
      const custom = await page.evaluate(() => sessionController.serializeDrafts());
      expect(custom.xslt.source).toEqual(seeded.xslt);
      expect(custom.xpath.source).toEqual(seeded.xpath);
      await page.evaluate(() => setWorkspaceView('all'));
    }
    await page.evaluate(async () => { await flushPendingSave(); await sessionController.saveChain; });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await page.evaluate(async () => { await window.initialSessionRestore; });
    const restored = await page.evaluate(() => sessionController.serializeDrafts());
    expect(restored.xslt.source).toEqual(seeded.xslt);
    expect(restored.xpath.source).toEqual(seeded.xpath);
    await page.locator('#modeBtnXpath').click();
    expect(await page.locator('#xpathInput').inputValue()).toBe(seeded.xpath.expression);
    expect(await page.evaluate(() => eds.xml.getValue())).toBe(seeded.xpath.xml);
    await page.locator('#modeBtnXslt').click();
    expect(await page.evaluate(() => eds.xml.getValue())).toBe(seeded.xslt.xml);
  });
}

test('switching modes during a run stops its Running state and preserves the previous result', async ({ page }) => {
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  const previousOutput = await page.evaluate(() => eds.out.getValue());
  await page.evaluate(() => eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><xsl:call-template name="loop"/></xsl:template><xsl:template name="loop"><xsl:call-template name="loop"/></xsl:template></xsl:stylesheet>'));
  const source = await page.evaluate(() => eds.xslt.getValue());
  await page.locator('#runBtn').click();
  await expect(page.locator('#cancelTransformBtn')).toBeVisible();
  await page.locator('#modeBtnXpath').click();
  await page.locator('#modeBtnXslt').click();
  await expect(page.locator('#outputRunStatus')).not.toContainText('Running');
  await expect(page.locator('#runBtn')).toBeEnabled();
  expect(await page.evaluate(() => eds.out.getValue())).toBe(previousOutput);
  expect(await page.evaluate(() => eds.xslt.getValue())).toBe(source);
});

test('a runtime change during execution preserves inputs and marks the old-profile result stale', async ({ page }) => {
  const expected = await page.evaluate(() => {
    setRuntimeProfile('standard');
    eds.xml.setValue('<source>  keep input  </source>');
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:param name="profileValue" select="\'standard default\'"/><xsl:template match="/"><result><xsl:value-of select="$profileValue"/></result></xsl:template></xsl:stylesheet>');
    kvData.headers = [{ id: 101, name: 'profileValue', value: 'cpi input' }];
    renderKV('headers');
    const execute = executeTransform;
    executeTransform = async payload => {
      await new Promise(resolve => { window.releaseRuntimeExecution = resolve; });
      executeTransform = execute;
      return execute(payload);
    };
    return sessionController.serializeDrafts().xslt.source;
  });
  await page.locator('#runBtn').click();
  await page.waitForFunction(() => typeof window.releaseRuntimeExecution === 'function');
  await page.locator('#runtimeProfileSwitcher [data-runtime-profile="cpi"]').click();
  await page.evaluate(() => window.releaseRuntimeExecution());
  await expect(page.locator('#outputRunStatus')).toContainText('Inputs changed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('standard default');
  expect(await page.evaluate(() => sessionController.serializeDrafts().xslt.source)).toEqual({ ...expected, runtimeProfile: 'cpi' });
  await expect(page.locator('#runBtn')).toBeEnabled();
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('cpi input');
});
