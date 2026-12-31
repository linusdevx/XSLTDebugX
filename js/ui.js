// Workspace preferences and shared editor feedback.
let editorFontSize = 13;

function setEditorFontSize(size, save = true) {
  editorFontSize = [12, 13, 14, 16, 18].includes(Number(size)) ? Number(size) : 13;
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
    workspaceStore.getSetting('editorFontSize', 13).catch(() => 13),
    workspaceStore.getSetting('executionTimeLimit', 60).catch(() => 60),
  ]);
  setEditorFontSize(size, false);
  setExecutionTimeLimit(limit, false);
}

function reinitIcons(container) {
  if (typeof lucide !== 'undefined') {
    lucide.createIcons(container ? { root: container } : undefined);
  }
}

function showCopyToast(message, duration = 1500, type = 'success') {
  showToast(message, { tone: type === 'error' ? 'error' : 'success', duration });
}

const _TOAST_ICONS = {
  success: 'check',
  error:   'circle-alert',
  warning: 'triangle-alert',
  info:    'info',
};
const _TOAST_DURATIONS = { error: 6000, warning: 5000, info: 4000, success: 2500 };

function showToast(message, { tone = 'success', duration, dedupeKey } = {}) {
  let region = document.getElementById('toastRegion');
  if (!region) {
    region = document.createElement('div');
    region.id = 'toastRegion';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'false');
    document.body.appendChild(region);
  }

  const key = dedupeKey || tone + ':' + message;
  const existing = region.querySelector(`[data-dedupe="${CSS.escape(key)}"]`);
  if (existing) existing._dismiss?.();

  while (region.children.length >= 4) {
    const oldest = region.firstElementChild;
    oldest?._dismiss?.();
    // Capacity eviction must finish before adding the next toast. The normal
    // dismiss animation removes its element asynchronously.
    oldest?.remove();
  }

  const ms = duration ?? _TOAST_DURATIONS[tone] ?? 2500;
  const toast = document.createElement('div');
  toast.className = `toast toast-${tone}`;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  toast.dataset.dedupe = key;

  const icon = document.createElement('i');
  icon.setAttribute('data-lucide', _TOAST_ICONS[tone] ?? 'info');
  icon.setAttribute('width', '14');
  icon.setAttribute('height', '14');
  icon.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'toast-message';
  text.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss');
  closeBtn.innerHTML = '<i data-lucide="x" width="12" height="12" aria-hidden="true"></i>';

  toast.append(icon, text, closeBtn);
  region.appendChild(toast);
  reinitIcons(toast);

  let dismissed = false;
  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 300);
  }
  toast._dismiss = dismiss;
  closeBtn.addEventListener('click', dismiss);

  setTimeout(() => toast.classList.add('toast-in'), 10);
  const timer = ms > 0 ? setTimeout(dismiss, ms) : null;
  closeBtn.addEventListener('click', () => clearTimeout(timer));
}

const customWorkspaceViews = { xslt: false, xpath: false };
function markWorkspaceViewCustom() {
  customWorkspaceViews[modeManager.isXpath ? 'xpath' : 'xslt'] = true;
  syncWorkspaceViewButtons();
}

function toggleSideCol(side) {
  const col = document.getElementById(side === 'left' ? 'colLeft' : 'colRight');
  if (!col) return;
  col.classList.toggle('collapsed');
  markWorkspaceViewCustom();
  if (typeof updatePaneSplitters === 'function') updatePaneSplitters();
  if (typeof restorePaneLayout === 'function') void restorePaneLayout();
  _layoutAfterTransition(col, 400);
}

let consoleState = 'normal';
let consoleErrCount = 0;
let consoleHeight = 160;
const CONSOLE_MIN_H = 80;
const CONSOLE_MAX_VH = 0.7;
let consoleLayoutFrame = null;

function setConsoleState(state) {
  const panel = document.getElementById('consolePanel');
  if (!panel) return;
  panel.classList.toggle('minimized', state === 'minimized');
  consoleState = state;

  // Relayout during the transition; a new toggle cancels the previous loop.
  if (consoleLayoutFrame !== null) cancelAnimationFrame(consoleLayoutFrame);
  const start = performance.now();
  const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180;
  function pump(now) {
    eds.xml?.layout();
    eds.xslt?.layout();
    eds.out?.layout();
    consoleLayoutFrame = now - start < duration ? requestAnimationFrame(pump) : null;
  }
  consoleLayoutFrame = requestAnimationFrame(pump);
}

