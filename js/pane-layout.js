// Constrained pane resizing. Pane order remains Input → Transform → Output.

let paneResizeState = null;
let paneLayoutGeneration = 0;
let paneResizeGeneration = 0;

function paneLayoutModeKey() {
  return modeManager.isXpath ? 'xpath' : 'xslt';
}

function panePairFor(splitter) {
  if (splitter.id === 'paneSplitterPrimary') {
    return modeManager.isXpath
      ? [document.getElementById('colLeft'), document.getElementById('colRight')]
      : [document.getElementById('colLeft'), document.getElementById('colCenter')];
  }
  return [document.getElementById('colCenter'), document.getElementById('colRight')];
}

function updatePaneSplitters() {
  const primary = document.getElementById('paneSplitterPrimary');
  const secondary = document.getElementById('paneSplitterSecondary');
  if (!primary || !secondary) return;
  const hiddenPair = splitter => panePairFor(splitter).some(pane => !pane || pane.classList.contains('collapsed') || getComputedStyle(pane).display === 'none');
  primary.hidden = window.innerWidth < 900 || hiddenPair(primary);
  secondary.hidden = window.innerWidth < 900 || modeManager.isXpath || hiddenPair(secondary);
  primary.setAttribute('aria-label', modeManager.isXpath ? 'Resize XPath input and results panes' : 'Resize input and XSLT panes');
}

function applyPaneLayout(layout) {
  const workspace = document.querySelector('.workspace');
  resetPaneLayoutStyles();
  if (!workspace || !layout || window.innerWidth < 900) return;
  updatePaneSplitters();
  const candidates = modeManager.isXpath ? ['colLeft', 'colRight'] : ['colLeft', 'colCenter', 'colRight'];
  const visibleIds = candidates.filter(id => !document.getElementById(id).classList.contains('collapsed'));
  if (!visibleIds.length) return;
  const savedWeights = candidates.map(id => Number(layout[id])).filter(value => Number.isFinite(value) && value > 0);
  const fallback = savedWeights.reduce((sum, value) => sum + value, 0) / savedWeights.length || 1;
  const ratios = visibleIds.map(id => Number(layout[id]) > 0 ? Number(layout[id]) : fallback);
  const total = ratios.reduce((sum, value) => sum + value, 0);
  const style = getComputedStyle(workspace);
  const participants = [...workspace.children].filter(child => {
    const css = getComputedStyle(child);
    return !child.hidden && css.display !== 'none' && !['absolute', 'fixed'].includes(css.position);
  });
  let occupied = 0;
  participants.forEach(child => {
    const css = getComputedStyle(child);
    occupied += (parseFloat(css.marginLeft) || 0) + (parseFloat(css.marginRight) || 0);
    if (!visibleIds.includes(child.id)) {
      const collapsedWidth = child.classList.contains('collapsed') ? parseFloat(css.maxWidth) : NaN;
      occupied += Number.isFinite(collapsedWidth) ? collapsedWidth : child.getBoundingClientRect().width;
    }
  });
  const gaps = (parseFloat(style.columnGap) || 0) * Math.max(0, participants.length - 1);
  const available = Math.max(0, workspace.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0) - occupied - gaps);
  workspace.classList.add('custom-pane-layout');
  visibleIds.forEach((id, index) => workspace.style.setProperty('--' + id + '-basis', (ratios[index] / total) * available + 'px'));
}

async function restorePaneLayout() {
  if (paneResizeState) return;
  const generation = ++paneLayoutGeneration;
  const mode = paneLayoutModeKey();
  updatePaneSplitters();
  const layout = window.innerWidth < 900 ? null : await workspaceStore.getSetting('paneLayout:' + mode, null).catch(() => null);
  if (generation !== paneLayoutGeneration || mode !== paneLayoutModeKey()) return;
  if (layout && window.innerWidth >= 900) {
    applyPaneLayout(layout);
    markWorkspaceViewCustom();
  }
  else resetPaneLayoutStyles();
  setTimeout(() => { eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout(); }, 50);
}

function resetPaneLayoutStyles() {
  const workspace = document.querySelector('.workspace');
  if (!workspace) return;
  workspace.classList.remove('custom-pane-layout');
  for (const id of ['colLeft', 'colCenter', 'colRight']) workspace.style.removeProperty(`--${id}-basis`);
}

async function resetPaneLayout() {
  paneResizeGeneration++;
  paneLayoutGeneration++;
  paneResizeState = null;
  document.body.classList.remove('resizing-panes');
  resetPaneLayoutStyles();
  await workspaceStore.setSetting(`paneLayout:${paneLayoutModeKey()}`, null).catch(() => {});
  setTimeout(() => { eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout(); }, 50);
}

async function resetAllPaneLayouts() {
  paneResizeGeneration++;
  paneLayoutGeneration++;
  paneResizeState = null;
  document.body.classList.remove('resizing-panes');
  resetPaneLayoutStyles();
  try {
    await Promise.all([
      workspaceStore.setSetting('paneLayout:xslt', null),
      workspaceStore.setSetting('paneLayout:xpath', null),
    ]);
    setTimeout(() => { eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout(); }, 50);
    clog('Pane layout reset to defaults ✓', 'success');
  } catch (error) {
    clog(`Could not reset pane layout: ${error.message}`, 'error');
    console.warn('[XSLTDebugX] resetAllPaneLayouts failed', error);
  }
}

