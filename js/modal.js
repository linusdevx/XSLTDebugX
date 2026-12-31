let exActiveCat = 'all';
let exampleLoadGeneration = 0;

document.addEventListener('DOMContentLoaded', () => {
  const count = document.getElementById('helpExampleCount');
  if (count) count.textContent = Object.keys(EXAMPLES).length + ' examples';
});

function renderExSidebar() {
  const sidebar = document.getElementById('exSidebar');
  if (!sidebar) return;

  const allExamples = Object.values(EXAMPLES).filter(ex => isCpiRuntimeProfile() || ex.cat !== 'cpi');
  const total = allExamples.length;

  let html = '<div class="ex-sidebar-label">Categories</div>';

  html += `<button class="ex-cat-btn${exActiveCat === 'all' ? ' active' : ''}" data-cat="all" onclick="setExCat('all')"><i data-lucide="layout-grid" width="14" height="14"></i> All <span class="ex-cat-count">${total}</span></button>`;

  // Order follows CATEGORIES definition.
  Object.entries(CATEGORIES).forEach(([cat, { label, icon }]) => {
    const count = allExamples.filter(ex => ex.cat === cat).length;
    if (count === 0) return;
    const isActive = exActiveCat === cat;
    html += `<button class="ex-cat-btn${isActive ? ' active' : ''}" data-cat="${cat}" onclick="setExCat('${cat}')"><i data-lucide="${icon}" width="14" height="14"></i> ${label} <span class="ex-cat-count">${count}</span></button>`;
  });

  sidebar.innerHTML = html;
  reinitIcons(sidebar);
}

let _exModalReturnFocus = null;

function openExModal() {
  _exModalReturnFocus = document.activeElement;
  document.getElementById('exModalBackdrop')?.classList.add('open');
  document.body.classList.add('modal-open');
  const searchEl = document.getElementById('exModalSearch');
  if (searchEl) searchEl.value = '';
  exActiveCat = modeManager.isXpath ? 'xpath' : 'all';
  // Force fresh render — examples list / icons may have changed since last open.
  _exRendered = false;
  renderExSidebar();
  renderExGrid();
  requestAnimationFrame(() => document.getElementById('exModalSearch')?.focus());
}

function closeExModal() {
  document.getElementById('exModalBackdrop')?.classList.remove('open');
  document.body.classList.remove('modal-open');
  const returnFocus = _exModalReturnFocus;
  _exModalReturnFocus = null;
  requestAnimationFrame(() => returnFocus?.isConnected && returnFocus.focus());
}

// `var` keeps it on window so inline onclick="handleModalBackdropClick(event)" resolves at top level.
var handleModalBackdropClick = _makeBackdropClose('exModalBackdrop', closeExModal);

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const dialogs = [
      ['explorerActionBackdrop', () => closeExplorerActionDialog()],
      ['incomingShareBackdrop', () => { void cancelIncomingShare(); }],
      ['invalidShareBackdrop', () => closeInvalidShareDialog()],
      ['sessionConflictBackdrop', () => closeSessionConflictDialog()],
      ['backupImportBackdrop', () => closeBackupImportDialog()],
      ['workspaceSettingsBackdrop', () => closeWorkspaceSettings()],
      ['aboutBackdrop', () => closeAboutDialog()],
      ['shareModalBackdrop', () => closeShareModal()],
      ['helpModalBackdrop', () => closeHelpModal()],
      ['exModalBackdrop', () => closeExModal()],
    ];
    const active = dialogs.find(([id]) => document.getElementById(id)?.classList.contains('open'));
    if (active) { e.preventDefault(); active[1](); }
    return;
  }
  // Ctrl+Enter / Cmd+Enter → mode-aware run (works even when KV inputs have focus).
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    if (modeManager.isXpath) runXPath();
    else runTransform();
  }
});

function setExCat(cat) {
  exActiveCat = cat;
  const search = document.getElementById('exModalSearch');
  if (search) search.value = '';
  renderExSidebar();
  // Category change rebuilds the grid (cheap). Search keystrokes go through
  // filterExamples which only toggles visibility on existing cards.
  _exRendered = false;
  renderExGrid();
}

