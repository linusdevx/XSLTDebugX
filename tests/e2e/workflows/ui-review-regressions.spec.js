import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

test('a burst of notifications keeps the newest four without blocking the app', async ({ page }) => {
  const messages = await page.evaluate(() => {
    for (let index = 0; index < 8; index++) showToast('Review notification ' + index, { duration: 10000 });
    return [...document.querySelectorAll('#toastRegion .toast-message')].map(element => element.textContent);
  });
  expect(messages).toEqual([4, 5, 6, 7].map(index => 'Review notification ' + index));
  await page.locator('#modeBtnXpath').click();
  await expect(page.locator('#xpathInput')).toBeVisible();
});

test('a storage-blocked notification stays visible until dismissed', async ({ page }) => {
  await page.evaluate(() => window.dispatchEvent(new Event('workspace-storage-blocked')));
  const notice = page.locator('#toastRegion .toast').filter({ hasText: 'Storage upgrade blocked' });
  await expect(notice).toBeVisible();
  await page.waitForTimeout(400);
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Dismiss', exact: true }).click();
  await expect(notice).toHaveCount(0);
});

for (const named of [false, true]) {
  test('XPath clear and history navigation autosave the ' + (named ? 'named query' : 'playground draft'), async ({ page }) => {
    const id = await page.evaluate(async named => {
      modeManager.setMode('XPATH');
      const source = { xml: '<root/>', expression: '//root' };
      let id = 'draft-xpath';
      if (named) {
        const record = await workspaceStore.createSession({ type: 'xpath', workspaceId: 'workspace-default', title: 'Autosave review', source });
        await sessionController.restoreSession(record);
        id = record.id;
      } else {
        await workspaceStore.putDraft({ id, type: 'xpath', source });
        await sessionController.restoreModeDraft('xpath');
      }
      await flushPendingSave();
      _xpathHistory.length = 0;
      _xpathHistory.push('count(//root)');
      return id;
    }, named);
    const savedExpression = () => page.evaluate(async ({ named, id }) => {
      const record = named ? await workspaceStore.getSession(id) : await workspaceStore.getDraft(id);
      return record.source.expression;
    }, { named, id });
    await page.getByRole('button', { name: 'Clear XPath expression', exact: true }).click();
    await expect(page.locator('#xpathInput')).toHaveValue('');
    await expect.poll(savedExpression).toBe('');
    await page.getByRole('button', { name: 'Previous expression (↑)', exact: true }).click();
    await expect(page.locator('#xpathInput')).toHaveValue('count(//root)');
    await expect.poll(savedExpression).toBe('count(//root)');
    await page.getByRole('button', { name: 'Next expression (↓)', exact: true }).click();
    await expect(page.locator('#xpathInput')).toHaveValue('');
    await expect.poll(savedExpression).toBe('');
  });
}
