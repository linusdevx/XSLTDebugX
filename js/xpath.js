// XPath evaluator + XML editor highlighting.
// Evaluates XPath 3.1 against the XML pane via Saxon-JS.
// Matched nodes get amber decorations; results show in the right-column panel.

let xpathDecorations = null;
let renderedXPathItems = [];

// XPath syntax-highlight overlay tokenization.
// Strings first to prevent keywords inside them matching.
// Sticky regexes (y flag) match only at lastIndex, no per-char src.slice.
const _XPT_RE_STR  = /'[^']*'|"[^"]*"/y;
const _XPT_RE_FN   = /[a-zA-Z_][\w-]*(?::[a-zA-Z_][\w-]*)?\s*(?=\()/y;
const _XPT_RE_ATTR = /@[\w:.-]+/y;
const _XPT_RE_NUM  = /\d+(\.\d+)?/y;
const _XPT_RE_KW   = /(and|or|not|eq|ne|lt|le|gt|ge|div|mod|idiv|return|for|in|if|then|else|every|some|satisfies|instance|of|treat|as|cast|castable|union|intersect|except)\b/y;
const _XPT_RE_SEP  = /\/\/|\//y;
const _XPT_RE_PRED = /[\[\]]/y;
const _XPT_RE_VAR  = /\$[a-zA-Z_][\w.-]*(?::[a-zA-Z_][\w.-]*)?/y;
const _XPT_RE_NODE = /[a-zA-Z_*][\w:.-]*(?:::[a-zA-Z_*][\w:.-]*)?/y;

function _highlightXPath(expr) {
  const overlay = document.getElementById('xpathOverlay');
  if (!overlay) return;
  if (!expr) { overlay.innerHTML = ''; return; }

  const out = [];
  const src = expr;
  const len = src.length;
  let i = 0;

  const tryMatch = (re, cls) => {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m || m.index !== i) return false;
    out.push(`<span class="${cls}">${escHtml(m[0])}</span>`);
    i += m[0].length;
    return true;
  };

  while (i < len) {
    if (tryMatch(_XPT_RE_STR,  'xpt-str'))  continue;
    if (tryMatch(_XPT_RE_FN,   'xpt-fn'))   continue;
    if (tryMatch(_XPT_RE_ATTR, 'xpt-attr')) continue;
    if (tryMatch(_XPT_RE_NUM,  'xpt-num'))  continue;
    if (tryMatch(_XPT_RE_KW,   'xpt-op'))   continue;
    if (tryMatch(_XPT_RE_SEP,  'xpt-sep'))  continue;
    if (tryMatch(_XPT_RE_PRED, 'xpt-pred')) continue;
    if (tryMatch(_XPT_RE_VAR,  'xpt-attr')) continue;
    if (tryMatch(_XPT_RE_NODE, 'xpt-node')) continue;
    out.push(escHtml(src[i]));
    i++;
  }

  overlay.innerHTML = out.join('');
}

// Programmatic value setter — updates value, overlay, and auto-grow height.
function _syncXPathInput(value) {
  const input = document.getElementById('xpathInput');
  if (!input) return;
  input.value = value;
  const bar = document.getElementById('xpathBar');
  const barHidden = !bar || bar.style.display === 'none';
  if (barHidden) {
    // Bar not visible — reset height so it recalculates correctly when shown.
    input.style.height = '';
  } else {
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }
  _highlightXPath(value);
}


const _xpathHistory = [];        // most-recent-first
const _xpathHistoryMax = 20;
let   _xpathHistoryCursor = -1;  // -1 = not browsing history
let   _xpathDraftExpr     = '';  // saves current typed text while browsing

workspaceStore.getSetting('xpathHistory', []).then(saved => {
  if (Array.isArray(saved)) _xpathHistory.push(...saved.slice(0, _xpathHistoryMax));
}).catch(() => {});

function _xpathHistoryPush(expr) {
  if (!expr) return;
  // Move duplicate to front.
  const idx = _xpathHistory.indexOf(expr);
  if (idx !== -1) _xpathHistory.splice(idx, 1);
  _xpathHistory.unshift(expr);
  if (_xpathHistory.length > _xpathHistoryMax) _xpathHistory.length = _xpathHistoryMax;
  _xpathHistoryCursor = -1;
  void workspaceStore.setSetting('xpathHistory', [..._xpathHistory]).catch(error => logError('Could not save XPath history', error));
}