// Toggle visibility on existing cards rather than rebuild — keeps lucide icons untouched.
function filterExamples() {
  if (!_exRendered) { renderExGrid(); return; }
  const wrap  = document.getElementById('exGridWrap');
  if (!wrap) return;
  const query = (document.getElementById('exModalSearch')?.value || '').toLowerCase().trim();
  let visibleCount = 0;

  wrap.querySelectorAll('.ex-grid').forEach(grid => {
    let sectionVisible = 0;
    grid.querySelectorAll('.ex-card').forEach(card => {
      const key = card.dataset.exKey;
      const ex  = EXAMPLES[key];
      if (!ex) return;
      const matchesCat  = exActiveCat === 'all' || ex.cat === exActiveCat;
      const matchesText = !query
        || ex.label.toLowerCase().includes(query)
        || ex.desc.toLowerCase().includes(query);
      const show = matchesCat && matchesText;
      card.style.display = show ? '' : 'none';
      if (show) sectionVisible++;
    });
    visibleCount += sectionVisible;
    // Section label is the immediately-preceding sibling.
    const labelEl = grid.previousElementSibling;
    if (labelEl?.classList.contains('ex-grid-section-label')) {
      labelEl.style.display = sectionVisible ? '' : 'none';
    }
    grid.style.display = sectionVisible ? '' : 'none';
  });

  const countEl = document.getElementById('exModalCount');
  if (countEl) countEl.textContent =
    visibleCount + ' example' + (visibleCount !== 1 ? 's' : '');

  // No-results placeholder — kept around and toggled.
  let empty = wrap.querySelector('.ex-no-results');
  if (visibleCount === 0) {
    if (!empty) {
      empty = document.createElement('div');
      empty.className = 'ex-no-results';
      empty.textContent = 'No examples match your search.';
      wrap.appendChild(empty);
    }
    empty.style.display = '';
  } else if (empty) {
    empty.style.display = 'none';
  }
}

// Tracks whether grid DOM is built, so filterExamples knows to rebuild vs toggle.
let _exRendered = false;

function renderExGrid() {
  const query  = (document.getElementById('exModalSearch')?.value || '').toLowerCase().trim();
  const wrap   = document.getElementById('exGridWrap');

  const groups = {};
  const keys = [];
  Object.keys(EXAMPLES).forEach(k => {
    const ex = EXAMPLES[k];
    if (!isCpiRuntimeProfile() && ex.cat === 'cpi') return;
    if (exActiveCat !== 'all' && ex.cat !== exActiveCat) return;
    if (query && !ex.label.toLowerCase().includes(query) && !ex.desc.toLowerCase().includes(query)) return;
    keys.push(k);
    (groups[ex.cat] = groups[ex.cat] || []).push(k);
  });

  const exCountEl = document.getElementById('exModalCount');
  if (exCountEl) exCountEl.textContent = keys.length + ' example' + (keys.length !== 1 ? 's' : '');

  if (!keys.length) {
    wrap.innerHTML = '<div class="ex-no-results">No examples match your search.</div>';
    _exRendered = false;
    return;
  }

  let html = '';
  // Preserve CATEGORIES order.
  const orderedCats = [...Object.keys(CATEGORIES), ...Object.keys(groups).filter(c => !CATEGORIES[c])];
  orderedCats.filter(cat => groups[cat]).forEach(cat => {
    const catDef = CATEGORIES[cat] || { label: cat, accent: 'var(--sap-blue)' };
    if (exActiveCat === 'all') {
      html += `<div class="ex-grid-section-label">${escHtml(catDef.label)}</div>`;
    }
    html += '<div class="ex-grid">';
    groups[cat].forEach(k => {
      const ex = EXAMPLES[k];
      const accent = catDef.accent;
      // ex.icon is a Lucide name [a-z-]+ and k is a bundled key [a-zA-Z0-9]+ —
      // both internal. Add escapes if external sources ever feed this template.
      html += `
        <div class="ex-card" role="button" tabindex="0" data-ex-key="${k}" style="--card-accent:${accent}" aria-label="${escHtml(ex.label)}: ${escHtml(ex.desc)}" onclick="loadExample('${k}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();loadExample('${k}')}">
          <div class="ex-card-top">
            <span class="ex-card-icon"><i data-lucide="${ex.icon}" width="16" height="16"></i></span>
            <span class="ex-card-name">${escHtml(ex.label)}</span>
          </div>
          <div class="ex-card-desc">${escHtml(ex.desc)}</div>
          <div class="ex-card-detail">${escHtml(exampleDifficulty(ex))} · ${escHtml(exampleOutputSummary(ex))}</div>
          <div class="ex-card-footer">
            <span class="ex-card-tag">${escHtml(catDef.label)}</span>
            <span class="ex-card-load">Load &amp; run →</span>
          </div>
        </div>`;
    });
    html += '</div>';
  });

  wrap.innerHTML = html;
  reinitIcons(wrap);
  _exRendered = true;
}

