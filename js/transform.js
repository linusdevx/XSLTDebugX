// Worker execution lifecycle and output freshness.
let activeTransform = null;
let transformTimeLimitMs = 60000;
let outputRun = { completed: false, stale: false, stamp: '', elapsed: '', failure: '' };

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
  // Settle the outgoing result before mode/session changes can reset its state.
  if (silent && activeTransform) finishOutputFailure('Cancelled');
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
    : 'Completed · ' + Math.round(Number(outputRun.elapsed)) + ' ms';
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

// Spinner for the Run button's running state.
const _RUN_BTN_SPINNER = `<svg class="spinner" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><circle cx="8" cy="8" r="6" stroke-opacity="0.3"/><path d="M8 2a6 6 0 0 1 6 6" stroke-linecap="round"/></svg>`;
const _KBD_RUN = navigator.userAgent.includes('Mac') ? '⌘↵' : 'Ctrl+↵';

// Single source of truth for Run button markup — keeps icon, label, and shortcut in sync.
function _runBtnHtml(mode) {
  const label = mode === 'XPATH' ? 'Run XPath' : 'Run XSLT';
  return `<i data-lucide="zap" width="14" height="14"></i> ${label} <span class="kbd">${_KBD_RUN}</span>`;
}

// Rewrite cpi:setHeader / cpi:setProperty to a private JavaScript namespace
// (http://saxonica.com/ns/globalJS) which Saxon-JS maps to window.xxx().
// Saxon evaluates ALL arguments (including dynamic ones) and calls our
// JS interceptor with the real computed values.
//
// Rewrites:
//   A collision-free prefix maps to http://saxonica.com/ns/globalJS.
//   Only executable XPath calls are rewritten; literal text is preserved.
//   The private prefix is excluded from results; user namespaces stay intact.

// Shared scanner masks documentation and XPath literals at their original
// offsets so rewrites preserve source line numbers.
function rewriteCPICalls(xslt){return XSLTCore.rewriteCPICalls(xslt);}
function ensureJsExcluded(xslt){return XSLTCore.ensureJsExcluded(xslt);}

// Valid XML NCName: starts with letter or underscore, then letters/digits/.-_
function isValidNCName(name) {
  return /^[A-Za-z_][\w.\-]*$/.test(name);
}

// Cache the last validated XML so we don't re-parse on every keystroke
// (onDidChangeModelContent fires per character; DOMParser is O(N)).
// Mode swaps swap the *model*, not the content, so the cache holds across modes.
let _lastValidatedXmlSrc = null;

function invalidateXmlValidationCache() {
  _lastValidatedXmlSrc = null;
}

function updateXMLValidationBadge() {
  const badge = document.getElementById('xmlValidationBadge');
  if (!badge) return;

  const xmlSrc = eds.xml?.getValue?.()?.trim();
  if (!xmlSrc) {
    badge.style.display = 'none';
    _lastValidatedXmlSrc = '';
    return;
  }

  if (xmlSrc === _lastValidatedXmlSrc) return;
  _lastValidatedXmlSrc = xmlSrc;

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlSrc, 'text/xml');
    const errorEl = getXMLParseError(doc);
    const hasError = Boolean(errorEl);

    if (hasError) {
      const errorMsg = errorEl?.textContent || 'XML parse error';
      badge.className = 'xml-validation-badge error';
      badge.innerHTML = '<span class="badge-icon">✗</span><span class="badge-text">Error</span>';
      badge.title = errorMsg;
      badge.style.display = 'inline-flex';
    } else {
      badge.className = 'xml-validation-badge valid';
      badge.innerHTML = '<span class="badge-icon">✓</span><span class="badge-text">Valid</span>';
      badge.title = 'XML is valid';
      badge.style.display = 'inline-flex';
    }
  } catch (e) {
    badge.className = 'xml-validation-badge error';
    badge.innerHTML = '<span class="badge-icon">✗</span><span class="badge-text">Error</span>';
    badge.title = e.message || 'XML parse error';
    badge.style.display = 'inline-flex';
  }
}