function _xpathHistoryNavigate(direction, input) {
  if (_xpathHistory.length === 0) {
    clog('ƒx  No expression history yet — run an expression first', 'info');
    return;
  }
  if (_xpathHistoryCursor === -1) {
    // Save current draft before browsing.
    _xpathDraftExpr = input.value;
  }
  const prevCursor = _xpathHistoryCursor;
  if (direction === 'up') {
    _xpathHistoryCursor = Math.min(_xpathHistoryCursor + 1, _xpathHistory.length - 1);
  } else {
    _xpathHistoryCursor = Math.max(_xpathHistoryCursor - 1, -1);
  }
  input.value = _xpathHistoryCursor === -1 ? _xpathDraftExpr : _xpathHistory[_xpathHistoryCursor];
  input.style.height = 'auto';
  input.style.height = input.scrollHeight + 'px';
  _highlightXPath(input.value);
  const len = input.value.length;
  input.setSelectionRange(len, len);
  if (_xpathHistoryCursor !== prevCursor) {
    if (_xpathHistoryCursor === -1) {
      clog(`ƒx  History: back to current draft`, 'info');
    } else {
      clog(`ƒx  History ${_xpathHistoryCursor + 1}/${_xpathHistory.length}: ${_xpathHistory[_xpathHistoryCursor]}`, 'info');
    }
    scheduleSave();
  }
}

let modeSwitchPending = false;

async function toggleXPath() {
  if (modeSwitchPending) return false;
  const nextMode = modeManager.isXpath ? 'XSLT' : 'XPATH';
  modeSwitchPending = true;
  try {
    await flushPendingSave();
    return modeManager.setMode(nextMode);
  } catch (error) {
    if (sessionController?.getCurrentSession()) {
      clog(`Mode switch blocked until the current item is saved: ${error.message}`, 'error');
    }
    return false;
  } finally {
    modeSwitchPending = false;
  }
}

function clearXPathHighlights() {
  if (xpathDecorations) {
    try { xpathDecorations.clear(); } catch(e) {}
    xpathDecorations = null;
  }
}

// Convert a character offset to { line, col } (1-based).
// When called many times against the same `src`, pass `newlineIdx` from
// _buildNewlineIndex(src) so each translation is O(log N) binary search.
function _offsetToLineCol(src, offset, newlineIdx) {
  if (!newlineIdx) {
    const before = src.substring(0, offset);
    const lines  = before.split('\n');
    return { line: lines.length, col: lines[lines.length - 1].length + 1 };
  }
  let lo = 0, hi = newlineIdx.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (newlineIdx[mid] < offset) lo = mid + 1; else hi = mid;
  }
  const line      = lo + 1;
  const lineStart = lo === 0 ? 0 : newlineIdx[lo - 1] + 1;
  return { line, col: offset - lineStart + 1 };
}

// Find the character offset of the Nth occurrence of a tag-open. Requires the
// character after the tag name to be whitespace, >, or / so that <Item does
// not match <ItemDetail.
function _nthTagOpen(src, tag, n) {
  const scan = _blankInsensitive(src);
  const re = new RegExp(`<${_escRe(tag)}(?=[\\s>/])`, 'g');
  let count = 0;
  let m;
  while ((m = re.exec(scan)) !== null) {
    count++;
    if (count === n) return m.index;
  }
  return -1;
}

// Replace comments and CDATA with same-length spaces so tag-shaped strings
// inside them don't bump regex occurrence counters.
function _blankInsensitive(src) {
  return src.replace(
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g,
    m => ' '.repeat(m.length)
  );
}

// Find the source range {startOffset, endOffset} for a matched element.
function _findNodeRange(xmlSrc, el, occurrenceIndex) {
  return _findNodeRangeForTag(xmlSrc, el.nodeName, occurrenceIndex);
}

