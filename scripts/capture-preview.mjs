// Run against a started app: node scripts/capture-preview.mjs [output.png] [--cpi|--xpath|--examples]
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const xpath = process.argv.includes('--xpath');
const examples = process.argv.includes('--examples');
const cpi = process.argv.includes('--cpi');
const outputArgument = process.argv.slice(2).find(argument => !argument.startsWith('--'));
const output = resolve(outputArgument || (examples ? '.test-cache/examples-preview.png' : xpath ? '.test-cache/xpath-preview.png' : '.test-cache/preview.png'));
await mkdir(dirname(output), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: examples ? 940 : 1600, height: 900 } });
  await page.goto(process.env.BASE_URL || 'http://localhost:8000/', { waitUntil: 'domcontentloaded' });
  await page.locator('#loadingOverlay').waitFor({ state: 'hidden' });
  await page.evaluate(async () => { await window.initialSessionRestore; });
  const closeExplorer = page.getByRole('button', { name: 'Close Explorer', exact: true });
  if (await closeExplorer.isVisible()) await closeExplorer.click();
  await page.getByRole('button', { name: 'Examples', exact: true }).click();
  if (!examples) {
    await page.locator('#exModalSearch').fill(xpath ? 'Navigation & Predicates' : cpi ? 'CPI Headers & Properties (Complete)' : 'SAP Guide: Headers to Purchase Order');
    await page.locator('.ex-card:visible').click();
    if (xpath) await expect(page.locator('#xpathMatchCount')).toHaveText(/[1-9][0-9]* matches?/);
    else await expect(page.locator('#outputRunStatus')).toContainText('Completed');
    await page.getByRole('button', { name: 'Format XML', exact: true }).click();
    if (!xpath) await page.getByRole('button', { name: 'Format XSLT', exact: true }).click();
    for (const id of xpath ? ['wrapToggleXml'] : ['wrapToggleXml', 'wrapToggleXslt', 'wrapToggleOut']) {
      const button = page.locator('#' + id);
      if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
    }
    await page.getByRole('button', { name: 'Clear console', exact: true }).click();
    await page.locator('#runBtn').click();
    if (xpath) await expect(page.locator('#xpathMatchCount')).toHaveText(/[1-9][0-9]* matches?/);
    else await expect(page.locator('#outputRunStatus')).toContainText('Completed');
  }
  await expect(page.locator('#runBtn')).toBeEnabled();
  await expect(page.locator('#runBtn')).not.toContainText('Running');
  if (cpi && !xpath && !examples) await page.evaluate(() => {
    const line = eds.xslt.getValue().split('\n').findIndex(text => text.includes('cpi:setHeader($exchange')) + 1;
    if (line) eds.xslt.revealLineNearTop(line);
  });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: output });
  console.log('Captured ' + (examples ? 'Example Library at 940 × 900' : xpath ? 'XPath matches at 1600 × 900' : 'SAP mapping at 1600 × 900') + ': ' + output);
} finally {
  await browser.close();
}
