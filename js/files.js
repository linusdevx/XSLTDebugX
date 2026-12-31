function triggerUpload(pane) {
  const id = pane === 'xml' ? 'uploadXml' : 'uploadXslt';
  const el = document.getElementById(id);
  if (!el) return;
  el.value = ''; // reset so same file can be re-uploaded
  el.click();
}

const USER_TEXT_FILE_MAX_BYTES = 25 * 1024 * 1024;
const fileIngressSequence = { xml: 0, xslt: 0 };

function captureFileIngress(pane) {
  const model = _getPaneEd(pane)?.getModel();
  return {
    pane, sequence: ++fileIngressSequence[pane], mode: modeManager.mode, model,
    version: model?.getVersionId(), sessionId: sessionController.getCurrentSession()?.id ?? null,
    temporaryTitle: sessionController.getTemporaryTitle(),
  };
}

function isCurrentFileIngress(context) {
  return fileIngressSequence[context.pane] === context.sequence &&
    modeManager.mode === context.mode && _getPaneEd(context.pane)?.getModel() === context.model &&
    context.model?.getVersionId() === context.version &&
    (sessionController.getCurrentSession()?.id ?? null) === context.sessionId &&
    sessionController.getTemporaryTitle() === context.temporaryTitle;
}

function validateUserTextFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size < 0) throw new Error('The selected file is invalid.');
  if (file.size > USER_TEXT_FILE_MAX_BYTES) throw new Error('File exceeds the 25 MiB editor limit.');
}

function reportFileIngressError(file, error) {
  const name = file?.name || 'File';
  clog(`${name} could not be opened: ${error.message}`, 'error');
  if (typeof showCopyToast === 'function') showCopyToast(`${name} could not be opened: ${error.message}`, 3500, 'error');
}

// `verb` lets the caller distinguish "Uploaded" from "Dropped" while keeping routing identical.
async function _applyFileContent(text, file, pane, verb, context = captureFileIngress(pane)) {
  const changed = () => {
    if (isCurrentFileIngress(context)) return false;
    clog(`${file.name} was not opened because the editor changed while the file was loading. Choose the file again to replace current content.`, 'warn');
    return true;
  };
  if (changed()) return;
  try { validateUserTextFile(file); }
  catch (error) { reportFileIngressError(file, error); return; }
  if (typeof text !== 'string' || text.includes('\0')) {
    reportFileIngressError(file, new Error('Only text XML/XSLT files are supported.'));
    return;
  }
  const fileSize = formatFileSize(file.size);
  try {
    await flushPendingSave();
  } catch (error) {
    clog(`Could not save the current item before opening ${file.name}: ${error.message}`, 'error');
    return;
  }
  if (changed()) return;
  if (pane === 'xslt' && modeManager.isXpath) modeManager.setMode('XSLT');
  if (pane === 'xml') {
    const targetModel = modeManager.currentModel;
    if (!targetModel) { clog('Editor not ready — cannot upload file', 'error'); return; }
    sessionController.beginTemporary(
      modeManager.isXpath ? 'xpath' : 'xslt',
      file.name.replace(/\.(xml|xsl|xslt|txt)$/i, '') || file.name,
    );
    _withSuppress(['save', 'validation'], () => targetModel.setValue(text));
  } else if (eds.xslt) {
    sessionController.beginTemporary('xslt', file.name.replace(/\.(xml|xsl|xslt|txt)$/i, '') || file.name);
    _withSuppress(['save', 'validation'], () => eds.xslt.setValue(text));
  } else {
    clog('Editor not ready — cannot upload file', 'error');
    return;
  }
  setSaveIndicator('temporary');
  clog(`${verb}: ${file.name} (${fileSize}) → ${pane.toUpperCase()} pane`, 'success');
}

function handleUpload(event, pane) {
  const file = event.target.files[0];
  if (!file) return;
  try { validateUserTextFile(file); }
  catch (error) {
    event.target.value = '';
    reportFileIngressError(file, error);
    return;
  }
  const reader = new FileReader();
  const context = captureFileIngress(pane);
  reader.onload  = e => { void _applyFileContent(e.target.result, file, pane, 'Uploaded', context); };
  reader.onerror = e => clog(`Failed to read file: ${file.name} (${e.target.error?.name ?? 'unknown error'})`, 'error');
  reader.readAsText(file);
}

function _sessionDownloadName(defaultName) {
  const title = window.sessionController?.getCurrentSession()?.title;
  if (!title) return defaultName;
  const ext = defaultName.split('.').pop() || 'xml';
  const slug = title.trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug ? `${slug}.${ext}` : defaultName;
}