// Tag-keyed range finder. Walks the Nth open tag, skips attribute quotes,
// then tracks nest depth via two regexes to find the matching close tag.
function _findNodeRangeForTag(xmlSrc, tag, occurrenceIndex) {
  const openOffset = _nthTagOpen(xmlSrc, tag, occurrenceIndex);
  if (openOffset === -1) return null;

  // Walk to end of opening tag, respecting attribute quotes.
  let i = openOffset + tag.length + 1;
  let inDouble = false, inSingle = false;
  while (i < xmlSrc.length) {
    const ch = xmlSrc[i];
    if (!inDouble && !inSingle) {
      if (ch === '"')  { inDouble = true; i++; continue; }
      if (ch === "'")  { inSingle = true; i++; continue; }
      if (ch === '>')  { i++; break; }
    } else if (inDouble && ch === '"') { inDouble = false; }
      else if (inSingle && ch === "'") { inSingle = false; }
    i++;
  }
  const openTagEnd = i;

  // Self-closing
  if (xmlSrc[i - 2] === '/') {
    return { startOffset: openOffset, endOffset: openTagEnd };
  }

  const scan    = _blankInsensitive(xmlSrc);
  let depth = 1, j = openTagEnd;
  const escTag  = _escRe(tag);
  const openRe  = new RegExp(`<${escTag}(?=[\\s>/])`, 'g');
  const closeRe = new RegExp(`<\\/${escTag}(?=[\\s>])`, 'g');

  while (depth > 0) {
    openRe.lastIndex  = j;
    closeRe.lastIndex = j;
    const nextOpen  = openRe.exec(scan);
    const nextClose = closeRe.exec(scan);

    if (!nextClose) break;

    if (nextOpen && nextOpen.index < nextClose.index) {
      depth++;
      j = nextOpen.index + nextOpen[0].length;
    } else {
      depth--;
      if (depth === 0) {
        const closeEnd = xmlSrc.indexOf('>', nextClose.index);
        return {
          startOffset: openOffset,
          endOffset:   closeEnd === -1 ? nextClose.index + nextClose[0].length : closeEnd + 1,
        };
      }
      j = nextClose.index + nextClose[0].length;
    }
  }

  // Fallback: just the opening tag.
  return { startOffset: openOffset, endOffset: openTagEnd };
}

// Sorted array of newline offsets — feeds _offsetToLineCol's binary-search path.
function _buildNewlineIndex(src) {
  const idx = [];
  for (let i = 0; i < src.length; i++) {
    if (src.charCodeAt(i) === 10) idx.push(i);
  }
  return idx;
}

// Apply Monaco highlight decorations for all matched nodes.
function _highlightMatchedNodes(items, xmlSrc) {
  clearXPathHighlights();
  if (!eds.xml || !items.length) return;

  const decorations = [];
  // Precompute newline offsets once so _offsetToLineCol can binary-search.
  const newlineIdx = _buildNewlineIndex(xmlSrc);

  // Occurrence index resolved per DOM node identity — a shared tagCounts dict
  // would mis-count when results contain both an element and its text/attr
  // children (the same owner gets counted across branches).
  // Memoize same-tag siblings per (doc, tag) so getElementsByTagName isn't
  // called once per item.
  const sameTagCache = new Map();
  const _sameTagSiblings = owner => {
    const tag = owner.nodeName;
    const doc = owner.ownerDocument;
    const key = doc ? `${tag}\0doc` : tag;
    let arr = sameTagCache.get(key);
    if (!arr) {
      arr = doc ? [...doc.getElementsByTagName(tag)] : [owner];
      sameTagCache.set(key, arr);
    }
    return arr;
  };

  items.forEach(item => {
    if (!item || typeof item !== 'object') return; // skip atomics

    // Resolve owner element + any text/attr-specific hover prefix.
    let owner = null, hoverPrefix = null, isAttr = false, isText = false;
    if (item.nodeType === 1)      { owner = item; }
    else if (item.nodeType === 3) { owner = item.parentNode?.nodeType === 1 ? item.parentNode : null; isText = true; }
    else if (item.nodeType === 2) { owner = item.ownerElement; hoverPrefix = `attr \`${item.name}\``; isAttr = true; }
    if (!owner) return;

    // 1-based source-order occurrence among same-tag elements in the SAME
    // document Saxon parsed (parse-xml($xml) in runXPath).
    const occ = _sameTagSiblings(owner).indexOf(owner) + 1;
    if (occ < 1) return;

    const range = _findNodeRange(xmlSrc, owner, occ);
    if (!range) return;

    if (isText || isAttr) {
      const { line } = _offsetToLineCol(xmlSrc, range.startOffset, newlineIdx);
      decorations.push(_makeLineDecoration(
        line,
        hoverPrefix ? `**XPath match** ${hoverPrefix}` : null
      ));
      return;
    }

    // Element node → full range highlight.
    const tag   = owner.nodeName;
    const start = _offsetToLineCol(xmlSrc, range.startOffset, newlineIdx);
    const end   = _offsetToLineCol(xmlSrc, range.endOffset - 1, newlineIdx);
    if (start.line === end.line) {
      decorations.push({
        range: new monaco.Range(start.line, start.col, start.line, end.col + 1),
        options: {
          className: 'xf-xpath-match-inline',
          glyphMarginClassName: 'xf-xpath-match-glyph',
          glyphMarginHoverMessage: { value: `**XPath match** \`<${tag}>\`` },
        }
      });
    } else {
      for (let ln = start.line; ln <= end.line; ln++) {
        decorations.push(_makeLineDecoration(
          ln,
          ln === start.line ? `**XPath match** \`<${tag}>\`` : null
        ));
      }
    }
  });

  if (!decorations.length) return;
  xpathDecorations = eds.xml.createDecorationsCollection(decorations);
  eds.xml.revealLineInCenter(decorations[0].range.startLineNumber);
}