function buildParamsXPath() {
  const entries = [];
  const skipped = [];
  const dupes   = [];
  // Inject a dummy $exchange so stylesheets that declare it don't error.
  entries.push(`QName('','exchange'): 'exchange'`);
  // Properties win on name collision (last-write-wins). Saxon map literals
  // require unique keys — duplicates would cause a runtime error.
  // Pre-seed 'exchange' (index 0) so a user-defined header/property named
  // 'exchange' silently replaces the dummy rather than creating a duplicate key.
  const seen = new Map([['exchange', 0]]);
  const _userSeen = new Set(); // tracks names already seen in user-provided data
  [...kvData.headers, ...kvData.properties].forEach(row => {
    const k = row.name.trim();
    const v = String(row.value ?? '').replace(/'/g, "''");
    if (!k) return;
    if (!isValidNCName(k)) {
      skipped.push(k);
      return;
    }
    const entry = `QName('','${k}'): '${v}'`;
    if (seen.has(k)) {
      if (_userSeen.has(k)) dupes.push(k); // only warn for user-vs-user conflicts, not exchange dummy override
      entries[seen.get(k)] = entry;
    } else {
      seen.set(k, entries.length);
      entries.push(entry);
    }
    _userSeen.add(k);
  });
  if (skipped.length) {
    skipped.forEach(n =>
      clog(`Warning: header/property "${n}" skipped — not a valid xsl:param name (must start with a letter or underscore)`, 'warn')
    );
  }
  if (dupes.length) {
    [...new Set(dupes)].forEach(n => {
      const cross = kvData.headers.some(row => row.name.trim() === n) && kvData.properties.some(row => row.name.trim() === n);
      clog(cross
        ? `Warning: "${n}" exists in both Headers and Properties — property value used for $${n} param`
        : `Warning: "${n}" has duplicate rows — last row used for $${n} param`, 'warn');
    });
  }
  return `, 'stylesheet-params': map { ${entries.join(', ')} }`;
}

// Render the read-only output panels
function renderOutputKV(headers, properties) {
  const render = (rowsId, countId, data) => {
    const keys = Object.keys(data);
    const countEl = document.getElementById(countId);
    const rowsEl  = document.getElementById(rowsId);
    if (countEl) countEl.textContent = keys.length;
    if (rowsEl) rowsEl.innerHTML = keys.length
      ? keys.map(k =>
          `<div class="kv-row-out">
            <span class="kv-k">${escHtml(k)}</span>
            <span class="kv-v">${escHtml(data[k])}</span>
          </div>`).join('')
      : '<div class="kv-empty">None set by transform</div>';
  };
  render('outHdrRows',  'outHdrCount',  headers);
  render('outPropRows', 'outPropCount', properties);
  // Re-apply any active filter so newly rendered rows respect the query.
  _applyKVFilter('outHdrPanel');
  _applyKVFilter('outPropPanel');
}

function toggleKVPanel(panelId) {
  const panel = document.getElementById(panelId);
  if (!panel) return;
  panel.classList.toggle('collapsed');
  const header = panel.querySelector('.kv-header[role="button"]');
  if (header) header.setAttribute('aria-expanded', String(!panel.classList.contains('collapsed')));
}

// panelId → { rowsId, childSelector }
const _KV_PANEL_MAP = {
  hdrPanel:     { rowsId: 'hdrRows',     childSelector: '.kv-row-wrapper' },
  propPanel:    { rowsId: 'propRows',    childSelector: '.kv-row-wrapper' },
  outHdrPanel:  { rowsId: 'outHdrRows',  childSelector: '.kv-row-out' },
  outPropPanel: { rowsId: 'outPropRows', childSelector: '.kv-row-out' },
};

// Toggle .kv-hidden on each row child by substring match against name + value.
function _applyKVFilter(panelId) {
  const cfg = _KV_PANEL_MAP[panelId];
  if (!cfg) return;
  const rowsEl = document.getElementById(cfg.rowsId);
  if (!rowsEl) return;
  const input = document.getElementById(panelId + 'Search');
  const q = (input?.value || '').trim().toLowerCase();
  const children = rowsEl.querySelectorAll(cfg.childSelector);

  let visibleCount = 0;
  children.forEach(child => {
    let name = '';
    let value = '';
    if (cfg.childSelector === '.kv-row-wrapper') {
      const inputs = child.querySelectorAll('.kv-row input');
      name  = (inputs[0]?.value || '').toLowerCase();
      value = (inputs[1]?.value || '').toLowerCase();
    } else {
      name  = (child.querySelector('.kv-k')?.textContent || '').toLowerCase();
      value = (child.querySelector('.kv-v')?.textContent || '').toLowerCase();
    }
    const match = !q || name.includes(q) || value.includes(q);
    child.classList.toggle('kv-hidden', !match);
    if (match) visibleCount++;
  });

  // "No matches" line — distinct from .kv-empty's "Click + to add" / "— none —".
  let noMatch = rowsEl.querySelector('.kv-no-matches');
  if (q && children.length > 0 && visibleCount === 0) {
    if (!noMatch) {
      noMatch = document.createElement('div');
      noMatch.className = 'kv-no-matches';
      noMatch.textContent = 'No matches';
      rowsEl.appendChild(noMatch);
    }
  } else if (noMatch) {
    noMatch.remove();
  }

  // Mirror active-filter state on the input itself so a non-empty query is visually distinct.
  if (input) input.classList.toggle('kv-search-active', q.length > 0);
}

function addKVRow(type) {
  markOutputStale();
  const id = ++kvIdSeq;
  kvData[type].push({ id, name: '', value: '' });
  renderKV(type);
  scheduleSave();
}

function deleteKVRow(type, id) {
  markOutputStale();
  kvData[type] = kvData[type].filter(r => r.id !== id);
  renderKV(type);
  for (const kind of ['headers', 'properties']) kvData[kind].forEach(row => _validateKVField(kind, row.id));
  scheduleSave();
}

function updateKV(type, id, field, val) {
  const row = kvData[type].find(r => r.id === id);
  if (row) row[field] = val;
  if (field === 'name') {
    const tooLong = val.length > 128;
    if (tooLong && !row?._warnedTooLong) {
      clog('Name too long (max 128 chars)', 'warn');
      if (row) row._warnedTooLong = true;
    } else if (!tooLong && row?._warnedTooLong) {
      row._warnedTooLong = false;
    }
  }
  const countId = type === 'headers' ? 'hdrCount' : 'propCount';
  const countEl = document.getElementById(countId);
  if (countEl) countEl.textContent = kvData[type].filter(r => r.name.trim()).length;
  if (field === 'name') {
    for (const kind of ['headers', 'properties']) kvData[kind].forEach(row => _validateKVField(kind, row.id));
  }
  markOutputStale();
  scheduleSave();
}

// Add/remove red highlight + error message for invalid NCName
function _validateKVField(type, id) {
  const isHdr = type === 'headers';
  const rowsEl = document.getElementById(isHdr ? 'hdrRows' : 'propRows');
  const wrappers = rowsEl?.querySelectorAll('.kv-row-wrapper') || [];
  let wrapperIndex = 0;
  let found = false;

  kvData[type].forEach((row, idx) => {
    if (row.id === id) {
      found = true;
      wrapperIndex = idx;
    }
  });

  if (!found || wrapperIndex >= wrappers.length) return;

  const wrapperEl = wrappers[wrapperIndex];
  const rowEl = wrapperEl?.querySelector('.kv-row');
  const nameInput = rowEl?.querySelector('input:first-of-type');
  const errorEl = wrapperEl?.querySelector('.kv-error-msg');

  if (!nameInput) return;

  const name = nameInput.value.trim();
  const isValid = !name || isValidNCName(name);
  const same = kvData[type].filter(row => row.name.trim() === name);
  const cross = kvData[type === 'headers' ? 'properties' : 'headers'].some(row => row.name.trim() === name);
  const duplicate = name && (same.length > 1 || cross);
  rowEl.classList.toggle('kv-duplicate', Boolean(duplicate));

  if (isValid) {
    rowEl.classList.remove('kv-invalid');
    nameInput.title = '';
    if (errorEl) {
      errorEl.style.display = duplicate ? '' : 'none';
      errorEl.textContent = duplicate ? (cross ? 'Duplicate name — property value takes precedence.' : 'Duplicate name — last row takes precedence.') : '';
    }
  } else {
    rowEl.classList.add('kv-invalid');
    nameInput.title = 'Must start with letter or underscore, then use letters, digits, hyphen, dot, or underscore';
    if (errorEl) {
      errorEl.style.display = '';
      errorEl.innerHTML = '⚠️ Invalid NCName — must start with letter or underscore';
    }
  }
}

function renderKV(type) {
  const isHdr   = type === 'headers';
  const rowsEl  = document.getElementById(isHdr ? 'hdrRows'  : 'propRows');
  const countEl = document.getElementById(isHdr ? 'hdrCount' : 'propCount');
  const rows    = kvData[type];
  if (countEl) countEl.textContent = rows.filter(r => r.name.trim()).length;
  if (!rowsEl) return;
  rowsEl.innerHTML = rows.length === 0
    ? `<div class="kv-empty">No ${type} yet — click + to add one</div>`
    : rows.map(r => `
        <div class="kv-row-wrapper">
          <div class="kv-row">
            <input value="${escHtml(r.name)}" placeholder="name" aria-label="${isHdr ? 'Header' : 'Property'} name"
              oninput="updateKV('${type}',${r.id},'name',this.value)"/>
            <input value="${escHtml(r.value)}" placeholder="value" aria-label="${isHdr ? 'Header' : 'Property'} value"
              oninput="updateKV('${type}',${r.id},'value',this.value)"/>
            <button class="kv-del-btn" aria-label="Delete ${isHdr ? 'header' : 'property'} row" title="Delete row" onclick="deleteKVRow('${type}',${r.id})">×</button>
          </div>
          <div class="kv-error-msg" style="display: none;"></div>
        </div>`).join('');

  rows.forEach(row => {
    _validateKVField(type, row.id);
  });

  // Re-apply any active search filter so newly rendered rows respect the query.
  _applyKVFilter(type === 'headers' ? 'hdrPanel' : 'propPanel');
}

async function runTransform() {
  if (activeTransform) return;
  if (!guardReady()) return;

  const btn = document.getElementById('runBtn');
  const _runStart = performance.now();
  const _MIN_SPINNER_MS = 300;
  let _transformStarted = false; // only enforce min spinner if Saxon was actually invoked

  function resetBtn() {
    if (!btn) return;
    const elapsed = performance.now() - _runStart;
    const restore = () => {
      if (activeTransform) return;
      btn.disabled = false;
      modeManager.updateRunButton();
    };
    const remaining = _transformStarted ? _MIN_SPINNER_MS - elapsed : 0;
    if (remaining > 0) setTimeout(restore, remaining);
    else restore();
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${_RUN_BTN_SPINNER} Running… <span class="kbd">${_KBD_RUN}</span>`;
  }
  setStatus('Transforming…', 'busy');

  // Keep shell controls in sync with execution; cleared in the outer finally.
  document.body.classList.add('running');

  try {
    const xmlSrc = eds.xml?.getValue()?.trim();
    let xsltSrc  = eds.xslt?.getValue()?.trim();

    if (!xmlSrc)  { clog('XML Source is empty — add XML input first',       'warn'); setStatus('Ready', 'ok'); return; }
    if (!xsltSrc) { clog('XSLT Stylesheet is empty — add a stylesheet first', 'warn'); setStatus('Ready', 'ok'); return; }

    setStatus('Validating…', 'busy');
    if (!preflight(xmlSrc, xsltSrc)) { finishOutputFailure('Validation failed'); return; }

    _transformStarted = true;
    beginOutputRun();
    const runModel = eds.xml.getModel();
    const originalStylesheet = xsltSrc;
    const cpiRuntime = isCpiRuntimeProfile();
    const paramsXPath = cpiRuntime ? buildParamsXPath() : '';
    clog('Starting XSLT transform — XML ' + xmlSrc.length + ' chars · XSLT ' + xsltSrc.length + ' chars', 'info');
    window.goatcounter?.count({ path: 'run-xslt', title: 'Run XSLT' });
    const namedParams = cpiRuntime ? [...kvData.headers, ...kvData.properties].filter(r => r.name.trim()) : [];
    if (namedParams.length) clog('Passing xsl:params: ' + namedParams.map(r => r.name).join(', '), 'info');
    const capturedInputs = { headers: structuredClone(kvData.headers), properties: structuredClone(kvData.properties) };
    try {
      const result = await executeTransform({ xml: xmlSrc, xslt: xsltSrc, cpi: cpiRuntime, paramsXPath });
      if (eds.xml.getModel() !== runModel || !modeManager.isXslt) return;
      const { output, elapsed, hasCPI, captured: cpiCaptured } = result;
      if (typeof restoreOutputSection === 'function') restoreOutputSection();


      // Detect output language from content (CPI-relevant: XML, JSON, plain text/CSV/fixed).
      const _trimmed = output.trimStart();
      let _outLang = 'plaintext';
      const _outValue = output;
      if (_trimmed.startsWith('<')) {
        _outLang  = 'xml';
      } else if (_trimmed.startsWith('{') || _trimmed.startsWith('[')) {
        try { JSON.parse(_trimmed); _outLang = 'json'; } catch (_) { /* not valid JSON, treat as plaintext */ }
      }
      monaco.editor.setModelLanguage(eds.out.getModel(), _outLang);

      const _extMap = { xml: 'xml', json: 'json', plaintext: 'txt' };
      const _labelMap = { xml: 'XML', json: 'JSON', plaintext: 'TEXT' };
      const _ext = _extMap[_outLang] ?? 'txt';
      const _badge = document.getElementById('outLangBadge');
      const _dlBtn = document.getElementById('outDownloadBtn');
      if (_badge) _badge.textContent = _labelMap[_outLang] ?? 'TEXT';
      if (_dlBtn) {
        _dlBtn.title = `Download output as ${_ext.toUpperCase()}`;
        _dlBtn.setAttribute('aria-label', `Download output as ${_ext.toUpperCase()}`);
        _dlBtn.onclick = () => downloadPane('out', `output.${_ext}`);
      }

      eds.out.updateOptions({ readOnly: false });
      eds.out.setValue(_outValue);
      eds.out.updateOptions({ readOnly: true });
      // Hide the empty-state hint after successful output.
      // Always set has-content on success — empty output is valid, not "no result".
      document.getElementById('outEdWrap')?.classList.add('has-content');

      // CPI-captured values (dynamic + static) take priority, then pass-through inputs.
      const outHdrs  = Object.assign(Object.create(null), cpiRuntime ? cpiCaptured.headers : {});
      const outProps = Object.assign(Object.create(null), cpiRuntime ? cpiCaptured.properties : {});
      if (cpiRuntime) {
        capturedInputs.headers.filter(r => r.name.trim() && !(r.name.trim() in outHdrs))
                      .forEach(r => { outHdrs[r.name.trim()] = r.value; });
        capturedInputs.properties.filter(r => r.name.trim() && !(r.name.trim() in outProps))
                         .forEach(r => { outProps[r.name.trim()] = r.value; });
      }

      if (hasCPI) {
        const _hc = Object.keys(cpiCaptured.headers).length;
        const _pc = Object.keys(cpiCaptured.properties).length;
        const _parts = [];
        if (_hc) _parts.push(`${_hc} header${_hc > 1 ? 's' : ''} captured`);
        if (_pc) _parts.push(`${_pc} propert${_pc > 1 ? 'ies' : 'y'} captured`);
        if (_parts.length) clog(`CPI — ${_parts.join(' · ')} ✓`, 'success');
      }

      renderOutputKV(outHdrs, outProps);

      clog(`Transform complete in ${elapsed} ms · output: ${_outLang.toUpperCase()} ✓`, 'success');
      setStatus(`Done · ${elapsed} ms`, 'ok');
      finishOutputRun(elapsed);
      if (xmlSrc !== eds.xml.getValue().trim() || originalStylesheet !== eds.xslt.getValue().trim() || cpiRuntime !== isCpiRuntimeProfile() || JSON.stringify(capturedInputs) !== JSON.stringify({ headers: kvData.headers, properties: kvData.properties })) markOutputStale();
      syncWorkspaceViewButtons();
      const colRight = document.getElementById('colRight');
      if (colRight?.classList.contains('collapsed')) {
        colRight.classList.remove('collapsed');
        syncWorkspaceViewButtons();
        void restorePaneLayout();
        _layoutAfterTransition(colRight, 400);
      }

    } catch (err) {
      if (err.silent) return;
      if (err.name === 'AbortError') { finishOutputFailure('Cancelled'); setStatus('Transform cancelled', 'ok'); return; }
      finishOutputFailure('Failed');

      const fullMsg = err.message || String(err);
      const msg = fullMsg.split('\n')[0];

      // terminate="yes" — Saxon throws "Terminated with <message text>".
      // Log as warn (intentional halt, not a bug).
      const terminateMatch = msg.match(/^Terminated with (.+)$/i);
      if (terminateMatch) {
        clog(`xsl:message terminate="yes" — ${terminateMatch[1]}`, 'warn');
      } else {
        // Find the user-stylesheet line, in priority order:
        //   1. Structured fields on the error object — covers compile-time
        //      errors (errorObject.value) and runtime errors (xsltLineNr
        //      gated on xsltModule). See extractSaxonErrorLine for details.
        //   2. The {expr} match against original source — handles static
        //      XPath errors where Saxon's xsltModule points to its own
        //      xpath.xsl but the message contains the user's expression.
        //   3. Bare line-number parse from the message string — last resort.
        const originalXslt = eds.xslt?.getValue() ?? '';
        const saxonLine    = parseSaxonErrorLine(fullMsg);
        const _structured  = extractSaxonErrorLine(err);
        let errLine =
          _structured?.line ||
          findXPathExpressionLine(fullMsg, originalXslt, saxonLine, 0) ||
          (saxonLine !== null ? saxonLine : null);

        // Saxon-JS attributes runtime errors to the enclosing template's
        // start line, not the failing instruction. When that's the source of
        // the line number, append a hint so users know to scan downward.
        const isTemplateLevel = _structured?.kind === 'runtime-template';

        // Saxon's runtime line can fall on a multi-line element's continuation
        // (e.g. an xmlns: declaration on its own line). Nudge to the next
        // <xsl:…> element so the marker lands on something instruction-shaped.
        if (isTemplateLevel && errLine) {
          errLine = nudgeToNextXslElement(originalXslt, errLine);
        }

        // Strip Saxon's "on line N in /NoStylesheetBaseURI" location prefix
        // from the displayed message — line is shown separately.
        const cleanMsg = msg
          .replace(/\s*(?:on|at)\s+line\s+\d+\s+in\s+\/NoStylesheetBaseURI\s*/i, ' ')
          .replace(/\s+/g, ' ')
          .trim();

        if (errLine) {
          clog(`[Saxon] line ${errLine}: ${cleanMsg}`, 'error');
          xsltDecorations = markErrorLine(eds.xslt, errLine, cleanMsg, xsltDecorations);
          const trail = isTemplateLevel
            ? `↳ highlighted in XSLT editor at line ${errLine} (enclosing template — Saxon-JS does not pinpoint runtime-error instructions; scan downward)`
            : `↳ highlighted in XSLT editor at line ${errLine}`;
          clog(trail, 'info');
        } else {
          clog(`[Saxon] ${cleanMsg}`, 'error');
        }
      }

      setStatus('Transform failed', 'err');

    }


  } finally {
    // Always re-enable Run button — even if preflight or param building throws.
    resetBtn();
    if (!activeTransform) document.body.classList.remove('running');
  }
}