function setConsoleHeight(px) {
  const max = Math.max(CONSOLE_MIN_H, Math.floor(window.innerHeight * CONSOLE_MAX_VH));
  consoleHeight = Math.max(CONSOLE_MIN_H, Math.min(max, px));
  const panel = document.getElementById('consolePanel');
  if (panel) panel.style.height = consoleHeight + 'px';
}

function startConsoleResize(e) {
  e.preventDefault();
  const panel = document.getElementById('consolePanel');
  if (!panel || panel.classList.contains('minimized')) return;

  const startY = e.clientY;
  const startH = panel.getBoundingClientRect().height;
  panel.classList.add('dragging');
  e.target.setPointerCapture?.(e.pointerId);

  function relayoutEditors() {
    [eds.xml, eds.xslt, eds.out].forEach(ed => {
      if (!ed) return;
      // Capture the bottom-visible line and whether the user was at doc bottom
      // BEFORE layout shrinks the editor.
      const ranges = ed.getVisibleRanges?.();
      let oldBottomLine = null;
      let wasAtDocBottom = false;
      if (ranges && ranges.length) {
        oldBottomLine = ranges[ranges.length - 1].endLineNumber;
        const lineCount = ed.getModel?.()?.getLineCount?.() ?? 0;
        wasAtDocBottom = oldBottomLine >= lineCount - 1;
      }
      ed.layout();
      // Pin the previously-bottom line to the new bottom so shrinking doesn't
      // push the user's last-visible line out of view.
      if (oldBottomLine != null && typeof monaco !== 'undefined') {
        const targetLine = wasAtDocBottom ? ed.getModel().getLineCount() : oldBottomLine;
        const range = new monaco.Range(targetLine, 1, targetLine, 1);
        ed.revealRange(range, 1, 4); // Immediate, BottomOfScrollableViewport
      }
    });
  }

  let resizeFrame = null;
  let pendingHeight = startH;
  function applyResize() {
    resizeFrame = null;
    setConsoleHeight(pendingHeight);
    relayoutEditors();
  }
  function onMove(ev) {
    // Drag UP grows the console — invert the delta. Coalesce pointer events
    // into one layout per animation frame.
    pendingHeight = startH - (ev.clientY - startY);
    if (resizeFrame === null) resizeFrame = requestAnimationFrame(applyResize);
  }
  function onUp(ev) {
    if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
    if (ev.type === 'pointercancel') pendingHeight = startH;
    applyResize();
    panel.classList.remove('dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    if (ev.type !== 'pointercancel') void workspaceStore?.setSetting('consoleHeight', consoleHeight).catch(error => logError('Could not save console height', error));
  }
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

// Clicking the bar toggles minimize.
function handleConsoleBarClick(e) {
  setConsoleState(consoleState === 'minimized' ? 'normal' : 'minimized');
}

function updateConsoleErrBadge() {
  const badge = document.getElementById('consoleErrBadge');
  if (!badge) return;
  badge.textContent = String(consoleErrCount);
  if (consoleErrCount > 0) {
    badge.classList.add('visible');
  } else {
    badge.classList.remove('visible');
  }
}

function copyConsole() {
  const body = document.getElementById('consoleBody');
  if (!body) return;
  const text = [...body.querySelectorAll('.log-line')]
    .filter(l => l.style.display !== 'none')
    .map(l => {
      const ts  = l.querySelector('.ts')?.textContent  ?? '';
      const msg = l.querySelector('.msg')?.textContent ?? '';
      return `${ts}  ${msg}`;
    }).join('\n');
  if (!text.trim()) return clog('Console is empty — nothing to copy', 'warn');

  _clipboardWrite(text, () => {
    clog('Console copied to clipboard ✓', 'success');
    showCopyToast('✓ Copied console output');
  });
}

// ════════════════════════════════════════════
//  CONSOLE FILTER
// ════════════════════════════════════════════
let consoleFilter = 'all';

function setConsoleFilter(filter) {
  consoleFilter = filter;

  document.querySelectorAll('.console-filter-btn').forEach(btn => {
    const active = btn.dataset.filter === filter;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  // Delegate all filtering (type + text) to applyConsoleSearch.
  const searchVal = document.getElementById('consoleSearch')?.value ?? '';
  applyConsoleSearch(searchVal);
}

function applyConsoleSearch(query) {
  const term = query.trim().toLowerCase();
  const typeFilter = consoleFilter || 'all';
  document.querySelectorAll('#consoleBody .log-line').forEach(line => {
    const t = line.dataset.type;
    // INFO filter shows both info and success (success is a positive outcome, not a separate category).
    const matchesType = typeFilter === 'all'
      || t === typeFilter
      || (typeFilter === 'info' && t === 'success');
    const matchesText = !term || (line.querySelector('.msg')?.textContent || '').toLowerCase().includes(term);
    line.style.display = matchesType && matchesText ? '' : 'none';
  });
}

// Patch Run button kbd label for non-Mac platforms — ⌘ is Mac-only.
(function () {
  if (navigator.userAgent.includes('Mac')) return;
  const kbd = document.querySelector('#runBtn .kbd');
  if (kbd) kbd.textContent = 'Ctrl+↵';
})();

function toggleTheme() {
  document.body.classList.add('theme-switching');

  const isLight = document.body.classList.toggle('light');
  try { localStorage.setItem('xdebugx-theme', isLight ? 'light' : 'dark'); } catch (_) {}
  clog(`Theme: ${isLight ? 'light' : 'dark'} mode`, 'info');

  const monacoTheme = isLight ? 'xdebugx-light' : 'xdebugx';
  if (typeof monaco !== 'undefined') {
    monaco.editor.setTheme(monacoTheme);
    setTimeout(() => { if (typeof refreshXPathColors === 'function') refreshXPathColors(); }, 50);
  }

  requestAnimationFrame(() => {
    document.body.classList.remove('theme-switching');
  });
}

let _helpReturnFocus = null;

function openHelpModal() {
  _helpReturnFocus = document.activeElement;
  document.getElementById('helpModalBackdrop')?.classList.add('open');
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => document.querySelector('#helpModalBackdrop .ex-modal-close')?.focus());
}

function closeHelpModal() {
  document.getElementById('helpModalBackdrop')?.classList.remove('open');
  document.body.classList.remove('modal-open');
  const returnFocus = _helpReturnFocus;
  _helpReturnFocus = null;
  requestAnimationFrame(() => returnFocus?.isConnected && returnFocus.focus());
}

// `var` keeps it on window for inline onclick=. Factory in state.js.
var handleHelpBackdropClick = _makeBackdropClose('helpModalBackdrop', closeHelpModal);

function switchHelpTab(tab) {
  document.querySelectorAll('.help-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
    btn.setAttribute('aria-pressed', String(btn.dataset.tab === tab));
  });
  document.getElementById('helpTabFeatures')?.classList.toggle('active', tab === 'features');
  document.getElementById('helpTabShortcuts')?.classList.toggle('active', tab === 'shortcuts');
}

function syncMobilePaneNav() {
  const nav = document.getElementById('mobilePaneNav');
  const workspace = document.querySelector('.workspace');
  if (!nav || !workspace) return;
  const centerButton = nav.querySelector('[data-pane="colCenter"]');
  const labels = modeManager?.isXpath
    ? { colLeft: 'Query + Input', colCenter: 'Transform', colRight: 'Results' }
    : { colLeft: 'Input', colCenter: 'Transform', colRight: 'Output' };
  nav.querySelectorAll('button').forEach(button => { button.textContent = labels[button.dataset.pane]; });
  if (centerButton) centerButton.hidden = Boolean(modeManager?.isXpath);
  const visible = [...nav.querySelectorAll('button:not([hidden])')];
  if (!visible.length) return;
  const workspaceLeft = workspace.getBoundingClientRect().left;
  const active = visible.reduce((closest, button) => {
    const pane = document.getElementById(button.dataset.pane);
    const distance = !pane || pane.classList.contains('collapsed') ? Infinity : Math.abs(pane.getBoundingClientRect().left - workspaceLeft);
    return distance < closest.distance ? { button, distance } : closest;
  }, { button: visible[0], distance: Infinity }).button;
  visible.forEach(button => {
    const selected = button === active;
    button.classList.toggle('active', selected);
    if (selected) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function focusMobilePane(id) {
  const workspace = document.querySelector('.workspace');
  const pane = document.getElementById(id);
  if (!workspace || !pane || window.innerWidth > 767) return;
  pane.classList.remove('collapsed');
  workspace.scrollTo({ left: pane.offsetLeft, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  setTimeout(() => {
    syncMobilePaneNav();
    eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout();
  }, 250);
}

function setWorkspaceView(view) {
  const left = document.getElementById('colLeft');
  const center = document.getElementById('colCenter');
  const right = document.getElementById('colRight');
  if (!left || !center || !right) return;
  customWorkspaceViews[modeManager.isXpath ? 'xpath' : 'xslt'] = false;
  if (typeof resetExplorerWidth === 'function') resetExplorerWidth();
  if (modeManager.isXpath) {
    left.classList.toggle('collapsed', view === 'output');
    center.classList.add('collapsed');
    right.classList.toggle('collapsed', view === 'edit');
  } else {
    left.classList.toggle('collapsed', view === 'output');
    center.classList.toggle('collapsed', view === 'output');
    right.classList.toggle('collapsed', view === 'edit');
  }
  syncWorkspaceViewButtons();
  if (typeof updatePaneSplitters === 'function') updatePaneSplitters();
  if (typeof resetPaneLayout === 'function') void resetPaneLayout();
  setTimeout(() => { eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout(); }, 80);
}

function syncWorkspaceViewButtons() {
  const leftCollapsed = document.getElementById('colLeft')?.classList.contains('collapsed');
  const rightCollapsed = document.getElementById('colRight')?.classList.contains('collapsed');
  const view = leftCollapsed ? 'output' : rightCollapsed ? 'edit' : 'all';
  const explorerWidth = parseFloat(document.getElementById('workspaceExplorer')?.style.width) || 260;
  document.querySelectorAll('[data-workspace-view]').forEach(button => {
    const active = explorerWidth === 260 && !customWorkspaceViews[modeManager.isXpath ? 'xpath' : 'xslt'] && button.dataset.workspaceView === view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const labels = modeManager?.isXpath
    ? { edit: 'Query and input', all: 'Query and results', output: 'Results' }
    : { edit: 'Input and transform', all: 'All panes', output: 'Output' };
  document.querySelectorAll('[data-workspace-view]').forEach(button => {
    button.title = labels[button.dataset.workspaceView];
    button.setAttribute('aria-label', labels[button.dataset.workspaceView]);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const workspace = document.querySelector('.workspace');
  workspace?.addEventListener('scroll', syncMobilePaneNav, { passive: true });
  window.addEventListener('resize', syncMobilePaneNav);
  syncMobilePaneNav();
  syncWorkspaceViewButtons();
});

(function _initMobileBanner() {
  const DISMISSED_KEY = 'xdebugx-mobile-notice-dismissed';
  // Only show on actual mobile/tablet: small screen AND touch device.
  // Avoids false positives on touch-enabled laptops or narrow browser windows.
  const isSmallScreen = window.matchMedia('(max-width: 900px)').matches;
  const isTouch = navigator.maxTouchPoints > 1;
  let _dismissed = false;
  try { _dismissed = !!localStorage.getItem(DISMISSED_KEY); } catch(_) {}
  if (!(isSmallScreen && isTouch) || _dismissed) return;

  const banner = document.createElement('div');
  banner.className = 'mobile-banner';
  banner.setAttribute('role', 'note');
  banner.setAttribute('aria-label', 'Desktop browser recommended');
  const msg = document.createElement('span');
  msg.textContent = 'Desktop recommended: You can view and make quick edits on mobile, but for reliable XSLT/XPath debugging, use a laptop or desktop browser.';
  const btn = document.createElement('button');
  btn.textContent = 'Continue on mobile';
  btn.addEventListener('click', () => {
    banner.remove();
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch(_) {}
  });
  banner.appendChild(msg);
  banner.appendChild(btn);
  document.body.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add('visible'));
}());

// Undo feedback and panel search controls.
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

function togglePanelSearch(inputId) {
  const input = document.getElementById(inputId);
  if (!input) return;
  input.hidden = !input.hidden;
  if (!input.hidden) input.focus();
  else { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
}

document.addEventListener('DOMContentLoaded', () => {
  const title = document.getElementById('currentItemTitle');
  if (title) new MutationObserver(() => {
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

// editor.js initializes preferences after Monaco creation; panes/state use undo.
Object.assign(window, { restoreEditorPreferences, offerClearUndo, offerSessionUndo });