function _makeLineDecoration(line, hoverMsg) {
  return {
    range: new monaco.Range(line, 1, line, 1),
    options: {
      isWholeLine: true,
      className:            'xf-xpath-match-bg',
      glyphMarginClassName: 'xf-xpath-match-glyph',
      ...(hoverMsg ? { glyphMarginHoverMessage: { value: hoverMsg } } : {}),
    }
  };
}

function _xpathSerializeItem(item) {
  if (item === null || item === undefined) return { text: '(empty)', type: 'atomic' };
  if (typeof item === 'object' && item.nodeType) {
    try {
      // Document node (nodeType 9) — unwrap to its document element.
      const target = item.nodeType === 9 ? item.documentElement : item;

      // Namespace declarations and text whitespace are part of the result.
      // Keep the serializer's valid XML intact for display and copying.
      const text = new XMLSerializer().serializeToString(target);
      return { text, type: item.nodeType === 3 ? 'text' : 'node' };
    } catch(e) {
      return { text: String(item), type: 'node' };
    }
  }
  // Saxon-JS XDM arrays arrive as JS arrays, maps as plain objects.
  // String() would produce "[object Object]" — render a JSON-like form instead.
  if (Array.isArray(item)) {
    try { return { text: JSON.stringify(item, null, 2), type: 'atomic' }; } catch(_) {}
  }
  if (typeof item === 'object') {
    try { return { text: JSON.stringify(item, null, 2), type: 'atomic' }; } catch(_) {}
  }
  return { text: String(item), type: 'atomic' };
}

function _xpathNormalise(result) {
  if (result === null || result === undefined) return [];
  if (Array.isArray(result)) return result;
  return [result];
}

// Saxon-JS copies namespace bindings into an ordinary object. Give the valid
// __proto__ prefix an internal alias, without changing the user's expression.
function prepareXPathForSaxon(expression, namespaces) {
  if (!Object.hasOwn(namespaces, '__proto__')) return { expression, namespaces };
  let alias = 'xdProto';
  while (Object.hasOwn(namespaces, alias) || expression.includes(alias + ':')) alias += '_';
  const safeNamespaces = Object.create(null);
  for (const [prefix, uri] of Object.entries(namespaces)) {
    if (prefix !== '__proto__') safeNamespaces[prefix] = uri;
  }
  safeNamespaces[alias] = namespaces.__proto__;
  const names = /[\p{L}\p{Nl}_\u200C\u200D][\p{L}\p{N}\p{M}_.\-\u00B7\u200C\u200D\u203F\u2040]*/uy;
  let rewritten = '', quote = '', comments = 0;
  for (let i = 0; i < expression.length;) {
    const char = expression[i], pair = expression.slice(i, i + 2);
    if (quote) {
      rewritten += char; i++;
      if (char === quote) {
        if (expression[i] === quote) rewritten += expression[i++];
        else quote = '';
      }
      continue;
    }
    if (pair === '(:') { comments++; rewritten += pair; i += 2; continue; }
    if (comments) {
      if (pair === ':)') { comments--; rewritten += pair; i += 2; }
      else rewritten += expression[i++];
      continue;
    }
    if (char === '"' || char === "'") { quote = char; rewritten += char; i++; continue; }
    if (pair === 'Q{') {
      const end = expression.indexOf('}', i + 2);
      if (end === -1) { rewritten += expression.slice(i); break; }
      rewritten += expression.slice(i, end + 1); i = end + 1; continue;
    }
    names.lastIndex = i;
    const name = names.exec(expression);
    if (name) {
      i += name[0].length;
      rewritten += name[0] === '__proto__' && expression[i] === ':' && expression[i + 1] !== ':' ? alias : name[0];
    } else rewritten += expression[i++];
  }
  return { expression: rewritten, namespaces: safeNamespaces };
}

