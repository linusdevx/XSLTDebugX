import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(false);
  });
});

for (const mode of ['xslt', 'xpath']) {
  test('Minify XML preserves the other mode: ' + mode, async ({ page }) => {
    await page.evaluate(() => {
      xmlModelXslt.setValue('<mapping>\n  <item>1</item>\n</mapping>');
      xmlModelXpath.setValue('<query>\n  <item>2</item>\n</query>');
    });
    if (mode === 'xpath') {
      await page.locator('#modeBtnXpath').click();
      await page.waitForFunction(() => !modeSwitchPending && eds.xml.getModel() === xmlModelXpath);
    }
    const before = await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() }));
    await page.evaluate(() => eds.xml.focus());
    await page.keyboard.press('F1');
    await page.getByRole('combobox', { name: 'input', exact: true }).fill('>Minify XML');
    await expect(page.locator('.quick-input-widget .monaco-list-row.focused')).toContainText('Minify XML');
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => eds.xml.getValue())).toBe(before[mode].replace(/>\s+</g, '><'));
    const after = await page.evaluate(() => ({ xslt: xmlModelXslt.getValue(), xpath: xmlModelXpath.getValue() }));
    const other = mode === 'xslt' ? 'xpath' : 'xslt';
    expect(after[mode]).toBe(before[mode].replace(/>\s+</g, '><'));
    expect(after[other]).toBe(before[other]);
  });
}

test('console child buttons work with keyboard without collapsing the panel', async ({ page }) => {
  await page.evaluate(() => { clearConsole(); setConsoleState('normal'); clog('warning alpha', 'warn'); clog('info alpha', 'info'); });
  const warning = page.getByRole('button', { name: 'Warnings only', exact: true });
  await warning.focus();
  await warning.press('Enter');
  await expect(warning).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => consoleState)).toBe('normal');
  const search = page.locator('#consolePanel').getByRole('button', { name: 'Search', exact: true });
  await search.focus();
  await search.press('Space');
  await expect(page.locator('#consoleSearch')).toBeVisible();
  await page.locator('#consoleSearch').fill('alpha');
  await page.locator('#consoleSearch').press('Space');
  await expect(page.locator('#consoleSearch')).toHaveValue('alpha ');
  expect(await page.evaluate(() => consoleState)).toBe('normal');
  const bar = page.getByRole('button', { name: 'Toggle console', exact: true });
  await bar.press('Enter');
  expect(await page.evaluate(() => consoleState)).toBe('minimized');
  await bar.press('Space');
  expect(await page.evaluate(() => consoleState)).toBe('normal');
});

test('header and property child buttons add rows with keyboard', async ({ page }) => {
  for (const [panel, label, rows] of [['hdrPanel', 'Add header row', 'hdrRows'], ['propPanel', 'Add property row', 'propRows']]) {
    const count = await page.locator('#' + rows + ' .kv-row').count();
    const add = page.getByRole('button', { name: label, exact: true });
    await add.focus();
    await add.press('Enter');
    await expect(page.locator('#' + rows + ' .kv-row')).toHaveCount(count + 1);
    await expect(page.locator('#' + panel)).not.toHaveClass(/collapsed/);
  }
});

