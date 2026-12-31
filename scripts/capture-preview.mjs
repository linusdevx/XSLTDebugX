// Run against an already-started app: node scripts/capture-preview.mjs [output.png]
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const output = resolve(process.argv[2] || '.test-cache/preview.png');
await mkdir(dirname(output), { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.goto(process.env.BASE_URL || 'http://localhost:8000/', { waitUntil: 'domcontentloaded' });
  await page.locator('#loadingOverlay').waitFor({ state: 'hidden' });
  await page.evaluate(async () => { await window.initialSessionRestore; });
  const closeExplorer = page.getByRole('button', { name: 'Close Explorer', exact: true });
  if (await closeExplorer.isVisible()) await closeExplorer.click();
  await page.getByRole('button', { name: 'Examples', exact: true }).click();
  await page.locator('#exModalSearch').fill('SAP Guide: Headers to Purchase Order');
  await page.locator('.ex-card:visible').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed');
  await page.getByRole('button', { name: 'Format XML', exact: true }).click();
  await page.getByRole('button', { name: 'Format XSLT', exact: true }).click();
  for (const id of ['wrapToggleXml', 'wrapToggleXslt', 'wrapToggleOut']) {
    const button = page.locator('#' + id);
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  }
  await page.getByRole('button', { name: 'Clear console', exact: true }).click();
  await page.locator('#runBtn').click();
  await expect(page.locator('#outputRunStatus')).toContainText('Completed');
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: output });
  console.log('Captured SAP mapping workspace at 1600 × 900: ' + output);
} finally {
  await browser.close();
}