function runXPath() {
  if (!guardReady()) return;
  if (!modeManager.isXpath) return;

  document.body.classList.add('running');

  const input = document.getElementById('xpathInput');
  const expr  = input?.value?.trim();
  if (!expr) {
    clog('ƒx  Expression is empty — type an XPath expression and press Run', 'warn');
    document.body.classList.remove('running');
    return;
  }

  const xmlSrc = eds.xml?.getValue() ?? '';

  const colRight = document.getElementById('colRight');
  if (colRight?.classList.contains('collapsed')) {
    colRight.classList.remove('collapsed');
    syncWorkspaceViewButtons();
    void restorePaneLayout();
    setTimeout(() => { eds.xml?.layout(); eds.xslt?.layout(); eds.out?.layout(); }, 250);
  }

  clearXPathHighlights();

  if (!xmlSrc.trim()) {
    clog('ƒx  XML Source is empty — add XML input first', 'warn');
    _showXPathResults([], 'XML Source is empty — add XML input first', true);
    document.body.classList.remove('running');
    return;
  }

  const xmlCheck = validateXML(xmlSrc);
  if (!xmlCheck.ok) {
    const xmlErr = `XML error at line ${xmlCheck.line}: ${xmlCheck.message}`;
    clog(`ƒx  ${xmlErr}`, 'error');
    _showXPathResults([], xmlErr, true);
    document.body.classList.remove('running');
    return;
  }

  clog(`ƒx  ${expr}`, 'info');
  window.goatcounter?.count({ path: 'run-xpath', title: 'Run XPath' });
  _xpathHistoryPush(expr);

  // Show spinner immediately, keep for at least 300ms.
  const _btn = document.getElementById('runBtn');
  const _xpathRunStart = performance.now();
  const _MIN_SPINNER_MS = 300;
  if (_btn) {
    _btn.disabled = true;
    _btn.innerHTML = `${typeof _RUN_BTN_SPINNER !== 'undefined' ? _RUN_BTN_SPINNER : ''} Running… <span class="kbd">${_KBD_RUN}</span>`;
  }

  const _resetXPathBtn = () => {
    if (!_btn) return;
    const elapsed = performance.now() - _xpathRunStart;
    const restore = () => {
      _btn.disabled = false;
      // Delegate to mode manager — user may have flipped to XSLT during the
      // spinner window. Hardcoding _btn.onclick = runXPath would silently
      // break Run after the flip.
      modeManager.updateRunButton();
    };
    const remaining = _MIN_SPINNER_MS - elapsed;
    if (remaining > 0) setTimeout(restore, remaining);
    else restore();
  };

  try {
    const t0      = performance.now();
    const NS = getXPathNamespaces();
    const prepared = prepareXPathForSaxon(expr, NS);
    const docNode = SaxonJS.XPath.evaluate('parse-xml($xml)', [], { params: { xml: xmlSrc } });
    const raw     = SaxonJS.XPath.evaluate(prepared.expression, docNode, { namespaceContext: prepared.namespaces });
    const elapsed = (performance.now() - t0).toFixed(1);
    const items   = _xpathNormalise(raw);

    if (items.length === 0) {
      clog(`ƒx  No matches  ·  ${elapsed}ms`, 'info');
    } else {
      const nodeCount   = items.filter(x => x && typeof x === 'object' && x.nodeType === 1).length;
      const textCount   = items.filter(x => x && typeof x === 'object' && x.nodeType === 3).length;
      const attrCount   = items.filter(x => x && typeof x === 'object' && x.nodeType === 2).length;
      const atomicCount = items.length - nodeCount - textCount - attrCount;
      const parts = [];
      if (nodeCount)   parts.push(`${nodeCount} element${nodeCount  !== 1 ? 's' : ''}`);
      if (textCount)   parts.push(`${textCount} text${textCount     !== 1 ? 's' : ''}`);
      if (attrCount)   parts.push(`${attrCount} attr${attrCount     !== 1 ? 's' : ''}`);
      if (atomicCount) parts.push(`${atomicCount} value${atomicCount !== 1 ? 's' : ''}`);
      clog(`ƒx  ${items.length} match${items.length !== 1 ? 'es' : ''}  ·  ${parts.join(', ')}  ·  ${elapsed}ms`, 'success');
    }

    _highlightMatchedNodes(items, xmlSrc);

    _showXPathResults(items, null, false);

  } catch(e) {
    const msg = (e.message || String(e)).split('\n')[0];
    clog(`ƒx  ${msg}`, 'error');
    _showXPathResults([], msg, true);
  } finally {
    _resetXPathBtn();
    document.body.classList.remove('running');
  }
}