test('console filters, visible-only copy, and Clear use real log lines', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(() => { clearConsole(); clog('alpha warning', 'warn'); clog('beta warning', 'warn'); clog('alpha info', 'info'); });
  await page.getByRole('button', { name: 'Warnings only', exact: true }).click();
  await page.locator('#consolePanel').getByRole('button', { name: 'Search', exact: true }).click();
  await page.locator('#consoleSearch').fill('alpha');
  await expect(page.locator('#consoleBody .log-line:visible .msg')).toHaveText(['alpha warning']);
  await page.getByRole('button', { name: 'Copy console output', exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('alpha warning');
  expect(copied).not.toContain('beta');
  expect(copied).not.toContain('alpha info');
  await page.getByRole('button', { name: 'Clear console', exact: true }).click();
  await expect(page.locator('#consoleBody .log-line')).toHaveCount(0);
  await expect(page.locator('#consoleSearch')).toHaveValue('');
});

for (const [method, text, language, extension] of [['xml', '<result>42</result>', 'xml', 'xml'], ['text', '{"answer":42}', 'json', 'json'], ['text', 'Answer: 42', 'plaintext', 'txt']]) {
  test('output detects and downloads ' + extension + ' content', async ({ page }) => {
    await page.evaluate(({ method, text }) => {
      setRuntimeProfile('standard');
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:output method="' + method + '" omit-xml-declaration="yes"/><xsl:template match="/">' + (method === 'xml' ? text : '<xsl:text>' + text + '</xsl:text>') + '</xsl:template></xsl:stylesheet>');
    }, { method, text });
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    expect(await page.evaluate(() => eds.out.getModel().getLanguageId())).toBe(language);
    const output = await page.evaluate(() => eds.out.getValue());
    if (language === 'json') expect(JSON.parse(output)).toEqual(JSON.parse(text));
    else expect(output.trim()).toBe(text);
    const downloaded = page.waitForEvent('download');
    await page.locator('#outDownloadBtn').click();
    const download = await downloaded;
    expect(download.suggestedFilename()).toMatch(new RegExp('\\.' + extension + '$'));
    expect((await readFile(await download.path(), 'utf8')).trim()).toBe(output.trim());
    await page.getByRole('button', { name: 'Clear output', exact: true }).click();
    expect(await page.evaluate(() => eds.out.getValue())).toBe('');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    expect(await page.evaluate(() => eds.out.getValue())).toBe(output);
  });
}

test('named work survives reload and exports through Settings', async ({ page }) => {
  await page.evaluate(() => {
    setRuntimeProfile('standard');
    eds.xml.setValue('<order><id>42</id></order>');
    eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
  });
  await page.locator('#saveNamedSessionBtn').click();
  await page.locator('#explorerActionInput').fill('Complete workflow');
  await page.locator('#explorerActionConfirm').click();
  await expect(page.locator('#currentItemTitle')).toHaveText('Complete workflow');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await expect(page.locator('#currentItemTitle')).toHaveText('Complete workflow');
  expect(await page.evaluate(() => eds.xml.getValue())).toContain('<id>42</id>');
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<id>42</id>');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const casePromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export case', exact: true }).click();
  const caseFile = JSON.parse(await readFile(await (await casePromise).path(), 'utf8'));
  expect(caseFile.format).toBe('xsltdebugx-case');
  expect(caseFile.source.xml).toContain('<id>42</id>');
  const zipPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Backup', exact: true }).click();
  const files = unzipSync(await readFile(await (await zipPromise).path()));
  expect(files['xsltdebugx-backup.json']).toBeTruthy();
  const records = Object.entries(files).filter(([name]) => name.startsWith('sessions/')).map(([, bytes]) => JSON.parse(strFromU8(bytes)));
  expect(records.some(record => record.title === 'Complete workflow' && record.source.xml.includes('<id>42</id>'))).toBe(true);
});

test('XPath history restores the draft and editor copy command preserves the query', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(() => eds.xml.setValue('<orders>\n  <order>1</order>\n  <order>2</order>\n</orders>'));
  const input = page.locator('#xpathInput');
  for (const query of ['//order', 'count(//order)']) {
    await input.fill(query);
    await page.locator('#runBtn').click();
    await expect(page.locator('#xpathResultsBody')).not.toBeEmpty();
    if (query === '//order') {
      await expect(page.locator('#xpathMatchCount')).toHaveText('2 matches');
      await expect(page.locator('#xmlEd .xf-xpath-match-inline').first()).toBeVisible();
    }
  }
  await input.fill('draft expression');
  await input.press('ArrowUp');
  await expect(input).toHaveValue('count(//order)');
  await input.press('ArrowUp');
  await expect(input).toHaveValue('//order');
  await input.press('ArrowDown');
  await input.press('ArrowDown');
  await expect(input).toHaveValue('draft expression');
  const results = await page.locator('#xpathResultsBody').textContent();
  await page.evaluate(() => { eds.xml.setPosition({ lineNumber: 3, column: 5 }); eds.xml.focus(); });
  await page.keyboard.press('F1');
  await page.getByRole('combobox', { name: 'input', exact: true }).fill('>Copy XPath — Exact');
  await expect(page.locator('.quick-input-widget .monaco-list-row.focused')).toContainText('Copy XPath');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('/order[2]');
  await expect(input).toHaveValue('draft expression');
  expect(await page.locator('#xpathResultsBody').textContent()).toBe(results);
});

test('malformed XML reports a real validation error and can recover', async ({ page }) => {
  await page.evaluate(() => { clearConsole(); eds.xml.setValue('<broken>'); });
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Validation failed');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).not.toHaveCount(0);
  await page.evaluate(() => eds.xml.setValue('<recovered/>'));
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
  expect(await page.evaluate(() => eds.out.getValue())).toContain('<recovered');
});

test('an example hint containing an em dash runs its complete XPath expression', async ({ page }) => {
  await page.evaluate(() => loadExample('xpathNavigation'));
  await expect(page.locator('#xpathMatchCount')).toHaveText('3 matches');
  await page.locator('.xpath-hints-toggle').click();
  const expression = "concat(//Header/OrderId, ' — ', //Header/Customer)";
  await page.getByRole('button', { name: expression, exact: true }).click();
  await expect(page.locator('#xpathInput')).toHaveValue(expression);
  await expect(page.locator('#xpathResultsBody')).toContainText(' — ');
  await expect(page.locator('#consoleBody .log-line[data-type="error"]')).toHaveCount(0);
});
