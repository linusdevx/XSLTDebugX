import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    modeManager.setMode('XSLT');
    toggleExplorer(false);
    clearConsole();
  });
});

test('XML preflight error navigation focuses input instead of the stylesheet', async ({ page }) => {
  await page.evaluate(async () => {
    eds.xml.setValue('<root>\n<a>\n</root>');
    eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
    await runTransform();
    eds.xml.setPosition({ lineNumber: 1, column: 1 });
    eds.xslt.setPosition({ lineNumber: 1, column: 1 });
  });
  await page.locator('#consoleBody .log-line.error').filter({ hasText: '[XML] line 3:' }).getByRole('button', { name: 'Go to line 3' }).click();
  expect(await page.evaluate(() => ({ xml: eds.xml.getPosition().lineNumber, xslt: eds.xslt.getPosition().lineNumber, focused: eds.xml.hasTextFocus() })))
    .toEqual({ xml: 3, xslt: 1, focused: true });
});

test('historical Saxon error restores the XSLT mode and keeps both XML sources intact', async ({ page }) => {
  const sources = await page.evaluate(async () => {
    setRuntimeProfile('standard');
    eds.xml.setValue('<mapping/>');
    eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">\n<xsl:template match="/">\n<xsl:value-of select="unknown-function()"/>\n</xsl:template>\n</xsl:stylesheet>');
    await runTransform();
    modeManager.setMode('XPATH');
    eds.xml.setValue('<query>\n<item/>\n</query>');
    eds.xml.setPosition({ lineNumber: 1, column: 1 });
    eds.xslt.setPosition({ lineNumber: 1, column: 1 });
    return { mapping: xmlModelXslt.getValue(), query: xmlModelXpath.getValue(), xslt: eds.xslt.getValue() };
  });
  await page.locator('#consoleBody .log-line.error').filter({ hasText: '[Saxon] line 3:' }).getByRole('button', { name: 'Go to line 3' }).click();
  expect(await page.evaluate(() => ({ mode: modeManager.mode, line: eds.xslt.getPosition().lineNumber, focused: eds.xslt.hasTextFocus(), mapping: xmlModelXslt.getValue(), query: xmlModelXpath.getValue(), xslt: eds.xslt.getValue() })))
    .toEqual({ mode: 'XSLT', line: 3, focused: true, ...sources });
});

test('historical XPath XML error restores its original XML model', async ({ page }) => {
  const sources = await page.evaluate(() => {
    modeManager.setMode('XPATH');
    eds.xml.setValue('<root>\n<a>\n</root>');
    document.getElementById('xpathInput').value = '/root';
    runXPath();
    modeManager.setMode('XSLT');
    eds.xml.setValue('<mapping>\n<value/>\n</mapping>');
    eds.xml.setPosition({ lineNumber: 1, column: 1 });
    return { mapping: xmlModelXslt.getValue(), query: xmlModelXpath.getValue() };
  });
  await page.locator('#consoleBody .log-line.error').filter({ hasText: 'XML error at line 3:' }).getByRole('button', { name: 'Go to line 3' }).click();
  expect(await page.evaluate(() => ({ mode: modeManager.mode, line: eds.xml.getPosition().lineNumber, focused: eds.xml.hasTextFocus(), mapping: xmlModelXslt.getValue(), query: xmlModelXpath.getValue() })))
    .toEqual({ mode: 'XPATH', line: 3, focused: true, ...sources });
});

test('old console errors do not navigate a different temporary item', async ({ page }) => {
  await page.evaluate(async () => {
    eds.xml.setValue('<root>\n<a>\n</root>');
    eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
    await runTransform();
    sessionController.beginTemporary('xslt', 'Replacement mapping');
    eds.xml.setValue('<replacement/>');
    eds.xml.setPosition({ lineNumber: 1, column: 1 });
    eds.xslt.setPosition({ lineNumber: 1, column: 1 });
  });
  await page.locator('#consoleBody .log-line.error').filter({ hasText: '[XML] line 3:' }).getByRole('button', { name: 'Go to line 3' }).click();
  expect(await page.evaluate(() => ({ source: eds.xml.getValue(), xml: eds.xml.getPosition().lineNumber, xslt: eds.xslt.getPosition().lineNumber })))
    .toEqual({ source: '<replacement/>', xml: 1, xslt: 1 });
});

