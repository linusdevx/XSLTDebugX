import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await page.evaluate(async () => { await window.initialSessionRestore; toggleExplorer(false); });
});

test('Explorer tracks the current saved session through selection and language changes', async ({ page }) => {
  const ids = await page.evaluate(async () => {
    const source = sessionController.serializeDrafts().xslt.source;
    const first = await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'First mapping', source });
    const second = await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Second mapping', source });
    await sessionController.restoreSession(first);
    toggleExplorer(true);
    await refreshExplorer();
    return { first: first.id, second: second.id };
  });
  await expect(page.locator(`.explorer-row[data-session-id="${ids.first}"]`)).toHaveAttribute('aria-current', 'true');
  await page.locator(`.explorer-row[data-session-id="${ids.second}"]`).click();
  await expect(page.locator('#currentItemTitle')).toHaveText('Second mapping');
  await expect(page.locator('#explorerList .explorer-row[aria-current="true"]')).toHaveAttribute('data-session-id', ids.second);
  await page.locator('#modeBtnXpath').click();
  await expect(page.locator('#explorerList .explorer-row[aria-current="true"]')).toHaveCount(0);
  await page.locator('#modeBtnXslt').click();
  await expect(page.locator('#explorerList .explorer-row[aria-current="true"]')).toHaveAttribute('data-session-id', ids.second);
  await page.locator('#explorerToggle').click();
  await expect(page.locator('#explorerToggle')).toHaveAttribute('aria-expanded', 'false');
});

test('conflict copy includes edits made after the failed save', async ({ page }) => {
  await page.evaluate(async () => {
    const record = await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Conflict source', source: sessionController.serializeDrafts().xslt.source });
    await sessionController.restoreSession(record);
    await workspaceStore.updateSession(record.id, record.revision, { source: { ...record.source, xml: '<remote/>' } });
    eds.xml.setValue('<failed-snapshot/>');
  });
  await expect(page.locator('#sessionConflictBackdrop')).toHaveClass(/open/);
  await page.getByRole('button', { name: 'Close conflict dialog', exact: true }).click();
  await page.evaluate(() => {
    eds.xml.setValue('<newer-edits/>');
    sessionController.sourceMetadata.xslt.runOptions = { custom: 'latest metadata' };
    // Hold the ordinary debounce open while choosing conflict recovery.
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(saveState, 60000);
    openSessionConflictDialog();
  });
  await page.locator('#sessionConflictCopyTitle').fill('Latest recovery');
  await page.getByRole('button', { name: 'Save as copy', exact: true }).click();
  await expect(page.locator('#currentItemTitle')).toHaveText('Latest recovery');
  const copies = await page.evaluate(() => workspaceStore.listSessions());
  expect(copies.find(record => record.title === 'Conflict source').source.xml).toBe('<remote/>');
  expect(copies.find(record => record.title === 'Latest recovery').source.xml).toBe('<newer-edits/>');
  expect(copies.find(record => record.title === 'Latest recovery').source.runOptions).toEqual({ custom: 'latest metadata' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof eds !== 'undefined' && eds.xml && saxonReady);
  await expect(page.locator('#currentItemTitle')).toHaveText('Latest recovery');
  expect(await page.evaluate(() => eds.xml.getValue())).toBe('<newer-edits/>');
});

test('Clear finishes on its initiating mode before a queued mode switch', async ({ page }) => {
  await page.evaluate(async () => {
    await workspaceStore.putDraft({ id: 'draft-xslt', type: 'xslt', source: { xml: '<xslt-work/>', xslt: EXAMPLES.identityTransform.xslt, headers: [], properties: [] } });
    await workspaceStore.putDraft({ id: 'draft-xpath', type: 'xpath', source: { xml: '<xpath-work/>', expression: '//xpath-work' } });
    sessionController.saveChain = new Promise(resolve => { window.__releaseClearSave = resolve; });
    clearSavedState();
  });
  await page.locator('#modeBtnXpath').click();
  await page.evaluate(() => window.__releaseClearSave());
  await expect.poll(() => page.evaluate(() => modeManager.mode)).toBe('XPATH');
  const drafts = await page.evaluate(async () => ({ xslt: await workspaceStore.getDraft('draft-xslt'), xpath: await workspaceStore.getDraft('draft-xpath') }));
  expect(drafts.xslt).toBeNull();
  expect(drafts.xpath.source.xml).toBe('<xpath-work/>');
});

test('named Clear uses the revision committed by an earlier queued save', async ({ page }) => {
  const stored = await page.evaluate(async () => {
    const record = await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Clear named work', source: sessionController.serializeDrafts().xslt.source });
    await sessionController.restoreSession(record);
    eds.xml.setValue('<before-clear/>');
    void flushPendingSave();
    clearSavedState();
    await sessionController.saveChain;
    return { record: await workspaceStore.getSession(record.id), expected: EXAMPLES.identityTransform.xml };
  });
  expect(stored.record.source.xml).toBe(stored.expected);
  expect(stored.record.revision).toBe(3);
  await expect(page.locator('#savedIndicatorText')).toHaveText('Saved locally');
});

test('a slower earlier backup cannot replace the latest selected file', async ({ page }) => {
  await page.evaluate(async () => {
    const source = sessionController.serializeDrafts().xslt.source;
    await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'First archive item', source });
    const first = await createWorkspaceBackupBlob();
    const firstBytes = await first.arrayBuffer();
    await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Second archive item', source });
    const latest = await createWorkspaceBackupBlob();
    window.__earlyBackup = prepareWorkspaceBackupImport({ size: first.size, arrayBuffer: () => new Promise(resolve => { window.__releaseBackup = () => resolve(firstBytes); }) });
    await prepareWorkspaceBackupImport(latest);
    window.__releaseBackup();
    await window.__earlyBackup;
  });
  await expect(page.locator('#backupImportSummary')).toContainText('2 saved items');
  await page.getByRole('button', { name: 'Import as copies', exact: true }).click();
  await expect.poll(() => page.evaluate(async () => (await workspaceStore.listSessions()).length)).toBe(4);
});

