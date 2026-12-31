// Shared UI state for execution, output freshness, and XPath namespaces.
let activeTransform = null;
let editorFontSize = 14;
let transformTimeLimitMs = 60000;
let outputRun = { completed: false, stale: false, stamp: '', elapsed: '', failure: '' };

function setEditorFontSize(size, save = true) {
  editorFontSize = [12, 13, 14, 16, 18].includes(Number(size)) ? Number(size) : 14;
  for (const editor of Object.values(eds)) editor?.updateOptions({ fontSize: editorFontSize });
  const select = document.getElementById('settingsEditorFontSize');
  if (select) select.value = String(editorFontSize);
  if (save) void workspaceStore.setSetting('editorFontSize', editorFontSize).catch(error => logError('Could not save editor size', error));
}
function setExecutionTimeLimit(seconds, save = true) {
  const value = [30, 60, 120].includes(Number(seconds)) ? Number(seconds) : 60;
  transformTimeLimitMs = value * 1000;
  const select = document.getElementById('settingsExecutionLimit');
  if (select) select.value = String(value);
  if (save) void workspaceStore.setSetting('executionTimeLimit', value).catch(error => logError('Could not save execution limit', error));
}
async function restoreEditorPreferences() {
  const [size, limit] = await Promise.all([
    workspaceStore.getSetting('editorFontSize', 14).catch(() => 14),
    workspaceStore.getSetting('executionTimeLimit', 60).catch(() => 60),
  ]);
  setEditorFontSize(size, false);
  setExecutionTimeLimit(limit, false);
}

function executeTransform(payload) {
  return new Promise((resolve, reject) => {
    let worker;
    try { worker = new Worker('lib/execution-worker.js'); }
    catch (error) { reject(error); return; }
    const cancel = document.getElementById('cancelTransformBtn');
    const limit = transformTimeLimitMs;
    const timeout = setTimeout(() => stop(new Error('Transform exceeded ' + limit / 1000 + ' seconds. Change the time limit in Settings or simplify the stylesheet.')), limit);
    const cleanup = () => {
      clearTimeout(timeout);
      worker.terminate();
      if (activeTransform?.worker === worker) activeTransform = null;
      if (cancel) cancel.hidden = true;
    };
    const stop = error => { cleanup(); reject(error); };
    activeTransform = { worker, stop };
    if (cancel) cancel.hidden = false;
    worker.onmessage = ({ data }) => {
      if ('message' in data) { clog('xsl:message → ' + data.message, 'warn'); return; }
      cleanup();
      if (data.error) reject(Object.assign(new Error(data.error.message), data.error));
      else resolve(data);
    };
    worker.onerror = event => stop(new Error(event.message || 'Execution worker could not start. Reload and try again.'));
    worker.onmessageerror = () => stop(new Error('Execution worker returned an unreadable result.'));
    worker.postMessage(payload);
  });
}

function cancelTransform(silent = false) {
  activeTransform?.stop(Object.assign(new Error('Transform cancelled'), { name: 'AbortError', silent }));
}

function renderOutputRunState() {
  const el = document.getElementById('outputRunStatus');
  if (!el) return;
  el.hidden = !outputRun.completed && !outputRun.failure && !outputRun.running;
  el.classList.toggle('stale', outputRun.stale || Boolean(outputRun.failure));
  const previous = outputRun.completed ? ' · Previous result: ' + outputRun.stamp : '';
  el.textContent = outputRun.running ? 'Running…' + previous
    : outputRun.failure ? outputRun.failure + previous
    : outputRun.stale ? 'Inputs changed — run again · Last run ' + outputRun.stamp
    : 'Completed ' + outputRun.stamp + ' · ' + outputRun.elapsed + ' ms';
}

function beginOutputRun() { outputRun.failure = ''; outputRun.running = true; renderOutputRunState(); }
function finishOutputRun(elapsed) {
  outputRun = { completed: true, stale: false, stamp: new Date().toLocaleTimeString(), elapsed, failure: '' };
  renderOutputRunState();
}
function finishOutputFailure(message) { outputRun.running = false; outputRun.failure = message; renderOutputRunState(); }
function markOutputStale() { if (outputRun.completed) { outputRun.stale = true; renderOutputRunState(); } }
function resetOutputRunState() {
  outputRun = { completed: false, stale: false, stamp: '', elapsed: '', failure: '' };
  renderOutputRunState();
}

