import { test, expect } from '@playwright/test';

test('production app uses accurate metadata, one visible heading and ordered deferred scripts', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveTitle('XSLTDebugX — SAP CPI / Integration Suite XSLT Debugger');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveText('XSLTDebugX');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://xsltdebugx.pages.dev/');
  const schema = await page.locator('script[type="application/ld+json"]').evaluateAll(scripts => scripts.map(script => JSON.parse(script.textContent)));
  expect(schema.map(item => item['@type'])).toEqual(['WebApplication']);
  expect(schema[0].softwareRequirements).toContain('CDNs');
  expect(await page.locator('script[src]:not([async]):not([defer])').count()).toBe(0);
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await expect(page.locator('#runBtn')).toBeEnabled();
});

test('getting-started guide is readable without JavaScript and has canonical sitemap coverage', async ({ browser, request, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(baseURL + '/guide.html');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('#cpi')).toContainText('cpi:setHeader');
    await expect(page.locator('#workspace')).toContainText('IndexedDB');
    await expect(page.locator('#questions')).toContainText('offline reload is not guaranteed');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://xsltdebugx.pages.dev/guide.html');
    await expect(page.getByRole('link', { name: 'Open workspace →', exact: true })).toHaveAttribute('href', '/');
    const sitemap = await request.get('/sitemap.xml');
    expect(await sitemap.text()).toContain('https://xsltdebugx.pages.dev/guide.html');
  } finally { await context.close(); }
});

test('production references complete fingerprinted app, engine and worker assets', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).not.toContain('src="js/');
  const appPath = html.match(/src="(app\.[a-f0-9]{8}\.js)"/)[1];
  const enginePath = html.match(/src="(lib\/SaxonJS2\.[a-f0-9]{8}\.js)"/)[1];
  const archivePath = html.match(/src="(lib\/fflate\.[a-f0-9]{8}\.js)"/)[1];
  for (const path of [appPath, enginePath, archivePath]) expect((await request.get('/' + path)).ok()).toBe(true);
  const app = await (await request.get('/' + appPath)).text();
  const workerPath = app.match(/lib\/execution-worker\.[a-f0-9]{8}\.js/)[0];
  const worker = await request.get('/' + workerPath);
  expect(worker.ok()).toBe(true);
  expect(await worker.text()).toContain(enginePath.slice(4));
  for (const license of ['fflate', 'xmldom']) {
    const response = await request.get('/lib/' + license + '.LICENSE');
    expect(response.ok()).toBe(true);
    const text = await response.text();
    expect(text).toContain('Permission is hereby granted');
    expect(text).toContain('THE SOFTWARE IS PROVIDED');
  }
  const headers = (await (await request.get('/_headers')).text()).replace(/\r\n/g, '\n');
  expect(headers).toContain('/\n  Cache-Control: no-store');
  expect(headers).toContain('/lib/execution-worker.*.js\n  Cache-Control: public, max-age=31536000, immutable');
});