test('closing backup preview prevents a pending validation from reopening it', async ({ page }) => {
  await page.evaluate(async () => {
    const archive = await createWorkspaceBackupBlob();
    const bytes = await archive.arrayBuffer();
    await prepareWorkspaceBackupImport(archive);
    window.__closingBackup = prepareWorkspaceBackupImport({ size: archive.size, arrayBuffer: () => new Promise(resolve => { window.__finishClosedBackup = () => resolve(bytes); }) });
  });
  await page.locator('#backupImportCancelBtn').click();
  await page.evaluate(async () => { window.__finishClosedBackup(); await window.__closingBackup; });
  await expect(page.locator('#backupImportBackdrop')).not.toHaveClass(/open/);
  expect(await page.evaluate(() => pendingBackupImport)).toBeNull();
});

test('moving a folder accounts for descendants and preserves backup round-trip', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const chain = [];
    for (let depth = 0; depth < 19; depth++) chain.push(await workspaceStore.createFolder({ workspaceId: 'workspace-default', parentFolderId: chain.at(-1)?.id || null, name: 'Level ' + (depth + 1) }));
    const subtree = await workspaceStore.createFolder({ workspaceId: 'workspace-default', parentFolderId: null, name: 'Moved subtree' });
    await workspaceStore.createFolder({ workspaceId: 'workspace-default', parentFolderId: subtree.id, name: 'Child' });
    let failure;
    try { await workspaceStore.updateFolder(subtree.id, subtree.revision, { parentFolderId: chain[18].id }); }
    catch (error) { failure = error.code; }
    const afterRejection = (await workspaceStore.listFolders('workspace-default')).find(folder => folder.id === subtree.id);
    await workspaceStore.updateFolder(subtree.id, subtree.revision, { parentFolderId: chain[17].id });
    const backup = await validateWorkspaceBackup(await (await createWorkspaceBackupBlob()).arrayBuffer());
    return { failure, afterRejection: afterRejection.parentFolderId, restoredFolders: backup.model.folders.length };
  });
  expect(result).toEqual({ failure: 'VALIDATION', afterRejection: null, restoredFolders: 21 });
});

test('Explorer child buttons and menu keys do not activate their parent rows', async ({ page }) => {
  await page.evaluate(async () => {
    await workspaceStore.createSession({ type: 'xslt', workspaceId: 'workspace-default', title: 'Keyboard mapping', source: sessionController.serializeDrafts().xslt.source });
    await workspaceStore.createFolder({ workspaceId: 'workspace-default', parentFolderId: null, name: 'Keyboard folder' });
    toggleExplorer(true);
    await refreshExplorer();
  });
  const row = page.locator('.explorer-row').filter({ hasText: 'Keyboard mapping' });
  await row.getByRole('button', { name: 'Add favorite', exact: true }).press('Enter');
  await expect(row.getByRole('button', { name: 'Remove favorite', exact: true })).toBeVisible();
  await expect(page.locator('#currentItemTitle')).toHaveText('Quick Playground');
  await row.getByRole('button', { name: 'More actions', exact: true }).press('Enter');
  const menu = row.locator('.explorer-row-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Rename', exact: true }).press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Duplicate', exact: true })).toBeFocused();
  await menu.getByRole('menuitem', { name: 'Duplicate', exact: true }).press('Escape');
  const folder = page.getByRole('button', { name: 'Folder Keyboard folder', exact: true });
  await folder.getByRole('button', { name: 'More actions', exact: true }).press('Space');
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
  await expect(folder.locator('.explorer-row-menu')).toBeVisible();
  await folder.getByRole('menuitem', { name: 'Rename', exact: true }).press('Enter');
  await expect(page.locator('#explorerActionBackdrop')).toHaveClass(/open/);
  await expect(folder).toHaveAttribute('aria-expanded', 'true');
});