// Build an absolute XPath for a DOM element node.
// indexed=true  → /Orders/Order[2]/Amount  (positional, exact)
// indexed=false → /Orders/Order/Amount     (general, pattern)
function _buildXPathFromNode(el, indexed = true) {
  const parts = [];
  let node = el;
  while (node && node.nodeType === 1) {
    const tag      = node.nodeName;
    const siblings = node.parentNode
      ? [...node.parentNode.children].filter(c => c.nodeName === tag)
      : [node];
    const idx = siblings.indexOf(node) + 1;
    parts.unshift(
      indexed && siblings.length > 1 ? `${tag}[${idx}]` : tag
    );
    node = node.parentNode;
  }
  return '/' + parts.join('/');
}

// Public: get XPath at current cursor position in the XML editor.
// Returns { indexed, general } — both absolute XPath strings, or null.
function getXPathAtCursor(editor) {
  const model  = editor.getModel();
  const pos    = editor.getPosition();
  const offset = model.getOffsetAt(pos);
  const src    = model.getValue();
  const domNode = _getXPathDomNodeAtOffset(src, offset);
  if (!domNode) return null;
  return {
    indexed: _buildXPathFromNode(domNode, true),
    general: _buildXPathFromNode(domNode, false),
  };
}

// Find the element at a character offset in raw XML source.
function _getXPathDomNodeAtOffset(xmlSrc, offset) {
  const parser = new DOMParser();
  const doc    = parser.parseFromString(xmlSrc, 'application/xml');
  if (getXMLParseError(doc)) return null;

  const scanSrc = _blankInsensitive(xmlSrc);

  const tagRe = /<([\w:.-]+)(?=[\s>/])/g;
  let m;
  const tagOccurrences = Object.create(null);
  let bestTag = null, bestOcc = 0, bestStart = -1;

  while ((m = tagRe.exec(scanSrc)) !== null) {
    const tag = m[1];
    if (tag.startsWith('/') || tag.startsWith('?') || tag.startsWith('!')) continue;
    tagOccurrences[tag] = (tagOccurrences[tag] || 0) + 1;
    const occ   = tagOccurrences[tag];
    const range = _findNodeRangeForTag(xmlSrc, tag, occ);
    if (!range) continue;
    if (offset >= range.startOffset && offset <= range.endOffset) {
      if (range.startOffset >= bestStart) {
        bestTag = tag; bestOcc = occ; bestStart = range.startOffset;
      }
    }
  }

  if (!bestTag) return null;
  const allNodes = [...doc.getElementsByTagName('*')].filter(el => el.nodeName === bestTag);
  return allNodes[bestOcc - 1] ?? null;
}