function downloadPane(pane, defaultName) {
  const ed = _getPaneEd(pane);
  const text = ed?.getValue() ?? '';
  if (!text.trim()) { clog(`${pane.toUpperCase()} pane is empty — nothing to download`, 'warn'); return; }
  const filename = _sessionDownloadName(defaultName);
  const ext = filename.split('.').pop() || 'xml';
  const mimeMap = { xml: 'application/xml', xsl: 'application/xml', xslt: 'application/xml', json: 'application/json', txt: 'text/plain' };
  const mime = mimeMap[ext] || 'text/plain';
  const blob = new Blob([text], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Defer for Safari: synchronous revocation can cancel the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  clog(`Downloaded: ${filename}`, 'success');
}

function setupDragDrop(editorWrapId, pane) {
  const el = document.getElementById(editorWrapId);
  if (!el) return;

  _ensureDragResetGuard();

  el.addEventListener('dragover', e => {
    e.preventDefault();
    el.classList.add('drag-over');
  });
  // Monaco's wrapper has many nested children; dragleave fires on every internal
  // boundary. Only clear when the pointer actually leaves the wrapper.
  el.addEventListener('dragleave', e => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('drag-over');
  });
  el.addEventListener('dragend', () => el.classList.remove('drag-over'));
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (pane === 'out') { clog('Cannot drop onto Output pane', 'warn'); return; }
    try { validateUserTextFile(file); }
    catch (error) { reportFileIngressError(file, error); return; }
    const reader = new FileReader();
    const context = captureFileIngress(pane);
    reader.onload  = ev => { void _applyFileContent(ev.target.result, file, pane, 'Dropped', context); };
    reader.onerror = e  => clog(`Failed to read dropped file: ${file.name} (${e.target.error?.name ?? 'unknown error'})`, 'error');
    reader.readAsText(file);
  });
}

// A drag begun outside the editor (OS file drag) that is aborted outside any
// pane never delivers dragend/drop to the pane element, so its .drag-over
// highlight can linger. Clear every pane's highlight once the drag leaves the
// window or ends anywhere. Bound once, document-level, regardless of pane count.
let _dragResetGuardBound = false;
function _ensureDragResetGuard() {
  if (_dragResetGuardBound) return;
  _dragResetGuardBound = true;
  const clearAll = () => document.querySelectorAll('.drag-over')
    .forEach(node => node.classList.remove('drag-over'));
  document.addEventListener('dragend', clearAll);
  document.addEventListener('drop', clearAll);
  // relatedTarget null => pointer left the window entirely.
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) clearAll(); });
}


// Single-case import and export.
function exportCurrentCase() {
  const type = modeManager.isXpath ? 'xpath' : 'xslt';
  const data = { format: 'xsltdebugx-case', version: 1, type, source: sessionController.serializeDrafts()[type].source };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = 'xsltdebugx-' + type + '-case.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function importCurrentCase(file) {
  if (!file) return;
  try {
    if (file.size > 25000000) throw new Error('Case file is too large (maximum 25 MB).');
    const data = JSON.parse(await file.text());
    if (data.format !== 'xsltdebugx-case' || data.version !== 1 || !['xslt', 'xpath'].includes(data.type) || !data.source || typeof data.source !== 'object') throw new Error('Choose an XSLTDebugX case file exported by this app.');
    const source = data.source;
    if (typeof source.xml !== 'string' || (data.type === 'xslt' ? typeof source.xslt !== 'string' : typeof source.expression !== 'string')) throw new Error('Case file has invalid source content.');
    if (source.namespaces && (Array.isArray(source.namespaces) || typeof source.namespaces !== 'object' || Object.entries(source.namespaces).some(([prefix, uri]) => !isValidNCName(prefix) || typeof uri !== 'string'))) throw new Error('Case file has invalid namespace bindings.');
    await flushPendingSave();
    const record = await workspaceStore.createSession({ type: data.type, workspaceId: 'workspace-default', title: 'Imported ' + (data.type === 'xslt' ? 'XSLT mapping' : 'XPath query'), source });
    closeWorkspaceSettings();
    await sessionController.restoreSession(record);
    await refreshExplorer();
    showToast('Case imported as a new saved session');
  } catch (error) {
    showToast(error.message || 'Case import failed', { tone: 'error' });
  } finally {
    const input = document.getElementById('caseImportInput');
    if (input) input.value = '';
  }
}

// Browser API used by the Settings dialog's case import/export controls.
Object.assign(window, { exportCurrentCase, importCurrentCase });