function startPaneResize(event) {
  if (window.innerWidth < 900 || event.button !== 0) return;
  const splitter = event.currentTarget;
  const [before, after] = panePairFor(splitter);
  if (!before || !after || before.classList.contains('collapsed') || after.classList.contains('collapsed')) return;
  event.preventDefault();
  paneResizeGeneration++;
  paneLayoutGeneration++;
  markWorkspaceViewCustom();
  paneResizeState = {
    splitter, before, after,
    startX: event.clientX,
    beforeWidth: before.getBoundingClientRect().width,
    afterWidth: after.getBoundingClientRect().width,
  };
  splitter.setPointerCapture?.(event.pointerId);
  document.body.classList.add('resizing-panes');
}

function movePaneResize(event) {
  if (!paneResizeState) return;
  const total = paneResizeState.beforeWidth + paneResizeState.afterWidth;
  const minimum = Math.min(220, total / 2);
  const delta = event.clientX - paneResizeState.startX;
  const beforeWidth = Math.max(minimum, Math.min(total - minimum, paneResizeState.beforeWidth + delta));
  const afterWidth = total - beforeWidth;
  const workspace = document.querySelector('.workspace');
  if (!workspace) return;
  if (!paneResizeState.widths) {
    const ids = modeManager.isXpath ? ['colLeft', 'colRight'] : ['colLeft', 'colCenter', 'colRight'];
    paneResizeState.widths = Object.fromEntries(ids
      .filter(id => !document.getElementById(id).classList.contains('collapsed'))
      .map(id => [id, document.getElementById(id).getBoundingClientRect().width]));
  }
  workspace.classList.add('custom-pane-layout');
  // Pin the untouched pane too: every custom flex basis must be defined.
  for (const [id, width] of Object.entries(paneResizeState.widths)) workspace.style.setProperty('--' + id + '-basis', width + 'px');
  workspace.style.setProperty(`--${paneResizeState.before.id}-basis`, `${beforeWidth}px`);
  workspace.style.setProperty(`--${paneResizeState.after.id}-basis`, `${afterWidth}px`);
  eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout();
}

async function endPaneResize() {
  if (!paneResizeState) return;
  const generation = paneResizeGeneration;
  const mode = paneLayoutModeKey();
  const ids = mode === 'xpath' ? ['colLeft', 'colRight'] : ['colLeft', 'colCenter', 'colRight'];
  const visible = ids.filter(id => !document.getElementById(id).classList.contains('collapsed'));
  const widths = Object.fromEntries(visible.map(id => [id, document.getElementById(id).getBoundingClientRect().width]));
  const total = Object.values(widths).reduce((sum, value) => sum + value, 0);
  paneResizeState = null;
  document.body.classList.remove('resizing-panes');
  if (total <= 0) return;
  const previous = await workspaceStore.getSetting('paneLayout:' + mode, {}).catch(() => ({}));
  if (generation !== paneResizeGeneration || mode !== paneLayoutModeKey()) return;
  const weights = Object.fromEntries(ids.map(id => [id, Number(previous?.[id]) > 0 ? Number(previous[id]) : id === 'colCenter' ? 1.2 : 1]));
  const visibleWeight = visible.reduce((sum, id) => sum + weights[id], 0);
  visible.forEach(id => { weights[id] = widths[id] / total * visibleWeight; });
  applyPaneLayout(weights);
  await workspaceStore.setSetting('paneLayout:' + mode, weights).catch(error => logError('Could not save pane widths', error));
}

function keyboardPaneResize(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const [before, after] = panePairFor(event.currentTarget);
  if (!before || !after || before.classList.contains('collapsed') || after.classList.contains('collapsed')) return;
  event.preventDefault();
  paneResizeGeneration++;
  paneLayoutGeneration++;
  markWorkspaceViewCustom();
  const step = event.shiftKey ? 40 : 16;
  paneResizeState = {
    splitter: event.currentTarget, before, after, startX: 0,
    beforeWidth: before.getBoundingClientRect().width,
    afterWidth: after.getBoundingClientRect().width,
  };
  movePaneResize({ clientX: event.key === 'ArrowLeft' ? -step : step });
  void endPaneResize();
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.pane-splitter').forEach(splitter => {
    splitter.addEventListener('pointerdown', startPaneResize);
    splitter.addEventListener('pointermove', movePaneResize);
    splitter.addEventListener('pointerup', () => void endPaneResize());
    splitter.addEventListener('pointercancel', () => void endPaneResize());
    splitter.addEventListener('dblclick', () => void resetPaneLayout());
    splitter.addEventListener('keydown', keyboardPaneResize);
  });
  void restorePaneLayout();
  window.addEventListener('resize', () => { updatePaneSplitters(); void restorePaneLayout(); });
});