// Render results panel.
// Async because monaco.editor.colorize() returns a Promise.
// Generation counter prevents a slow first run overwriting a faster second run.
let _showXPathGen = 0;
let _lastXPathRenderArgs = null; // saved for re-colorize on theme switch
async function _showXPathResults(items, errorMsg, isError) {
  const gen = ++_showXPathGen;
  // Pin the XML model active when this run started. eds.xml may swap during
  // the await for monaco.editor.colorize() if the user flips modes — we'd then
  // attach decorations to the wrong document.
  const xmlModelAtStart = eds.xml?.getModel?.() ?? null;
  _lastXPathRenderArgs = { items, errorMsg, isError };
  const bodyWrap = document.getElementById('xpathResultsBodyWrap');
  const body    = document.getElementById('xpathResultsBody');
  const countEl = document.getElementById('xpathMatchCount');

  // Reveal real content (hides the empty-state overlay).
  bodyWrap?.classList.add('has-content');
  // Only minimise output section if visible (it's hidden in XPath mode).
  const outSec = document.getElementById('outputSection');
  if (outSec && outSec.style.display !== 'none') {
    outSec.classList.add('xpath-minimized');
    setTimeout(() => { eds.out?.layout(); }, 250);
  }

  const headerCount = document.getElementById('xpathHeaderCount');
  const _setHeaderCount = (text, cls) => {
    if (!headerCount) return;
    headerCount.textContent = text;
    headerCount.className = 'xpath-header-count' + (cls ? ' ' + cls : '');
    headerCount.style.display = text ? '' : 'none';
  };

  if (isError) {
    renderedXPathItems = [];
    if (countEl) { countEl.textContent = 'Error'; countEl.className = 'xpath-match-count has-error'; }
    if (body) body.innerHTML = `<div class="xpath-error">${escHtml(errorMsg)}</div>`;
    _setHeaderCount('Error', 'has-error');
    return;
  }

  const n = items.length;
  if (countEl) { countEl.textContent = `${n} match${n !== 1 ? 'es' : ''}`; countEl.className = n > 0 ? 'xpath-match-count has-results' : 'xpath-match-count'; }
  _setHeaderCount(`${n} match${n !== 1 ? 'es' : ''}`, n > 0 ? 'has-results' : '');

  if (n === 0) {
    renderedXPathItems = [];
    if (body) body.innerHTML = '<div class="xpath-no-results">No matches found for this expression.</div>';
    return;
  }

  const serialized = items.map(item => _xpathSerializeItem(item));

  // Colorize node/text items via Monaco's XML tokenizer — same colours as editors.
  const colorized = await Promise.all(serialized.map(async ({ text, type }) => {
    if ((type === 'node' || type === 'text') && typeof monaco !== 'undefined') {
      try {
        return await monaco.editor.colorize(text, 'xml', { tabSize: 2 })
          .then(html => html.replace(/<br\s*\/?>\s*$/, ''));
      } catch(e) {
        console.warn('[colorize]', e);
        return escHtml(text);
      }
    }
    return escHtml(text);
  }));

  // Bail if a newer run started while awaiting colorize, or user switched modes.
  if (gen !== _showXPathGen) return;
  if (eds.xml?.getModel?.() !== xmlModelAtStart) {
    clearXPathHighlights();
    return;
  }

  if (!body) return;
  renderedXPathItems = serialized;
  body.innerHTML = serialized.map(({ type }, i) => {
    const typeLabel = type === 'node' ? 'Node' : type === 'text' ? 'Text' : 'Value';
    return `<div class="xpath-result-item">
      <span class="xpath-result-num">${i + 1}</span>
      <pre class="xpath-result-content">${colorized[i]}</pre>
      <span class="xpath-result-type ${type}">${typeLabel}</span>
    </div>`;
  }).join('');
}

function clearXPathResults() {
  renderedXPathItems = [];
  // Increment gen so any in-flight async _showXPathResults call aborts at
  // the gen check before writing to the DOM.
  _showXPathGen++;
  clearXPathHighlights();
  _lastXPathRenderArgs = null;
  // Restore empty-state overlay (hides rendered results without removing the panel).
  document.getElementById('xpathResultsBodyWrap')?.classList.remove('has-content');
  const body = document.getElementById('xpathResultsBody');
  if (body) body.innerHTML = '';
  const countEl = document.getElementById('xpathMatchCount');
  if (countEl) { countEl.textContent = '0 matches'; countEl.className = 'xpath-match-count'; }
  document.getElementById('outputSection')?.classList.remove('xpath-minimized');
  const headerCount = document.getElementById('xpathHeaderCount');
  if (headerCount) { headerCount.style.display = 'none'; headerCount.textContent = ''; }
  setTimeout(() => { eds.out?.layout(); }, 250);
}

// monaco.editor.colorize() bakes theme-specific mtk* palette indices into the HTML.
// On theme change those palette entries remap, leaving stale HTML with wrong colours.
function refreshXPathColors() {
  const bodyWrap = document.getElementById('xpathResultsBodyWrap');
  if (!bodyWrap?.classList.contains('has-content') || !_lastXPathRenderArgs) return;
  const { items, errorMsg, isError } = _lastXPathRenderArgs;
  _showXPathResults(items, errorMsg, isError);
}

function restoreOutputSection() {
  document.getElementById('outputSection')?.classList.remove('xpath-minimized');
  // Mirror the minimisation done during XPath run.
  document.getElementById('xpathResultsBodyWrap')?.classList.remove('has-content');
  clearXPathHighlights();
}

function clearXPathInput() {
  _xpathHistoryCursor = -1;
  const input = document.getElementById('xpathInput');
  if (input) { input.value = ''; input.style.height = 'auto'; _highlightXPath(''); input.focus(); }
  clearXPathResults();
  renderXPathHints(null);
  scheduleSave();
}