function offerClearUndo(model, before, label) {
  if (!before) return;
  showToast(label + ' cleared', { duration: 8000 });
  const toast = document.getElementById('toastRegion')?.lastElementChild;
  if (!toast) return;
  const button = document.createElement('button');
  button.className = 'settings-action';
  button.textContent = 'Undo';
  button.onclick = () => {
    if (model.isDisposed() || model.getValue() !== '') {
      showToast('Use the editor Undo command to preserve newer edits.', { tone: 'info' });
      return;
    }
    model.undo();
    if (model === eds.out?.getModel()) finishOutputFailure('Restored output — run again');
    toast._dismiss?.();
  };
  toast.insertBefore(button, toast.lastElementChild);
}

function offerSessionUndo(snapshot) {
  const type = modeManager.isXpath ? 'xpath' : 'xslt';
  const id = sessionController.getCurrentSession()?.id;
  const resetSource = JSON.stringify(sessionController.serializeDrafts()[type].source);
  showToast('Current content reset', { duration: 8000 });
  const toast = document.getElementById('toastRegion')?.lastElementChild;
  if (!toast) return;
  const button = document.createElement('button');
  button.className = 'settings-action'; button.textContent = 'Undo';
  button.onclick = () => {
    const currentType = modeManager.isXpath ? 'xpath' : 'xslt';
    if (currentType !== type || sessionController.getCurrentSession()?.id !== id || JSON.stringify(sessionController.serializeDrafts()[type].source) !== resetSource) {
      showToast('Undo is available before editing or switching sessions.', { tone: 'info' });
      return;
    }
    sessionController._applySource(type, snapshot);
    sessionController._clearDerivedState(type);
    scheduleSave();
    toast._dismiss?.();
  };
  toast.insertBefore(button, toast.lastElementChild);
}

