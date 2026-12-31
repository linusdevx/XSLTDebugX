// Word wrap state per editor — off by default.
const _wrapState = { xml: false, xslt: false, out: false };

function _getPaneEd(which) {
  return which === 'xml'  ? eds.xml
       : which === 'xslt' ? eds.xslt
       : eds.out;
}

function syncWordWrapButton(which) {
  const id = which === 'xml' ? 'wrapToggleXml' : which === 'xslt' ? 'wrapToggleXslt' : 'wrapToggleOut';
  const button = document.getElementById(id);
  if (!button) return;
  button.classList.toggle('active', _wrapState[which]);
  button.setAttribute('aria-pressed', String(_wrapState[which]));
  button.title = which.toUpperCase() + ' word wrap: ' + (_wrapState[which] ? 'on' : 'off');
}

function toggleWordWrap(which) {
  const ed = _getPaneEd(which);
  if (!ed) return;
  _wrapState[which] = !_wrapState[which];
  ed.updateOptions({ wordWrap: _wrapState[which] ? 'on' : 'off' });
  const btnId = which === 'xml' ? 'wrapToggleXml' : which === 'xslt' ? 'wrapToggleXslt' : 'wrapToggleOut';
  syncWordWrapButton(which);
  clog(`${which.toUpperCase()} word wrap ${_wrapState[which] ? 'on' : 'off'}`, 'info');
  void workspaceStore?.setSetting('wordWrap:' + which, _wrapState[which]).catch(() => {});
}

function _restoreWordWrap() {
  ['xml', 'xslt', 'out'].forEach(which => {
    workspaceStore.getSetting('wordWrap:' + which, false).then(on => {
      const ed = _getPaneEd(which);
      if (!ed) return;
      _wrapState[which] = Boolean(on);
      ed.updateOptions({ wordWrap: on ? 'on' : 'off' });
      const btnId = which === 'xml' ? 'wrapToggleXml' : which === 'xslt' ? 'wrapToggleXslt' : 'wrapToggleOut';
      syncWordWrapButton(which);
    }).catch(() => {});
  });
}

function clearPane(which) {
  if (which === 'xml') {
    const model = eds.xml?.getModel();
    if (!model) return;
    const before = model.getValue();
    model.pushStackElement();
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null);
    model.pushStackElement();
    monaco.editor.setModelMarkers(model, 'xsltdebugx', []);
    if (xmlDecorations) { xmlDecorations.clear(); xmlDecorations = null; }
    if (modeManager.isXpath) clearXPathResults();
    else markOutputStale();
    setStatus('Ready', 'ok');
    scheduleSave();
    offerClearUndo(model, before, 'XML');
    clog('Current XML cleared', 'info');
    return;
  }

  const ed = which === 'xslt' ? eds.xslt : eds.out;
  if (!ed) return;
  const wasReadOnly = ed.getRawOptions().readOnly;
  if (wasReadOnly) ed.updateOptions({ readOnly: false });
  // Suppress validation on the empty clear — scheduleSave() below is the save trigger.
  const model = ed.getModel();
  const before = model.getValue();
  model.pushStackElement();
  _withSuppress(['validation'], () => model.pushEditOperations([], [{ range: model.getFullModelRange(), text: '' }], () => null));
  model.pushStackElement();
  offerClearUndo(model, before, which.toUpperCase());
  if (which === 'xslt') markOutputStale();
  if (wasReadOnly) ed.updateOptions({ readOnly: true });
  if (which === 'xslt' && eds.xslt) {
    monaco.editor.setModelMarkers(eds.xslt.getModel(), 'xsltdebugx', []);
    if (xsltDecorations) { xsltDecorations.clear(); xsltDecorations = null; }
    setStatus('Ready', 'ok');
  }
  if (which === 'out') { renderOutputKV({}, {}); resetOutputRunState(); }
  if (which !== 'out') scheduleSave();
  clog(`${which.toUpperCase()} cleared`, 'info');
}

function copyPane(which) {
  const ed = _getPaneEd(which);
  const v  = ed?.getValue() ?? '';
  const label = which.toUpperCase();
  if (!v.trim()) return clog(`${label} pane is empty — nothing to copy`, 'warn');

  const sizeStr = formatFileSize(new Blob([v]).size);
  _clipboardWrite(v, () => {
    clog(`${label} copied to clipboard ✓`, 'success');
    showCopyToast(`✓ Copied ${label} (${sizeStr})`);
  });
}

// XML token regex — cached at module scope.
const _ATTR_VAL   = `"[^"]*"|'[^']*'`;
const _TAG_INNER  = `(?:${_ATTR_VAL}|[^<>])*`;
const _TOKEN_RE   = new RegExp(
  `<\\?[\\s\\S]*?\\?>` +
  `|<!--[\\s\\S]*?-->` +
  `|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>` +
  `|</${_TAG_INNER}>` +
  `|<${_TAG_INNER}>` +
  `|[^<]+`,
  'g'
);