// Load an example.
async function loadExample(key) {
  const ex = EXAMPLES[key];
  if (!ex) return;
  const generation = ++exampleLoadGeneration;
  const targetType = ex.xpathExpr ? 'xpath' : 'xslt';
  const needsCpiProfile = ex.cat === 'cpi' && !isCpiRuntimeProfile();

  // Commit the current item before detaching. The example itself is temporary
  // and must never become an implicit edit to a named session or playground.
  try {
    await flushPendingSave();
  } catch (error) {
    clog(`Could not save the current item before opening the example: ${error.message}`, 'error');
    return;
  }
  if (generation !== exampleLoadGeneration) return;
  cancelTransform(true);
  sessionController.beginTemporary(targetType, ex.label);
  sessionController.resetSourceMetadata(targetType);
  if (needsCpiProfile) setRuntimeProfile('cpi', { save: false, log: false });

  // Switch mode based on example type BEFORE loading content.
  try {
    if (ex.xpathExpr && !modeManager.isXpath) {
      modeManager.setMode('XPATH');
      clog('Switched to XPath mode', 'info');
    } else if (!ex.xpathExpr && modeManager.isXpath) {
      modeManager.setMode('XSLT');
      if (typeof clearXPathResults === 'function') clearXPathResults();
      if (typeof _syncXPathInput === 'function') _syncXPathInput('');
      clog('Switched to XSLT mode', 'info');
    }
  } catch (e) {
    logError('loadExample mode switch', e);
  }

  clearTimeout(xsltDebounce);
  clearTimeout(xmlDebounce);
  clearAllMarkers();
  if (typeof invalidateXmlValidationCache === 'function') invalidateXmlValidationCache();

  try {
    const targetXmlModel = modeManager.isXpath ? xmlModelXpath : xmlModelXslt;
    if (targetXmlModel) {
      _withSuppress(['validation', 'save'], () => targetXmlModel.setValue(ex.xml));
    }

    if (!modeManager.isXpath && ex.xslt && eds.xslt) {
      _withSuppress(['validation', 'save'], () => eds.xslt.setValue(ex.xslt));
    }
  } catch (e) {
    logError('loadExample setValue', e);
  }
  eds.out?.updateOptions({ readOnly: false });
  eds.out?.setValue('');
  eds.out?.updateOptions({ readOnly: true });
  resetOutputRunState();
  renderOutputKV({}, {});

  // KV panels are hidden in XPath mode.
  if (!modeManager.isXpath) {
    kvData = { headers: [], properties: [] };
    kvIdSeq = 0;
    if (ex.headers) {
      ex.headers.forEach(([n,v]) => { kvIdSeq++; kvData.headers.push({ id: kvIdSeq, name: n, value: v }); });
    }
    if (ex.properties) {
      ex.properties.forEach(([n,v]) => { kvIdSeq++; kvData.properties.push({ id: kvIdSeq, name: n, value: v }); });
    }
    renderKV('headers');
    renderKV('properties');
  }

  closeExModal();
  window.goatcounter?.count({ path: `example-${key}`, title: `Example: ${ex.label}` });
  window._lastExampleKey = key;

  if (ex.xpathExpr) {
    const xpathInput = document.getElementById('xpathInput');
    if (xpathInput) {
      if (typeof _syncXPathInput === 'function') _syncXPathInput(ex.xpathExpr);
      else xpathInput.value = ex.xpathExpr;
    }
    if (typeof renderXPathHints === 'function') renderXPathHints(ex.xpathHints ?? null);
    clog(`Example loaded: "${ex.label}" — XPath pre-filled, running…`, 'success');
  } else {
    if (typeof renderXPathHints === 'function') renderXPathHints(null);
    clog(`Example loaded: "${ex.label}" ✓ Running…`, 'success');
  }

  if (typeof updateXMLValidationBadge === 'function') updateXMLValidationBadge();
  setSaveIndicator('temporary');
  if (generation !== exampleLoadGeneration) return;
  if (ex.xpathExpr) { if (typeof runXPath === 'function') await runXPath(); }
  else { if (typeof runTransform === 'function') await runTransform(); }
}

// Example card metadata.
function exampleDifficulty(ex) {
  return ex.difficulty || (ex.cat === 'advanced' || ex.cat === 'cpi' ? 'Advanced' : ex.cat === 'transform' ? 'Beginner' : 'Intermediate');
}
function exampleOutputSummary(ex) {
  if (ex.expectedOutput) return ex.expectedOutput;
  if (ex.xpathExpr) return 'Matched nodes or values';
  const method = ex.xslt?.match(/<xsl:output[^>]*method=["']([^"']+)/)?.[1];
  return method === 'text' ? 'Text output' : method === 'json' ? 'JSON output' : 'XML output';
}
