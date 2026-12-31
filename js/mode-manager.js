// ModeManager — centralizes XSLT ↔ XPath switching (state, models, UI, layout).

class ModeManager {
  constructor() {
    this.mode = 'XSLT';
    this.models = {
      xslt: null,
      xpath: null
    };

    this.columnStates = {
      xslt: { leftCollapsed: false, centerCollapsed: false, rightCollapsed: false },
      xpath: { leftCollapsed: false, centerCollapsed: true, rightCollapsed: false }
    };
  }

  setMode(newMode) {
    if (!this.isValidMode(newMode)) {
      clog(`Invalid mode: ${newMode}. Must be 'XSLT' or 'XPATH'`, 'error');
      return false;
    }

    if (this.mode === newMode) return true;

    if (typeof cancelTransform === 'function') cancelTransform(true);
    const previousMode = this.mode;
    try {
      // Commit the outgoing mode before the mode flag changes. The save chain
      // serializes this with the new mode's subsequent autosave.
      if (typeof flushPendingSave === 'function') void flushPendingSave().catch(error => logError('Could not flush before mode switch', error));
      this.cleanup();
      this.saveColumnState();
      this.mode = newMode;
      this.setup();
      this.updateUI();
      window.sessionController?._updateCurrentItemLabel();
      void window.sessionController?.syncCurrentPersistenceIndicator?.();
      if (typeof syncExplorerPaneLayout === 'function') {
        syncExplorerPaneLayout(document.getElementById('workspaceExplorer')?.classList.contains('open'));
      }
      if (typeof restorePaneLayout === 'function') void restorePaneLayout();
      this.layout();
      this.trackModeChange(previousMode, newMode);
      if (window.sessionController?.persistModeSelection) {
        void window.sessionController.persistModeSelection(newMode).catch(error => {
          logError('Could not remember the selected mode', error);
        });
      }
      return true;
    } catch (error) {
      logError('Error switching mode', error);
      this.mode = previousMode;
      return false;
    }
  }

  isMode(mode) {
    return this.mode === mode;
  }

  get isXslt() {
    return this.mode === 'XSLT';
  }

  get isXpath() {
    return this.mode === 'XPATH';
  }

  get currentModel() {
    return this.models[this.mode.toLowerCase()];
  }

  isValidMode(mode) {
    return ['XSLT', 'XPATH'].includes(mode);
  }

  cleanup() {
    if (this.isXpath) {
      if (typeof clearXPathHighlights === 'function') {
        clearXPathHighlights();
      }
      if (typeof clearXPathResults === 'function') {
        clearXPathResults();
      }
    }
  }

  setup() {
    if (eds.xml && this.models.xslt && this.models.xpath) {
      const targetModel = this.isXpath
        ? this.models.xpath
        : this.models.xslt;

      // Arm the synthetic-change guard BEFORE setModel — Monaco fires
      // onDidChangeModelContent synchronously and the listener in editor.js
      // consumes this flag. Without it every mode switch fires a spurious
      // scheduleSave + marker clear + xpath-highlight clear + 800ms re-validate.
      // Use try/finally so the flag can't get stuck true if setModel throws.
      if (eds.xml.getModel() !== targetModel) {
        _suppress.xmlChange = true;
        try {
          eds.xml.setModel(targetModel);
          eds.xml.layout();
        } finally {
          if (_suppress.xmlChange) _suppress.xmlChange = false;
        }
      }
    }

    this.restoreColumnState();

  }

  saveColumnState() {
    const colLeft = document.getElementById('colLeft');
    const colCenter = document.getElementById('colCenter');
    const colRight = document.getElementById('colRight');
    const state = this.columnStates[this.mode.toLowerCase()];
    if (colLeft) state.leftCollapsed = colLeft.classList.contains('collapsed');
    if (colCenter) state.centerCollapsed = colCenter.classList.contains('collapsed');
    if (colRight) state.rightCollapsed = colRight.classList.contains('collapsed');
  }

  restoreColumnState() {
    const colCenter = document.getElementById('colCenter');
    if (!colCenter) return;

    const state = this.columnStates[this.mode.toLowerCase()];
    document.getElementById('colLeft')?.classList.toggle('collapsed', Boolean(state.leftCollapsed));
    if (state.centerCollapsed) colCenter.classList.add('collapsed');
    else colCenter.classList.remove('collapsed');

    const colRight = document.getElementById('colRight');
    if (colRight) {
      colRight.classList.toggle('collapsed', Boolean(state.rightCollapsed));
    }
  }

  updateUI() {
    this.updateButtonStates();
    this.updatePanelVisibility();
    this.updateLabels();
    this.updateRunButton();
    this.updateStatusBar();
    this.updateConsolePosition();
    if (typeof syncMobilePaneNav === 'function') syncMobilePaneNav();
    if (typeof syncWorkspaceViewButtons === 'function') syncWorkspaceViewButtons();
  }

  updateButtonStates() {
    const btnXslt = document.getElementById('modeBtnXslt');
    const btnXpath = document.getElementById('modeBtnXpath');
    const switcher = document.getElementById('modeSwitcher');

    if (btnXslt) btnXslt.classList.toggle('active', this.isXslt);
    if (btnXpath) btnXpath.classList.toggle('active', this.isXpath);
    if (switcher) switcher.classList.toggle('xpath-mode', this.isXpath);
  }

