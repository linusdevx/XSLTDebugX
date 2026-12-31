import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => {
    await window.initialSessionRestore;
    toggleExplorer(false);
    setRuntimeProfile('standard');
    eds.xml.setValue('<previous/>');
    eds.xslt.setValue(EXAMPLES.identityTransform.xslt);
    window.Worker = class {
      constructor() { window.pendingReviewWorker = this; }
      postMessage() {}
      terminate() { this.terminated = true; }
    };
  });
  await page.locator('#runBtn').click();
  await expect(page.locator('#cancelTransformBtn')).toBeVisible();
});

for (const ingress of ['shared link', 'saved shared copy', 'XML file']) {
  test('opening a ' + ingress + ' cancels the previous session run', async ({ page }) => {
    if (ingress !== 'XML file') {
      await page.evaluate(async ingress => {
        window._pendingShareData = validateSharePayload({
          xml: '<incoming/>', xslt: EXAMPLES.identityTransform.xslt, runtimeProfile: 'standard',
        });
        if (ingress === 'saved shared copy') {
          document.getElementById('incomingShareTitleInput').value = 'Incoming run isolation';
          await saveSharedCopy();
        } else await openSharedTemporarily();
      }, ingress);
    } else {
      await page.locator('#uploadXml').setInputFiles({
        name: 'incoming.xml', mimeType: 'application/xml', buffer: Buffer.from('<incoming/>'),
      });
    }
    await expect.poll(() => page.evaluate(() => eds.xml.getValue())).toBe('<incoming/>');
    expect(await page.evaluate(() => Boolean(window.pendingReviewWorker.terminated))).toBe(true);
    expect(await page.evaluate(() => activeTransform)).toBeNull();
    await expect(page.locator('#runBtn')).toBeEnabled();
    expect(await page.evaluate(() => eds.out.getValue())).toBe('');
    await expect(page.locator('#outputRunStatus')).toBeHidden();
  });
}