function renderXPathHints(hints) {
  const strip = document.getElementById('xpathHintsStrip');
  if (!strip) return;

  if (!hints || hints.length === 0) {
    strip.style.display = 'none';
    strip.classList.remove('expanded');
    strip.innerHTML = '';
    return;
  }

  strip.innerHTML = '';
  strip.classList.remove('expanded');

  const label = document.createElement('span');
  label.className = 'xpath-hint-label';
  label.textContent = 'Try:';
  strip.appendChild(label);

  hints.forEach(hint => {
    // Each hint is "expression — description", split on em dash.
    const dashIdx = hint.lastIndexOf('—');
    const expr = dashIdx >= 0 ? hint.slice(0, dashIdx).trim() : hint.trim();
    const desc = dashIdx >= 0 ? hint.slice(dashIdx + 1).trim() : '';

    const chip = document.createElement('button');
    chip.className = 'xpath-hint-chip';
    chip.textContent = expr;
    chip.title = desc ? `${expr}\n\n${desc}` : expr;
    chip.addEventListener('click', () => {
      if (typeof _syncXPathInput === 'function') _syncXPathInput(expr);
      else {
        const input = document.getElementById('xpathInput');
        if (input) { input.value = expr; _highlightXPath(expr); }
      }
      if (typeof runXPath === 'function') runXPath();
    });
    strip.appendChild(chip);
  });

  // Chevron toggle — only visible when chips wrap beyond one row.
  const toggle = document.createElement('button');
  toggle.className = 'xpath-hints-toggle';
  toggle.title = 'Show more hints';
  toggle.innerHTML = '<i data-lucide="chevron-down" width="12" height="12"></i>';
  toggle.addEventListener('click', () => {
    const isExpanded = strip.classList.toggle('expanded');
    toggle.classList.toggle('expanded', isExpanded);
    toggle.title = isExpanded ? 'Show less' : 'Show more hints';
  });
  strip.appendChild(toggle);
  reinitIcons(toggle);

  strip.style.display = 'flex';
}

function copyXPathInput() {
  const expr = document.getElementById('xpathInput')?.value?.trim();
  if (!expr) return clog('XPath bar is empty — nothing to copy', 'warn');
  _clipboardWrite(expr, () => {
    clog(`ƒx  Expression copied to clipboard ✓`, 'success');
    showCopyToast('✓ Copied XPath expression');
  });
}

function copyXPathResults() {
  const body = document.getElementById('xpathResultsBody');
  if (!body) return;
  const items = renderedXPathItems;
  const text  = items.map((item, i) => `[${i + 1}] ${item.text}`)
                     .join('\n' + '─'.repeat(40) + '\n');
  if (!text.trim()) return clog('XPath results are empty — nothing to copy', 'warn');

  const count = items.length;
  _clipboardWrite(text, () => {
    clog('XPath results copied to clipboard ✓', 'success');
    showCopyToast(`✓ Copied ${count} result${count !== 1 ? 's' : ''}`);
  });
}

// XPath namespace bindings and detection.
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
    if (prefix === 'xmlns' || (Object.hasOwn(BUILTIN_XPATH_NAMESPACES, prefix) && BUILTIN_XPATH_NAMESPACES[prefix] !== uri)) { error = 'Built-in namespace prefixes cannot be rebound.'; break; }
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
  if (getXMLParseError(doc)) { showToast('Fix XML errors before detecting namespaces.', { tone: 'warning' }); return; }
  const known = new Map(namespaceRows.filter(row => row.prefix.trim()).map(row => [row.prefix.trim(), row.uri.trim()]));
  const bindings = new Map();
  for (const element of doc.getElementsByTagName('*')) {
    for (const attr of element.attributes) {
      if (attr.name !== 'xmlns' && !attr.name.startsWith('xmlns:')) continue;
      if (!attr.value) continue;
      let prefix = attr.name === 'xmlns' ? 'ns' : attr.localName;
      if (Object.hasOwn(BUILTIN_XPATH_NAMESPACES, prefix)) continue;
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

document.addEventListener('DOMContentLoaded', () => {
  renderXPathNamespaces();
  const namespaces = document.getElementById('xpathNamespaces');
  if (namespaces) namespaces.ontoggle = () => { if (namespaces.open && !namespaceRows.length) detectXPathNamespaces(); };
});

// Existing namespace Add control calls this API from its HTML handler.
Object.assign(window, { addXPathNamespace });