function _tokenizeXML(xml) {
  return (xml.replace(/>\s+</g, '><').trim()).match(_TOKEN_RE) || [];
}

function _indentTokens(tokens) {
  const INDENT = '  ';
  let out = '';
  let depth = 0;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (!tok.trim()) continue;

    const isClose     = tok.startsWith('</');
    const isSelfClose = !isClose && tok.endsWith('/>');
    // PI, comments, CDATA — all start with '<!' or '<?'
    const isPI        = tok.startsWith('<?') || tok.startsWith('<!--') || tok.startsWith('<!');

    if (isClose) {
      depth = Math.max(0, depth - 1);
      out += INDENT.repeat(depth) + tok + '\n';
    } else if (isSelfClose || isPI) {
      out += INDENT.repeat(depth) + tok + '\n';
    } else if (!tok.startsWith('<')) {
      // Text node not already consumed inline — render at current depth.
      out += INDENT.repeat(depth) + tok.trim() + '\n';
    } else {
      // Open tag — look ahead to decide inline vs block formatting.
      const nextTok  = tokens[i + 1];
      const afterTok = tokens[i + 2];

      if (nextTok && nextTok.startsWith('</')) {
        // <tag></tag> — inline empty element
        out += INDENT.repeat(depth) + tok + nextTok + '\n';
        i += 1;
      } else if (nextTok && !nextTok.startsWith('<') && afterTok && afterTok.startsWith('</')) {
        // <tag>text</tag> — inline single text child
        out += INDENT.repeat(depth) + tok + nextTok.trim() + afterTok + '\n';
        i += 2;
      } else if (nextTok && (nextTok.startsWith('<![CDATA[') || nextTok.startsWith('<!--')) && afterTok && afterTok.startsWith('</')) {
        // <tag><![CDATA[...]]></tag> or <tag><!--...--></tag> — keep inline
        out += INDENT.repeat(depth) + tok + nextTok + afterTok + '\n';
        i += 2;
      } else {
        // Check if this is a mixed-content element (text + child elements at
        // the IMMEDIATE child level only — depth 1 relative to current open tag).
        let scanDepth = 1;
        let j = i + 1;
        let hasText = false;
        let hasChildren = false;
        while (j < tokens.length && scanDepth > 0) {
          const t = tokens[j];
          if (t.startsWith('</')) {
            scanDepth--;
            if (scanDepth === 0) break;
          } else if (t.startsWith('<') && !t.endsWith('/>') && !t.startsWith('<?') && !t.startsWith('<!--') && !t.startsWith('<!')) {
            if (scanDepth === 1) hasChildren = true;
            scanDepth++;
          } else if (!t.startsWith('<') && t.trim() && scanDepth === 1) {
            hasText = true;
          }
          j++;
        }
        const hasMixed = hasText && hasChildren;
        if (hasMixed) {
          // Mixed content — render entire element on one line
          let line = INDENT.repeat(depth) + tok;
          for (let k = i + 1; k <= j; k++) {
            line += tokens[k] ?? '';
          }
          out += line + '\n';
          i = j;
        } else if (nextTok && !nextTok.startsWith('<')) {
          // Open tag followed by text, then more children — render text inline with tag
          const trimmed = nextTok.trim();
          out += INDENT.repeat(depth) + tok + (trimmed ? trimmed + ' ' : '') + '\n';
          depth++;
          i += 1;
        } else {
          out += INDENT.repeat(depth) + tok + '\n';
          depth++;
        }
      }
    }
  }
  return out.trim();
}

function prettyXML(xml) {
  try {
    return _indentTokens(_tokenizeXML(xml));
  } catch(e) {
    return xml;
  }
}

function fmtEditor(which) {
  const ed = _getPaneEd(which);
  if (!ed) return;
  const wasReadOnly = ed.getRawOptions().readOnly;
  if (wasReadOnly) ed.updateOptions({ readOnly: false });
  const formatted = prettyXML(ed.getValue());
  // Formatting doesn't change validity — skip the live-validation debounce.
  if (which === 'xml') {
    // Both XML models must stay in sync — format both so switching modes doesn't show stale content.
    _withSuppress(['validation', 'save'], () => {
      if (xmlModelXslt) {
        ed.pushUndoStop();
        xmlModelXslt.setValue(formatted);
        ed.pushUndoStop();
      }
      if (xmlModelXpath) {
        xmlModelXpath.setValue(formatted);
      }
    });
  } else {
    _withSuppress(['validation'], () => {
      ed.pushUndoStop();
      ed.executeEdits('format', [{ range: ed.getModel().getFullModelRange(), text: formatted }]);
      ed.pushUndoStop();
    });
  }
  if (wasReadOnly) ed.updateOptions({ readOnly: true });
  if (which !== 'out') scheduleSave();
  clog(`${which.toUpperCase()} formatted`, 'info');
}
