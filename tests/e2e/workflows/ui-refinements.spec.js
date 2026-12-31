import { test, expect } from '@playwright/test';

test.describe('UI review improvements', () => {
  test.setTimeout(90000);
  test.beforeEach(async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await page.evaluate(async () => {
      await window.initialSessionRestore;
      toggleExplorer(false);
    });
  });

  test('worker runs XSLT, marks edits stale, and retains previous output after failure', async ({ page }) => {
    await page.locator('#runBtn').click();
    await expect.poll(() => page.evaluate(() => eds.out.getValue()), { timeout: 20000 }).toContain('<order>');
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    const output = await page.evaluate(() => eds.out.getValue());
    expect(output).toContain('<order>');
    await page.evaluate(() => eds.xslt.setValue(eds.xslt.getValue().replace('shallow-copy', 'deep-copy')));
    await expect(page.locator('#outputRunStatus')).toContainText('Inputs changed');
    await page.evaluate(() => eds.xslt.setValue('<bad>'));
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Validation failed');
    expect(await page.evaluate(() => eds.out.getValue())).toBe(output);
  });

  test('Cancel stops a long transform while the page remains responsive', async ({ page }) => {
    await page.evaluate(() => eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><xsl:call-template name="loop"/></xsl:template><xsl:template name="loop"><xsl:call-template name="loop"/></xsl:template></xsl:stylesheet>'));
    await page.locator('#runBtn').click();
    await expect(page.locator('#cancelTransformBtn')).toBeVisible();
    expect(await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve('responsive'))))).toBe('responsive');
    await page.locator('#cancelTransformBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Cancelled');
    await expect(page.locator('#runBtn')).toBeEnabled();
    await page.evaluate(() => eds.xslt.setValue(EXAMPLES.identityTransform.xslt));
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  });

  test('CPI worker captures computed headers, properties and xsl:message', async ({ page }) => {
    await page.evaluate(() => {
      setRuntimeProfile('cpi');
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi"><xsl:param name="exchange"/><xsl:template match="/"><xsl:message>worker trace</xsl:message><xsl:value-of select="cpi:setHeader($exchange, \'OrderId\', string(order/id))"/><xsl:value-of select="cpi:setProperty($exchange, \'Status\', \'READY\')"/><result><xsl:value-of select="order/id"/></result></xsl:template></xsl:stylesheet>');
    });
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    await expect(page.locator('#outHdrRows')).toContainText('1001');
    await expect(page.locator('#outPropRows')).toContainText('READY');
    await expect(page.locator('#consoleBody')).toContainText('worker trace');
  });

  test('Clear XML affects only the current mode and can be undone', async ({ page }) => {
    const before = await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() }));
    await page.getByRole('button', { name: 'Clear XML', exact: true }).click();
    expect(await page.evaluate(() => xmlModelXslt.getValue())).toBe('');
    expect(await page.evaluate(() => xmlModelXpath.getValue())).toBe(before.xpath);
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await page.evaluate(() => xmlModelXslt.getValue())).toBe(before.xslt);
  });

  test('session reset can restore XML, stylesheet and CPI inputs with Undo', async ({ page }) => {
    await page.evaluate(() => {
      eds.xml.setValue('<invoice>7</invoice>');
      eds.xslt.setValue(EXAMPLES.identityTransform.xslt + '\n<!--custom-->');
      kvData.headers = [{ id: ++kvIdSeq, name: 'Channel', value: 'B2B' }];
      renderKV('headers');
      clearSavedState();
    });
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await page.evaluate(() => eds.xml.getValue())).toBe('<invoice>7</invoice>');
    expect(await page.evaluate(() => eds.xslt.getValue())).toContain('<!--custom-->');
    await expect(page.locator('#hdrRows input').first()).toHaveValue('Channel');
  });

  test('invalid namespace rows and duplicate CPI names are explained inline', async ({ page }) => {
    await page.evaluate(() => {
      kvData = { headers: [{ id: ++kvIdSeq, name: 'Channel', value: 'A' }], properties: [{ id: ++kvIdSeq, name: 'Channel', value: 'B' }] };
      renderKV('headers'); renderKV('properties');
    });
    await expect(page.locator('#hdrRows .kv-error-msg')).toContainText('property value takes precedence');
    await page.locator('#modeBtnXpath').click();
    await page.locator('#xpathNamespaces summary').click();
    await page.getByRole('button', { name: 'Add namespace', exact: true }).click();
    await page.getByRole('textbox', { name: 'Namespace prefix', exact: true }).fill('bad prefix');
    await page.getByRole('textbox', { name: 'Namespace URI', exact: true }).fill('urn:test');
    await expect(page.locator('#xpathNamespaceError')).toContainText('valid prefix');
    await page.locator('#runBtn').click();
    await expect(page.locator('#xpathResultsBody')).toContainText('valid prefix');
  });

  test('detects default namespaces, queries them, and persists a named query', async ({ page }) => {
    await page.locator('#modeBtnXpath').click();
    await page.evaluate(() => eds.xml.setValue('<orders xmlns="urn:orders"><order>42</order></orders>'));
    await page.locator('#xpathNamespaces summary').click();
    await page.getByRole('button', { name: 'Detect from XML' }).click();
    await expect(page.getByRole('textbox', { name: 'Namespace prefix', exact: true })).toHaveValue('ns');
    await page.locator('#xpathInput').fill('/ns:orders/ns:order');
    await page.locator('#runBtn').click();
    await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
    await page.evaluate(async () => {
      const record = await workspaceStore.createSession({ type: 'xpath', workspaceId: 'workspace-default', title: 'Namespaced query', source: sessionController.serializeDrafts().xpath.source });
      await sessionController.restoreSession(record);
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
    await expect(page.locator('#currentItemTitle')).toHaveText('Namespaced query', { timeout: 15000 });
    await page.locator('#xpathNamespaces summary').click();
    await expect(page.getByRole('textbox', { name: 'Namespace URI', exact: true })).toHaveValue('urn:orders');
    await page.locator('#runBtn').click();
    await expect(page.locator('#xpathMatchCount')).toHaveText('1 match');
  });

  test('Explorer preserves Output across wide and constrained widths', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.evaluate(() => { setWorkspaceView('all'); toggleExplorer(true); });
    await expect(page.locator('#colRight')).not.toHaveClass(/collapsed/);
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(page.locator('#colRight')).not.toHaveClass(/collapsed/);
    await page.setViewportSize({ width: 1600, height: 900 });
    await expect(page.locator('#colRight')).not.toHaveClass(/collapsed/);
    await expect(page.locator('#runBtn')).toBeInViewport();
  });

  test('phone keeps session identity and primary controls in view in both themes', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['dark', 'light']) {
      await page.evaluate(value => setWorkspaceTheme(value), theme);
      await expect(page.locator('#currentItemTitle')).toHaveText('Quick Playground');
      await expect(page.locator('#sessionMenuTrigger')).toBeInViewport();
      await expect(page.locator('#modeSwitcher')).toBeInViewport();
      await expect(page.locator('#runBtn')).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    }
  });

  test('captures desktop and phone layouts in both themes', async ({ page }, testInfo) => {
    for (const width of [1600, 1280, 960, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      for (const theme of ['dark', 'light']) {
        await page.evaluate(value => { setWorkspaceTheme(value); toggleExplorer(window.innerWidth >= 900); }, theme);
        await expect(page.locator('#runBtn')).toBeInViewport();
        await expect(page.locator('#sessionMenuTrigger')).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        await page.screenshot({ path: testInfo.outputPath('xslt-' + width + '-' + theme + '.png') });
        await page.locator('#modeBtnXpath').click();
        await expect(page.locator('#xpathInput')).toBeVisible();
        await page.screenshot({ path: testInfo.outputPath('xpath-' + width + '-' + theme + '.png') });
        await page.locator('#modeBtnXslt').click();
      }
    }
  });

  test('case files import as new sessions and reject unsupported formats', async ({ page }) => {
    const source = await page.evaluate(() => sessionController.serializeDrafts().xslt.source);
    await page.evaluate(async value => importCurrentCase(new File([JSON.stringify(value)], 'case.json')), { format: 'xsltdebugx-case', version: 1, type: 'xslt', source });
    await expect(page.locator('#currentItemTitle')).toHaveText('Imported XSLT mapping');
    const count = await page.evaluate(async () => (await workspaceStore.listSessions({ workspaceId: 'workspace-default' })).length);
    await page.evaluate(async () => importCurrentCase(new File(['{}'], 'invalid.json')));
    await expect(page.locator('#toastRegion')).toContainText('Choose an XSLTDebugX case file');
    expect(await page.evaluate(async () => (await workspaceStore.listSessions({ workspaceId: 'workspace-default' })).length)).toBe(count);
  });
});
