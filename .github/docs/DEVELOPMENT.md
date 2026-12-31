# XSLTDebugX Development Guide

Local development and testing for the SAP CPI / Integration Suite XSLT debugger, CPI Helper trace imports, Standard XSLT runtime, and XPath 3.1 mode. See the [README](../../README.md) for workflows and [privacy](../../README.md#privacy-and-client-data).

## Table of Contents

- [Local Setup](#local-setup)
- [Running the App Locally](#running-the-app-locally)
- [Debugging in Browser](#debugging-in-browser)
- [Making Changes](#making-changes)
- [Testing Checklist](#testing-checklist)
- [Troubleshooting](#troubleshooting)
- [Performance Tips](#performance-tips)

---

## Local Setup

### Prerequisites

- **Git** — for cloning the repo
- **A static HTTP server** — see [Running the App Locally](#running-the-app-locally)
- **A modern browser** — Chrome, Firefox, Safari, or Edge
- **Node.js 24 and npm** — recommended, matching CI; required to install dependencies and generate the browser execution worker. Vite supports Node.js 20.19+ on the 20.x line or 22.12+ on later supported releases.

### Clone the Repository

```bash
git clone https://github.com/linusdevx/XSLTDebugX.git
cd XSLTDebugX
```

Run `npm install` once, then `npm run serve`. The serve lifecycle generates `lib/execution-worker.js` before starting the static server; a full production build is not required for source development.

---

## Running the App Locally

Use `npm run serve` for source development. Before using another static server below, install dependencies and run `node scripts/build-worker.mjs` to generate the worker. Production preview uses `npm run build` followed by `npm run preview`.

### Option 1: npm run serve (recommended)

After running `npm install` once, use the script defined in `package.json`:

```bash
npm run serve
# Generates the execution worker, then runs `http-server -p 8000 -c-1`
# Accepting connections at http://localhost:8000
```

### Option 2: Node.js + serve (global)

```bash
npm install -g serve  # One-time setup
serve .
# Output: Accepting connections at http://localhost:3000
```

### Option 3: Python 3

```bash
python -m http.server 8000
# Serving HTTP on 0.0.0.0 port 8000 (http://localhost:8000/)
```

### Option 4: PHP

```bash
php -S localhost:8000
# Development Server started at http://localhost:8000
```

### Option 5: VS Code Live Server Extension

1. Install extension: `ritwickdey.LiveServer`
2. Right-click `index.html` → **Open with Live Server**
3. Browser opens automatically at `http://127.0.0.1:5500`

### Verify It Works

1. Open the served URL in your browser (e.g., `http://localhost:8000`)
2. Press `F12` to open DevTools → **Console** tab
3. You should see no red errors, and the app should be fully interactive
4. Click **Examples** → select a transform example → press **Ctrl+Enter**
5. Verify output appears and no console errors appear

---

## Debugging in Browser

### Opening DevTools

| OS | Shortcut |
|---|---|
| Windows/Linux | `F12` or `Ctrl+Shift+I` |
| macOS | `Cmd+Option+I` |

### Console Logging

XSLTDebugX logs via the `clog()` function:

```javascript
clog('My message', 'info');      // Blue info
clog('Success!', 'success');     // Green success
clog('Warning', 'warn');         // Amber warning
clog('Error occurred', 'error'); // Red error
```

All messages appear in the app's **Console** panel (bottom of the app) and in DevTools Console.

### Console Panel in XSLTDebugX

The built-in console shows:
- Transform status, errors, messages
- `xsl:message` output from stylesheets
- `clog()` entries from JavaScript
- Interactive filters (Info, Success, Warn, Error)
- Search box to filter messages
- Minimize/maximize button

### Breakpoints & Stepping

Set breakpoints in DevTools **Debugger** tab:

```javascript
// In js/transform.js
function runTransform() {
  if (!saxonReady) { ... }
  // Click the line number gutter to set a breakpoint
  const btn = document.getElementById('runBtn');
  // ... step through with F10
}
```

### Inspecting State

In the DevTools Console, access global variables directly:

```javascript
// Check editor state
> eds
{ xml: Editor, xslt: Editor, out: Editor }

// Check current XML content
> eds.xml.getValue()
"<?xml version="1.0"?>..."

// Check if Saxon is ready
> saxonReady
true

// Check stored headers/properties
> kvData
{ headers: [{id: 1, name: 'X-Custom', value: 'test'}, ...], properties: [...] }

// Check current runtime profile
> runtimeProfile
"cpi"  // or "standard"

// Check active session (null = quick playground)
> sessionController.getCurrentSession()
{ id: "sess_abc", title: "My Mapping", ... }

// Check IndexedDB sessions
> await workspaceStore.listSessions({ type: 'xslt' })
[{ id: "sess_abc", title: "My Mapping", source: {...} }, ...]

// Check XPath history
> _xpathHistory
["//element", "//element[@attr]", ...]
```

### Network Tab

Check that vendor libraries load correctly:

| Resource | Expected Source | Cache |
|---|---|---|
| `lib/SaxonJS2.js` | Local file | No cache |
| `index.html` | Local file | No cache |
| `css/style.css` | Local file | No cache |
| `js/*.js` | Local files | No cache |
| `pako.min.js` | `cdnjs.cloudflare.com` (gzip for share-URL payloads) | CDN cache |
| Monaco loader (`vs/loader.js`) + worker chunks | `cdn.jsdelivr.net/npm/monaco-editor@0.52.0/…` | CDN cache |
| Lucide icons | `cdn.jsdelivr.net/npm/lucide@1.34.0/…` | CDN cache |

**Under Cloudflare Pages** (production deployment):
- App code (`/js/*`, `/css/*`) — `Cache-Control: no-store`
- Vendor (`/lib/*`) — `Cache-Control: public, max-age=604800` (7 days)

### Storage Tab (IndexedDB + localStorage)

View persisted workspace data:

**IndexedDB (primary — workspace sessions, folders, settings):**
1. DevTools → **Application** tab
2. Left sidebar → **Storage** → **IndexedDB** → **xsltdebugx-workspace**
3. Explore object stores: `sessions`, `folders`, `drafts`, `settings`, `trash`

**localStorage (preferences only — theme):**
1. DevTools → **Application** tab → **localStorage**
2. The legacy `xdebugx-session-v1` quick-playground draft key is abandoned — it is not read by the current app (drafts live in IndexedDB)

Inspect via console:
```javascript
// List all workspace sessions
await workspaceStore.listSessions({ type: 'xslt' });
// Get the XSLT quick-playground draft
await workspaceStore.getDraft('draft-xslt');
// Get a setting
await workspaceStore.getSetting('explorerOpen', true);
// Storage usage
await workspaceStore.getStorageStatus();
```

Clear workspace for a fresh start:
```javascript
// In DevTools Console
await workspaceStore.deleteDatabase();
location.reload();
```

Note: the last transform output is **not** stored — it's recomputed on demand.

---

## Making Changes

### Typical Workflow

1. **Start local server** (see [Running the App Locally](#running-the-app-locally))
2. **Open app in browser**
3. **Open DevTools** (F12)
4. **Edit a JavaScript file** in your editor (e.g., `js/transform.js`)
5. **Refresh browser** (`Ctrl+R`)
6. **See main-thread source changes immediately**. If you edited `js/execution-worker.js` or `js/transform-core.js`, first run `node scripts/build-worker.mjs` and then reload.
7. **Check DevTools Console** for any errors

### Example: Adding a New Helper Function

```javascript
// js/execution-worker.js

// ════════════════════════════════════════════
//  HELPERS
// ════════════════════════════════════════════

// Format a value for CPI parameter (copied from similar code)
function stringValue(v) {
  if (v == null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(stringValue).join('');
  if (v instanceof Node) return v.textContent ?? '';
  return String(v);
}

// Use it in the worker's per-run interceptor setup
if (hasCPI) {
  self.cpiSetHeader = (_exchange, name, value) => {
    const nameStr = stringValue(name);
    const valueStr = stringValue(value);
    captured.headers[nameStr] = valueStr;
    return '';
  };
}
```

### Example: Adding a New UI Button

```html
<!-- index.html -->
<button id="myNewBtn" class="btn btn-primary" title="My New Feature">
  ⭐ New Feature
</button>
```

```javascript
// js/ui.js (or a new module)

// Initialize the button handler
document.getElementById('myNewBtn')?.addEventListener('click', () => {
  clog('My new feature was clicked!', 'success');
  // Do something useful here
});
```

---

## Testing Checklist

Before committing or submitting a PR, verify:

### ✅ Functional Tests

- [ ] **XSLT Mode** — Load an example, run it, output appears without errors
- [ ] **XPath Mode** — Toggle to XPath, enter expression, nodes highlight in XML
- [ ] **Keyboard Shortcuts** — Ctrl+Enter runs, Ctrl+B toggles Explorer, Ctrl+, opens Settings, Ctrl+/ opens Help
- [ ] **Theme Toggle** — Switch dark/light, colors update correctly in all panes
- [ ] **IndexedDB Persistence** — Refresh browser; mode drafts and named sessions are restored independently
- [ ] **Headers/Properties** — Add rows, run transform, values inject as `xsl:param`
- [ ] **CPI Simulation** — Test `cpi:setHeader`, `cpi:setProperty`; verify Headers/Properties bind as `<xsl:param>`
- [ ] **File Operations** — Upload files, download output, drag-and-drop works
- [ ] **Examples** — Load examples from all 6 categories, no errors
- [ ] **Console** — Search, type filters, minimize, auto-expand on error all work

### ✅ Browser Compatibility

- [ ] Chrome (latest)
- [ ] Firefox (latest)
- [ ] Safari (latest)
- [ ] Edge (latest)
- [ ] Mobile (iPhone Safari, Android Chrome)

### ✅ Performance

- [ ] Small XML/XSLT transforms — complete in <500ms
- [ ] Medium inputs (~100KB each) — complete in <2s, no UI freeze
- [ ] Large inputs (>1MB) — no hang, spinner visible, responsive to scroll
- [ ] XPath evaluation on large documents — UI stays responsive

### ✅ Code Quality

- [ ] No console errors or warnings (except expected warnings from user input)
- [ ] No broken links in documentation
- [ ] Comments explain complex logic
- [ ] Variable names are clear and follow conventions (camelCase, `_privatePrefix`)
- [ ] No hardcoded values — use constants defined at module top
- [ ] Programmatic `setValue` calls wrapped with `_withSuppress(['save', 'validation'], fn)` (not bare `setValue`)
- [ ] IndexedDB failures (`.catch`) use `logError(context, err)` for data-affecting operations, not `.catch(() => {})`
- [ ] `scheduleSave()` not called for CSS-only layout state (column collapse, view mode)

### ✅ Examples Library

- [ ] All 66 examples load without errors (current count is in `js/examples-data.js`)
- [ ] Example icons, labels, descriptions are correct
- [ ] Categories filter correctly in modal
- [ ] XPath hints display when loading XPath examples

---

## Troubleshooting

### Issue: "Saxon-JS not ready yet"

**Cause**: The locally bundled lib/SaxonJS2.js failed to load. Monaco startup also depends on CDN assets.

**Solution**:
1. Check DevTools **Network** tab — does `lib/SaxonJS2.js` have a 200 status?
2. Check that you're accessing via HTTP (not `file://`)
3. Try a different server option (see [Running the App Locally](#running-the-app-locally))
4. Clear browser cache: DevTools → **Storage** → **Clear All**

### Issue: Cannot read property 'getValue' of null

**Cause**: Monaco editors haven't initialized yet.

**Solution**:
1. In DevTools Console, check: `> eds.xml`
2. Should show an Editor object, not null
3. If null, wait a few seconds for editors to initialize
4. Check for JavaScript errors in the Console

### Issue: Workspace data is not persisting

**Cause**: IndexedDB not available (private browsing, browser restriction, or storage blocked by another tab).

**Solution**:
1. Check the Settings modal (Ctrl+,) — the Storage section shows `x.x MB used` or an error message
2. Open DevTools → **Application** → **IndexedDB** → look for `xsltdebugx-workspace`
3. If blocked: close any other XSLTDebugX tabs, then reload
4. Private/incognito mode: IndexedDB is in-session only — data is lost on tab close (this is expected)
5. Check for `workspace-storage-blocked` events in Console

### Issue: Transform runs but output is empty

**Cause**: XSLT produced no output, or output was serialized strangely.

**Solution**:
1. Check DevTools Console for `xsl:message` output or warnings
2. Verify XSLT has an `<xsl:output>` method declaration:
   ```xml
   <xsl:output method="xml" indent="yes"/>
   ```
3. Add `<xsl:message>` to debug:
   ```xml
   <xsl:message>DEBUG: value = <xsl:value-of select="$myVar"/></xsl:message>
   ```
4. Check that XSLT is not in a format-only mode (no output pane would be generated)

### Issue: XPath expression highlights don't appear

**Cause**: Expression has no matches, or XML is invalid.

**Solution**:
1. Check the results panel — does it say "No matches found"?
2. Verify XML is valid (DevTools Console shows no red XML errors)
3. Try simpler expression: `//*` should match all elements
4. Check XPath syntax: `/Orders/Order[@id='123']/Amount` (predicates need quotes)

### Issue: Console messages are not appearing

**Cause**: Console filter is hiding them, or filter is set to wrong type.

**Solution**:
1. Check **Console** panel → look for filter buttons (Info, Warn, Error, Success)
2. Make sure the filter type is not hidden
3. Check the search box — clear any active search
4. Try `clog('test', 'info')` in DevTools Console to verify clog works

### Issue: Large files cause the app to freeze

**Cause**: No debouncing on validation, or slow regex in syntax highlighting.

**Solution**:
1. Check that debounce timers are set (`xsltDebounce`, `xmlDebounce` = 800ms)
2. Minimize input size if possible (use representative samples, not full production data)
3. Use Firefox (often faster with large DOM trees than Chrome)
4. Open DevTools **Performance** tab, record, and look for bottlenecks

---

## Performance Tips

### Validation Debounce

Validation is debounced to 800ms to avoid freezing on rapid keystrokes. The value is the literal `800` in `editor.js` (and matched by `xsltDebounce` / `xmlDebounce` / the save debounce in `state.js`) — there is no named constant. Adjust the literal directly if you want faster or slower feedback (faster is rarely worth it).

### Large Transform Optimization

For transforms >500ms:

1. **Use `xsl:message` to trace execution**:
   ```xml
   <xsl:message>Processing <xsl:value-of select="count(//Record)"/> records...</xsl:message>
   ```

2. **Watch the Run spinner and result duration** — the spinner is automatic; transforms use a cancellable worker with a configurable time limit in Settings.

3. **Profile Saxon execution** — Use `performance.now()` in console:
   ```javascript
   const t0 = performance.now();
   await runTransform();
   const t1 = performance.now();
   console.log(`Transform took ${(t1 - t0).toFixed(1)}ms`);
   ```

### XPath Performance

XPath evaluation is generally fast, but large document selection can slow:

1. **Use indexed predicates**: `//Record[1]` is faster than `//Record[@id='x']`
2. **Avoid recursive descent**: `//*` is slower than `/Root/Record`
3. **Test with representative data**, not full production datasets

---

## Browser Debugging Reference

### Useful DevTools Console Commands

```javascript
// Inspect live state
eds                     // { xml, xslt, out } Monaco instances
kvData                  // { headers: [...], properties: [...] }
saxonReady              // true if Saxon-JS loaded
window.modeManager      // { isXpath, setMode(), ... }
window.sessionController// active session lifecycle
window.workspaceStore   // IndexedDB adapter
runtimeProfile          // 'cpi' | 'standard'

eds.xml.getValue()      // Current XML content
eds.xslt.getValue()     // Current XSLT content
modeManager.isXpath     // true = XPath mode, false = XSLT mode

// IndexedDB
await workspaceStore.listSessions()         // All sessions
await workspaceStore.getDraft('draft-xslt') // Quick-playground XSLT draft
await workspaceStore.getStorageStatus()     // Storage usage

// localStorage (legacy quick-playground draft — abandoned, not read by the app)
localStorage.getItem('xdebugx-session-v1')
localStorage.clear()                        // Wipe localStorage only
// Full clean start (deletes all IndexedDB data):
await workspaceStore.deleteDatabase(); location.reload();
```

### Common Debugging Tasks

**"Transform won't run"**
```javascript
console.log(saxonReady);              // Must be true
console.log(eds.xslt.getValue());    // Empty?
console.log(modeManager.isXpath);   // Must be false for XSLT
```

**"Mode switch breaks things"**
```javascript
console.log(eds.xml.getModel());    // Check active model
// Mode switch takes ~1.5s — code running too soon?
await new Promise(r => setTimeout(r, 2000));
```

**"CPI headers not captured"**
```javascript
console.log(kvData);                // Headers populated?
console.log(modeManager.isXpath);  // Must be false — CPI is XSLT-only
```

**"Storage won't restore"**
```javascript
// Check IndexedDB draft
const draft = await workspaceStore.getDraft('draft-xslt');
console.log(draft);
// Full clean start:
await workspaceStore.deleteDatabase(); location.reload();
```

**"XPath won't evaluate"**
```javascript
console.log(modeManager.isXpath);  // Must be true
document.getElementById('xpathInput').value;  // Expression set?
// Try simple expression first: //Item
```

### Quick State Dump (for bug reports)

```javascript
console.log(JSON.stringify({
  xml: eds.xml.getValue(),
  xslt: eds.xslt.getValue(),
  mode: modeManager.isXpath ? 'XPATH' : 'XSLT',
  kvData,
  saxonReady
}, null, 2));
```

### Chrome DevTools Tips

- **Pause on exception:** Console → ⚙️ → "Pause on exceptions"
- **Local Overrides:** Sources → Overrides — edit files without reloading
- **Useful breakpoints:** `runTransform()` / `executeTransform()` in `transform.js`, `rewriteCPICalls()` in `transform-core.js`, and `setMode()` in `mode-manager.js`. Select the dedicated execution worker in DevTools to inspect CPI interceptors or Saxon's execution; regenerate the worker after editing its sources.

---

## Next Steps

- Read [../../CONTRIBUTING.md](../../CONTRIBUTING.md) for code style and PR process
- Read [ARCHITECTURE.md](ARCHITECTURE.md) for module structure, data flow, and critical constraints
- Check [reference/features.md](reference/features.md) for the feature catalog and [TRANSFORM.md](TRANSFORM.md) for CPI patterns