for (const mode of ['XSLT', 'XPATH']) {
  test('XML validation retains leading source lines in ' + mode, async ({ page }) => {
    await page.evaluate(async mode => {
      modeManager.setMode(mode);
      eds.xml.setValue('\n\n<root>\n<a>\n</root>');
      if (mode === 'XSLT') {
        eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
        await runTransform();
      } else {
        document.getElementById('xpathInput').value = '/root';
        runXPath();
      }
    }, mode);
    const error = page.locator('#consoleBody .log-line.error').filter({ hasText: /(?:\[XML\] line|XML error at line) 5:/ });
    await expect(error).toHaveCount(1);
    await error.getByRole('button', { name: 'Go to line 5' }).click();
    expect(await page.evaluate(() => eds.xml.getPosition().lineNumber)).toBe(5);
    // The debounced live validator must agree with the Run-time diagnostic.
    await expect(page.locator('#statTxt')).toHaveText('XML error at line 5');
    expect(await page.evaluate(() => monaco.editor.getModelMarkers({ resource: eds.xml.getModel().uri }).map(marker => marker.startLineNumber))).toEqual([5]);
  });
}

test('CPI rewrite and compile-error tagging retain leading stylesheet lines', async ({ page }) => {
  await page.evaluate(async () => {
    setRuntimeProfile('cpi');
    eds.xml.setValue('<source/>');
    eds.xslt.setValue('\n\n\n<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="cpi">\n<xsl:param name="exchange"/>\n<xsl:template match="/" bogus="bad">\n<xsl:value-of select="cpi:setHeader($exchange, &apos;H&apos;, &apos;V&apos;)"/>\n</xsl:template>\n</xsl:stylesheet>');
    await runTransform();
  });
  await page.locator('#consoleBody .log-line.error').filter({ hasText: '[Saxon] line 6:' }).getByRole('button', { name: 'Go to line 6' }).click();
  expect(await page.evaluate(() => ({ line: eds.xslt.getPosition().lineNumber, markers: monaco.editor.getModelMarkers({ resource: eds.xslt.getModel().uri }).map(marker => marker.startLineNumber) })))
    .toEqual({ line: 6, markers: [6] });
});

test('live stylesheet validation retains leading source lines', async ({ page }) => {
  await page.evaluate(() => eds.xslt.setValue('\n\n<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="3.0">\n<broken>\n</xsl:stylesheet>'));
  await expect(page.locator('#statTxt')).toHaveText('XSLT error at line 5');
  expect(await page.evaluate(() => monaco.editor.getModelMarkers({ resource: eds.xslt.getModel().uri }).map(marker => marker.startLineNumber))).toEqual([5]);
});

for (const leadingLines of [0, 3]) {
  test('CPI runtime errors keep console navigation consistent with ' + leadingLines + ' leading lines', async ({ page }) => {
    await page.evaluate(async leadingLines => {
      setRuntimeProfile('cpi');
      eds.xml.setValue('<root zero="0"/>');
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:cpi="http://sap.com/it/" exclude-result-prefixes="xs cpi">\n<xsl:param name="exchange"/>\n<xsl:template match="/">\n<xsl:value-of select="cpi:setHeader($exchange, &apos;H&apos;, &apos;V&apos;)"/>\n<xsl:value-of select="1 idiv xs:integer(/root/@zero)"/>\n</xsl:template>\n</xsl:stylesheet>');
      eds.xslt.setValue('\n'.repeat(leadingLines) + eds.xslt.getValue());
      await runTransform();
      eds.xslt.setPosition({ lineNumber: 1, column: 1 });
    }, leadingLines);
    const error = page.locator('#consoleBody .log-line.error').filter({ hasText: /Division by zero/i });
    await expect(error).toHaveCount(1);
    await expect(page.locator('#consoleBody')).toContainText('approximate Saxon-JS runtime location; inspect nearby instructions');
    const reportedLine = Number((await error.innerText()).match(/\[Saxon\] line (\d+)/)[1]);
    expect(reportedLine).toBe(5 + leadingLines);
    await error.getByRole('button', { name: 'Go to line ' + reportedLine }).click();
    expect(await page.evaluate(() => ({ cursor: eds.xslt.getPosition().lineNumber, markers: monaco.editor.getModelMarkers({ resource: eds.xslt.getModel().uri }).map(marker => marker.startLineNumber) })))
      .toEqual({ cursor: reportedLine, markers: [reportedLine] });
  });
}
