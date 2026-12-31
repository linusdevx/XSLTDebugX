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
  const source = xml.trim();
  // Internal DTD subsets need a dedicated lexer; leave them intact.
  if (/<!DOCTYPE/i.test(source)) return null;
  const tokens = source.match(_TOKEN_RE) || [];
  return tokens.join('') === source ? tokens : null;
}

// Index immediate children once. Text/CDATA, leaf whitespace, and xml:space
// remain verbatim; only indentation around element-only content is rewritten.
function _xmlTokenStructure(tokens) {
  const root = { children: [], preserve: false, hasText: false, hasElements: false };
  const nodes = new Map();
  const parents = [];
  const stack = [root];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const parent = stack[stack.length - 1];
    parents[index] = parent;
    if (token.startsWith('</')) {
      const name = token.match(/^<\/([^\s>]+)/)?.[1];
      if (stack.length === 1 || parent.name !== name) return null;
      parent.end = index; stack.pop();
    } else if (/^<(?![!?])/.test(token)) {
      const name = token.match(/^<([^\s/>]+)/)?.[1];
      if (!name) return null;
      parent.children.push(index); parent.hasElements = true;
      if (!token.endsWith('/>')) {
        const space = token.match(/\bxml:space\s*=\s*(["'])(preserve|default)\1/)?.[2];
        const node = { name, start: index, end: index, children: [], hasText: false, hasElements: false, preserve: space === 'preserve' || (space !== 'default' && parent.preserve) || name === 'xsl:text' };
        nodes.set(index, node); stack.push(node);
      }
    } else if (token.startsWith('<')) {
      parent.children.push(index);
      if (token.startsWith('<![CDATA[')) parent.hasText = true;
    } else {
      if (token.trim()) parent.hasText = true;
      parent.children.push(index);
    }
  }
  return stack.length === 1 ? { root, nodes, parents } : null;
}

function _indentTokens(tokens) {
  const tree = _xmlTokenStructure(tokens);
  if (!tree) return tokens.join('');
  function render(index, depth) {
    const token = tokens[index], node = tree.nodes.get(index);
    if (!token.trim()) return '';
    const indent = '  '.repeat(depth);
    if (!node) return indent + token;
    if (node.preserve || node.hasText || !node.hasElements) return indent + tokens.slice(index, node.end + 1).join('');
    const children = node.children.map(child => render(child, depth + 1)).filter(Boolean);
    return indent + token + '\n' + children.join('\n') + '\n' + indent + tokens[node.end];
  }
  return tree.root.children.map(index => render(index, 0)).filter(Boolean).join('\n');
}

function minifyXML(xml) {
  const tokens = _tokenizeXML(xml);
  if (!tokens) return xml;
  const tree = _xmlTokenStructure(tokens);
  if (!tree) return xml;
  return tokens.filter((token, index) => {
    if (token.trim()) return true;
    const parent = tree.parents[index];
    return parent !== tree.root && (parent.preserve || parent.hasText || !parent.hasElements);
  }).join('');
}

function prettyXML(xml) {
  try {
    const tokens = _tokenizeXML(xml);
    return tokens ? _indentTokens(tokens) : xml;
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
  try {
    ed.pushUndoStop();
    ed.executeEdits('format', [{ range: ed.getModel().getFullModelRange(), text: formatted }]);
    ed.pushUndoStop();
  } finally {
    if (wasReadOnly) ed.updateOptions({ readOnly: true });
  }
  clog(`${which.toUpperCase()} formatted`, 'info');
}

// Shared formatter used by editor.js and the command palette.
Object.assign(window, { minifyXML });