const BUILTIN_XPATH_NAMESPACES = Object.freeze({
  xs: 'http://www.w3.org/2001/XMLSchema', fn: 'http://www.w3.org/2005/xpath-functions',
  math: 'http://www.w3.org/2005/xpath-functions/math', map: 'http://www.w3.org/2005/xpath-functions/map',
  array: 'http://www.w3.org/2005/xpath-functions/array', xml: 'http://www.w3.org/XML/1998/namespace',
});
let namespaceRows = [];
function renderXPathNamespaces() {
  namespaceRows = Object.entries(sessionController.sourceMetadata.xpath.namespaces || {}).map(([prefix, uri]) => ({ prefix, uri }));
  renderNamespaceRows();
}
function renderNamespaceRows() {
  const container = document.getElementById('xpathNamespaceRows');
  if (!container) return;
  container.replaceChildren();
  namespaceRows.forEach((row, index) => {
    const el = document.createElement('div');
    el.className = 'namespace-row';
    ['prefix', 'uri'].forEach(field => {
      const input = document.createElement('input');
      input.value = row[field];
      input.placeholder = field === 'prefix' ? 'Prefix' : 'Namespace URI';
      input.setAttribute('aria-label', field === 'prefix' ? 'Namespace prefix' : 'Namespace URI');
      input.oninput = () => { row[field] = input.value; commitNamespaceRows(); };
      el.appendChild(input);
    });
    const remove = document.createElement('button');
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remove namespace');
    remove.onclick = () => { namespaceRows.splice(index, 1); commitNamespaceRows(); renderNamespaceRows(); };
    el.appendChild(remove);
    container.appendChild(el);
  });
  document.getElementById('xpathNamespaceCount').textContent = namespaceRows.length;
}
function commitNamespaceRows() {
  const namespaces = Object.create(null);
  let error = '';
  for (const row of namespaceRows) {
    const prefix = row.prefix.trim(), uri = row.uri.trim();
    if (!prefix && !uri) continue;
    if (!isValidNCName(prefix) || !uri) { error = 'Enter a valid prefix and namespace URI for each row.'; break; }
    if (prefix === 'xmlns' || (BUILTIN_XPATH_NAMESPACES[prefix] && BUILTIN_XPATH_NAMESPACES[prefix] !== uri)) { error = 'Built-in namespace prefixes cannot be rebound.'; break; }
    if (Object.hasOwn(namespaces, prefix)) { error = 'Duplicate prefix: ' + prefix; break; }
    namespaces[prefix] = uri;
  }
  const el = document.getElementById('xpathNamespaceError');
  el.textContent = error; el.hidden = !error;
  if (error) return false;
  sessionController.sourceMetadata.xpath.namespaces = { ...namespaces };
  clearXPathResults();
  scheduleSave();
  return true;
}
function getXPathNamespaces() {
  if (!commitNamespaceRows()) throw new Error(document.getElementById('xpathNamespaceError').textContent);
  return { ...BUILTIN_XPATH_NAMESPACES, ...sessionController.sourceMetadata.xpath.namespaces };
}
function addXPathNamespace() {
  namespaceRows.push({ prefix: '', uri: '' }); renderNamespaceRows();
  document.getElementById('xpathNamespaceRows')?.lastElementChild?.querySelector('input')?.focus();
}
function detectXPathNamespaces() {
  const doc = new DOMParser().parseFromString(eds.xml.getValue(), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) { showToast('Fix XML errors before detecting namespaces.', { tone: 'warning' }); return; }
  const known = new Map(namespaceRows.filter(row => row.prefix.trim()).map(row => [row.prefix.trim(), row.uri.trim()]));
  const bindings = new Map();
  for (const element of doc.getElementsByTagName('*')) {
    for (const attr of element.attributes) {
      if (attr.name !== 'xmlns' && !attr.name.startsWith('xmlns:')) continue;
      if (!attr.value) continue;
      let prefix = attr.name === 'xmlns' ? 'ns' : attr.localName;
      if (BUILTIN_XPATH_NAMESPACES[prefix]) continue;
      const original = prefix;
      let suffix = 2;
      while ((known.has(prefix) && known.get(prefix) !== attr.value) || (bindings.has(prefix) && bindings.get(prefix) !== attr.value)) prefix = original + suffix++;
      if (!known.has(prefix)) bindings.set(prefix, attr.value);
    }
  }
  namespaceRows = namespaceRows.filter(row => row.prefix.trim() || row.uri.trim());
  namespaceRows.push(...[...bindings].map(([prefix, uri]) => ({ prefix, uri })));
  commitNamespaceRows(); renderNamespaceRows();
  document.getElementById('xpathNamespaces').open = true;
}

function exampleDifficulty(ex) {
  return ex.difficulty || (ex.cat === 'advanced' || ex.cat === 'cpi' ? 'Advanced' : ex.cat === 'transform' ? 'Beginner' : 'Intermediate');
}
function exampleOutputSummary(ex) {
  if (ex.expectedOutput) return ex.expectedOutput;
  if (ex.xpathExpr) return 'Matched nodes or values';
  const method = ex.xslt?.match(/<xsl:output[^>]*method=["']([^"']+)/)?.[1];
  return method === 'text' ? 'Text output' : method === 'json' ? 'JSON output' : 'XML output';
}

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

function togglePanelSearch(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.hidden = !input.hidden;
  if (!input.hidden) input.focus();
  else { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
}

document.addEventListener('DOMContentLoaded', () => {
  renderXPathNamespaces();
  const namespaces = document.getElementById('xpathNamespaces');
  if (namespaces) namespaces.ontoggle = () => { if (namespaces.open && !namespaceRows.length) detectXPathNamespaces(); };
  const title = document.getElementById('currentItemTitle');
  if (title) new MutationObserver(() => {
    document.getElementById('mobileSessionName').textContent = title.textContent;
    document.getElementById('sessionMenuTrigger').title = title.textContent + ' · Session actions';
  }).observe(title, { childList: true, subtree: true, characterData: true });
  for (const id of ['hdrPanelSearch', 'propPanelSearch', 'outHdrPanelSearch', 'outPropPanelSearch', 'consoleSearch']) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.hidden = true;
    const button = document.createElement('button');
    button.className = 'panel-search-toggle';
    button.type = 'button'; button.textContent = 'Search';
    button.onclick = event => { event.stopPropagation(); togglePanelSearch(id); };
    input.insertAdjacentElement('beforebegin', button);
  }
});
