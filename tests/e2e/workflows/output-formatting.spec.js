import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(false);
    setRuntimeProfile('standard');
    eds.xml.setValue('<source/>');
  });
});

for (const [name, result, expected] of [
  ['element-only content', '<result><item>42</item><item>84</item></result>', '<result>\n  <item>42</item>\n  <item>84</item>\n</result>'],
  ['mixed content', '<result>Hello <b>world</b>!</result>', '<result>Hello <b>world</b>!</result>'],
  ['preserved whitespace', '<result xml:space="preserve"><item/> <item/></result>', '<result xml:space="preserve"><item/> <item/></result>'],
]) {
  test('automatically formats XML output with ' + name, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(result => {
      eds.xslt.setValue('<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:output method="xml" indent="no" omit-xml-declaration="yes"/><xsl:template match="/">' + result + '</xsl:template></xsl:stylesheet>');
    }, result);
    await page.locator('#runBtn').click();
    await expect(page.locator('#outputRunStatus')).toContainText('Completed', { timeout: 20000 });
    expect(await page.evaluate(() => eds.out.getValue())).toBe(expected);
    await page.getByRole('button', { name: 'Copy output', exact: true }).click();
    await expect.poll(() => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'))).toBe(expected);
    const downloaded = page.waitForEvent('download');
    await page.locator('#outDownloadBtn').click();
    expect(await readFile(await (await downloaded).path(), 'utf8')).toBe(expected);
  });
}