  updatePanelVisibility() {
    const visibility = this.isXslt && (typeof isCpiRuntimeProfile !== 'function' || isCpiRuntimeProfile()) ? '' : 'none';

    const hdrPanel = document.getElementById('hdrPanel');
    const propPanel = document.getElementById('propPanel');
    const outSection = document.getElementById('outputSection');
    const shareBtn = document.getElementById('shareBtn');
    const runtimeStatus = document.getElementById('runtimeProfileStatus');

    if (hdrPanel) hdrPanel.style.display = visibility;
    if (propPanel) propPanel.style.display = visibility;
    // Output section is visible in all XSLT modes (CPI and Standard); hidden only in XPath mode.
    if (outSection) outSection.style.display = this.isXslt ? '' : 'none';
    const outHdrPanel = document.getElementById('outHdrPanel');
    const outPropPanel = document.getElementById('outPropPanel');
    if (outHdrPanel) outHdrPanel.style.display = visibility;
    if (outPropPanel) outPropPanel.style.display = visibility;
    // XPath Results panel: persistent in XPath mode (empty-state until first run),
    // hidden in XSLT mode. Mirror of outputSection gating.
    const xpathPanel = document.getElementById('xpathResultsPanel');
    if (xpathPanel) xpathPanel.style.display = this.isXpath ? 'flex' : 'none';
    if (shareBtn) {
      shareBtn.disabled = this.isXpath;
      shareBtn.title = this.isXpath ? 'Sharing is only available in XSLT mode' : '';
    }
    if (runtimeStatus) runtimeStatus.hidden = this.isXpath;
    const toolbarRuntime = document.getElementById('runtimeProfileSwitcher');
    if (toolbarRuntime) {
      toolbarRuntime.hidden = false;
      toolbarRuntime.setAttribute('aria-disabled', String(this.isXpath));
      toolbarRuntime.title = this.isXpath ? 'Runtime profiles apply to XSLT; XPath uses Saxon-JS directly.' : 'Choose the XSLT runtime profile';
      toolbarRuntime.querySelectorAll('button').forEach(button => {
        button.disabled = this.isXpath;
        button.title = this.isXpath ? toolbarRuntime.title
          : button.dataset.runtimeProfile === 'cpi' ? 'SAP Integration Suite · Cloud Integration simulation' : 'Standard XSLT runtime';
      });
    }

    const bar = document.getElementById('xpathBar');
    if (bar) bar.style.display = this.isXpath ? '' : 'none';
  }

  updateLabels() {
    const xmlPaneTitle = document.getElementById('xmlPaneTitle');
    const xmlColTabLabel = document.getElementById('xmlColTabLabel');
    const newTitle = this.isXpath ? 'XML Source' : 'Input';

    if (xmlPaneTitle) xmlPaneTitle.textContent = newTitle;
    if (xmlColTabLabel) xmlColTabLabel.textContent = newTitle;

    // Editorial direction B: pane numbers flip with the mode so the 01→02→03
    // sequence reads naturally top-to-bottom in either layout.
    //   XSLT mode:  XML=01   (Transform=02 in center col, Output=03 in right col)
    //   XPath mode: XQuery=01 (XML=02 below it,           Results=03 in right col)
    const xmlPaneNum  = document.getElementById('xmlPaneNum');
    const xpathPaneNum = document.getElementById('xpathPaneNum');
    if (xmlPaneNum)   xmlPaneNum.textContent   = this.isXpath ? '02' : '01';
    if (xpathPaneNum) xpathPaneNum.textContent = '01';

    const consoleTitle = document.querySelector('.console-title');
    if (consoleTitle) {
      consoleTitle.textContent = this.isXpath
        ? 'Console · XPath'
        : 'Console · XSLT';
    }
  }

  updateRunButton() {
    const runBtn = document.getElementById('runBtn');
    if (!runBtn) return;

    if (this.isXpath) {
      runBtn.onclick = () => {
        if (typeof runXPath === 'function') runXPath();
      };
      runBtn.innerHTML = _runBtnHtml('XPATH');
      runBtn.setAttribute('aria-label', 'Run XPath');
    } else {
      runBtn.onclick = () => {
        if (typeof runTransform === 'function') runTransform();
      };
      runBtn.innerHTML = _runBtnHtml('XSLT');
      runBtn.setAttribute('aria-label', 'Run XSLT transform');
    }
    reinitIcons(runBtn);
  }

  updateStatusBar() {
    const modePill = document.getElementById('modePill');
    if (modePill) {
      modePill.textContent = this.isXpath ? 'XPath' : 'XSLT';
      modePill.className = this.isXpath
        ? 'mode-pill mode-xpath'
        : 'mode-pill mode-xslt';
    }
  }

  // XPATH: console below workspace; XSLT: console inside colCenter.
  updateConsolePosition() {
    const console_ = document.getElementById('consolePanel');
    const colCenter = document.getElementById('colCenter');
    const workspace = document.querySelector('.workspace');

    if (!console_ || !colCenter || !workspace) return;

    if (this.isXpath) {
      workspace.insertAdjacentElement('afterend', console_);
    } else {
      colCenter.appendChild(console_);
    }
    // Re-apply saved height after the DOM move so Monaco lays out against the
    // new flex parent (workspace vs colCenter) immediately.
    if (typeof setConsoleHeight === 'function') setConsoleHeight(consoleHeight);
  }

  layout() {
    requestAnimationFrame(() => {
      [eds.xml, eds.xslt, eds.out].forEach(ed => {
        if (ed && typeof ed.layout === 'function') {
          ed.layout();
        }
      });
    });
  }

  trackModeChange(fromMode, toMode) {
    if (typeof window.goatcounter !== 'undefined') {
      window.goatcounter.count({
        path: `mode-${toMode.toLowerCase()}`,
        title: `Switch to ${toMode} mode`
      });
    }
  }

  initializeModels(xsltModel, xpathModel) {
    this.models.xslt = xsltModel;
    this.models.xpath = xpathModel;
  }

  toJSON() {
    return {
      mode: this.mode,
      columnStates: this.columnStates
    };
  }
}

const modeManager = new ModeManager();
window.modeManager = modeManager;

