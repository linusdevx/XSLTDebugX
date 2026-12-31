# XSLTDebugX — General-Purpose XSLT 3.0 IDE and Debugger

![XSLT 3.0](https://img.shields.io/badge/XSLT-3.0-blue?logo=w3c) ![XPath 3.1](https://img.shields.io/badge/XPath-3.1-blue) ![Saxon-JS](https://img.shields.io/badge/Saxon--JS-2.x-green) [![License](https://img.shields.io/badge/license-AGPL%203.0-blue)](LICENSE) [![CI](https://github.com/linusdevx/XSLTDebugX/actions/workflows/e2e-tests.yml/badge.svg)](https://github.com/linusdevx/XSLTDebugX/actions/workflows/e2e-tests.yml) [![CodeQL](https://github.com/linusdevx/XSLTDebugX/actions/workflows/codeql.yml/badge.svg)](https://github.com/linusdevx/XSLTDebugX/actions/workflows/codeql.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/linusdevx/XSLTDebugX/badge)](https://scorecard.dev/viewer/?uri=github.com/linusdevx/XSLTDebugX) [![Dependabot](https://img.shields.io/badge/Dependabot-enabled-025e8c?logo=dependabot&logoColor=white)](.github/dependabot.yml) ![Built with Vite](https://img.shields.io/badge/built%20with-vite-646cff?logo=vite&logoColor=white) ![Deployed on Cloudflare Pages](https://img.shields.io/badge/deployed%20on-Cloudflare%20Pages-f38020?logo=cloudflare&logoColor=white)

> A local-first XSLT 3.0 IDE and XPath 3.1 evaluator for XSLT developers. Write, run, and iterate on stylesheets entirely in the browser — with built-in SAP Cloud Integration (CPI) runtime simulation as a specialist capability.

**[🚀 Try it now: xsltdebugx.pages.dev](https://xsltdebugx.pages.dev)**

[Development preview](https://dev.xsltdebugx.pages.dev/) · [Usage guide](guide.html)

---

**XSLT workspace** — a single grouped toolbar, white editor canvases, SAP-blue gradients, and Input → Transform → Output panes. This screenshot runs **CPI Headers & Properties (Complete)** with input headers/properties, transformed XML, captured values, and the console:

![Current XSLTDebugX workspace — grouped toolbar with SAP IS runtime, three editors, CPI input/output values, and console](docs/screenshots/hero-xslt-mode.png)

**XPath workspace** — a separate XML source and query, editable namespace bindings, expression history, highlighted matching nodes, and a results panel:

![Current XPath workspace — XML matches highlighted beside the query results](docs/screenshots/xpath-mode.png)

Choose **XSLT** or **XPath** from the matching mode switcher. The **SAP IS / Standard** switcher controls the XSLT runtime; its SAP IS tooltip expands the name to SAP Integration Suite · Cloud Integration simulation.

---

## Why This Exists

Working with XSLT transformations — whether for general XML processing or inside SAP CPI iFlows — can involve slow feedback loops: edit, deploy, inspect output, repeat. XSLTDebugX brings XML input, stylesheet execution, XPath queries, and `xsl:message` tracing into one browser workspace.

XSLTDebugX fills that gap. It runs entirely in the browser with no server, no install, and no account. Open the page, paste your XML and XSLT, press **Ctrl+Enter**, and see the output instantly — with a live console capturing `xsl:message` output with timestamps.

For SAP CPI developers, XSLTDebugX goes further: it simulates the CPI runtime with headers, properties, `cpi:setHeader`/`cpi:setProperty` extension functions, and the `$exchange` auto-injection — so you can test iFlow XSLT mapping steps before deploying to CPI.

---

## Quick Start

### Use online

**[https://xsltdebugx.pages.dev](https://xsltdebugx.pages.dev)** — open in any browser. No account, no install.

### Run locally

Requires **Node.js ≥ 20.19** and **npm**.

```bash
git clone https://github.com/linusdevx/XSLTDebugX.git
cd XSLTDebugX
npm install         # installs the build tools and local browser libraries
npm run serve       # builds the execution worker, then serves the app
```

Then open <http://localhost:8000> in your browser. Use a local HTTP server; browser workers require an HTTP/HTTPS origin.

For the full local dev / debugging guide, see **[.github/docs/DEVELOPMENT.md](.github/docs/DEVELOPMENT.md)**.

### Keyboard shortcuts

| Shortcut | XSLT Mode | XPath Mode |
|---|---|---|
| `Ctrl+Enter` / `Cmd+Enter` | Run XSLT | Run XPath |
| `Enter` (in XPath query bar) | — | Run XPath |
| `↑` / `↓` (in XPath query bar) | — | Browse expression history |
| `Escape` | Close any open modal | Close any open modal |

---

## Quick Start Tutorial

### Testing a CPI XSLT mapping

1. **Load an example** — Click **Examples** → **SAP CPI Patterns** → **"CPI Headers & Properties (Complete)"**
2. **Review the setup** — XML input, XSLT stylesheet, and Headers/Properties panels are pre-filled
3. **Run it** — Press **Run XSLT** or `Ctrl+Enter`
4. **Check the output** — Output pane shows transformed XML; Output Headers/Properties show values set by `cpi:setHeader/setProperty`
5. **Watch the console** — Step-by-step debug messages from `xsl:message` with timestamps
6. **Modify it** — Change a header value (e.g., `channel` from `B2B` to `B2C`), press `Ctrl+Enter` again — routing logic changes instantly

### Evaluating XPath expressions

1. **Switch to XPath mode** — Click **XPath** in the header
2. **Load an XPath example** — Click **Examples** → **XPath Explorer** → **"Navigation & Predicates"**
3. **Click a hint chip** below the XPath input bar — runs the expression; matched nodes highlighted in amber
4. **Try your own** — Type `//Order[Total > 1000]` and press `Enter`
5. **Browse history** — `↑` / `↓` to navigate the last 20 expressions

---

## Features

A condensed highlight reel — the full catalog (200+ features with file/function pointers) lives in **[.github/docs/reference/features.md](.github/docs/reference/features.md)**.

- **Two modes, one app** — XSLT transform mode and XPath evaluator mode share the XML editor; loading an example switches automatically.
- **Local workspace Explorer** — save named XSLT and XPath cases, organize them in folders, search, favorite, duplicate, move, trash, and restore without an account. Its toggle turns blue when open, and the current saved session stays highlighted.
- **Monaco Editor** — XML/XSLT syntax highlighting, bracket-pair colorisation, live validation with inline squiggles, format/minify, word-wrap toggle, drag-drop file load.
- **CPI runtime simulation** — Headers and Properties injected as `xsl:param` (read via `$name`), supported `cpi:setHeader`/`cpi:setProperty` calls receive evaluated arguments, `$exchange` auto-injected, `xsl:message` streamed to console with `terminate="yes"` shown as warning. Deep dive: **[.github/docs/TRANSFORM.md](.github/docs/TRANSFORM.md)**.
- **Runtime profiles** — the matching **SAP IS / Standard** buttons select Cloud Integration simulation or Standard XSLT. SAP IS includes Headers and Properties; switching profiles preserves your source and CPI inputs.
- **XPath 3.1 evaluator** — namespace bindings (`xs`, `fn`, `math`, `map`, `array`) auto-provided; live syntax colorisation as you type; expression history (last 20); amber highlighting on matched nodes; right-click "Copy XPath — Exact / General".
- **Console** — colour-coded info/success/warn/error with timestamps, search, type filter, minimize/restore with error-count badge, auto-expand on errors.
- **Examples library** — 66 searchable examples across 6 categories (Data Transformation, Aggregation, Format Conversion, XSLT 3.0 Advanced, SAP CPI Patterns, XPath Explorer), including the adapted SAP purchase-order example shown above; one-click load.
- **Safe sharing** — XML, XSLT, headers, properties, and runtime profile are encoded in the URL and never uploaded by XSLTDebugX. Recipients can preview temporarily or save an explicit copy; XPath mode is not shareable.
- **Local persistence** — quick-playground drafts and named sessions auto-save locally. Workspace data uses IndexedDB and stays in the current browser profile.
- **Backup and restore** — export a validated ZIP of saved work and import it as new copies without overwriting existing sessions.
- **Output detection** — auto-detects XML / JSON / plain text from the actual output, switches Monaco language, updates download filename.
- **Grouped command row** — logo and session controls, layout presets, Share/Examples, language/runtime choices, utilities, and Run use consistent spacing and button styles. Compact monospace labels and SAP-blue shell gradients keep the white code canvases distinct.
- **Custom and preset layouts** — drag dividers or collapse panes without changing source data. Manual changes leave presets unselected; selecting **Editors**, **All**, or **Output** restores that preset's pane visibility and default sizing.
- **Cancellable XSLT** — execution runs in a local browser worker, streams xsl:message, and can be cancelled; a configurable time limit stops runaway transforms.
- **Result freshness** — a compact completion state and rounded duration, with stale-result warnings after input, stylesheet, or runtime changes. Failures and cancellation retain the previous successful result with an explicit label.
- **XPath namespaces** — detect XML namespaces, edit prefix/URI bindings, and save them with named queries and backups.
- **Clear with Undo** — clears only the current mode’s XML; the editor undo stack and an Undo toast preserve recovery.
- **Single-case files** — export/import a mapping or query as JSON; import creates a new saved session.
- **Help, Settings, and About** — usage guidance, shortcuts, saved editor preferences, execution limits, backup/case tools, and product/network details. The blue status bar keeps local save feedback, cursor position, runtime, and build date/revision visible without a product-version badge.

---

## CPI Cheat Sheet

The **SAP IS** runtime simulates `cpi:setHeader` and `cpi:setProperty` using Saxon-JS extension calls in the execution worker. Input names bind to `<xsl:param name="X"/>` declarations from the Headers/Properties panels. Values are strings; cast numeric parameters explicitly before arithmetic. This models a mapping step, not an entire SAP tenant. See the [usage guide](guide.html) and [CPI example review](docs/CPI_EXAMPLES_REVIEW.md) for supported behavior.

```xslt
<xsl:stylesheet version="3.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:cpi="http://sap.com/it/"
  xmlns:xs="http://www.w3.org/2001/XMLSchema"
  exclude-result-prefixes="cpi xs">

  <xsl:param name="SAPClient"/>                                   <!-- bound automatically from Headers panel -->

  <xsl:value-of select="cpi:setHeader($exchange, 'OrderRef', concat('REF-', Id))"/>
  <xsl:value-of select="cpi:setProperty($exchange, 'Status', if (Amount gt 1000) then 'HIGH' else 'LOW')"/>

  <xsl:message select="concat('🔵 client = ', $SAPClient)"/>       <!-- shows in console -->
  <xsl:message terminate="yes" select="'FATAL: bad status'"/>      <!-- shown as warning -->
</xsl:stylesheet>
```

**Right-click any element in XPath mode** for **Copy XPath — Exact** (positional) or **Copy XPath — General** (pattern) to drop into stylesheets.

The "CPI Headers & Properties (Complete)" example exercises the supported setters and parameter bindings with annotated `xsl:message` traces — load it from the Examples library as a working reference.

---

## CPI Helper Integration

The community-maintained **[CPI Helper Chrome extension](https://github.com/dbeck121/CPI-Helper-Chrome-Extension)** by **[@dbeck121](https://github.com/dbeck121)** has built-in support for sending CPI runtime traces straight into XSLTDebugX — no copy-paste between tabs.

When you run an iFlow in trace mode, CPI Helper highlights every XSLT Mapping step that captured trace data. Click a highlighted step, choose **Debug Externally**, and pick what to forward (message body, XSLT, headers, properties). The extension compresses the payload into XSLTDebugX's share-URL format and opens it here — fully populated, ready to re-run with the exact runtime context that produced the original output.

Useful when:
- A transform works in your local tests but fails in CPI — pull the real trace and diff against your test fixtures.
- You need to reproduce a production issue without redeploying.
- You want to share a failing case with a teammate via a single share URL.

Tested working with the current XSLTDebugX share-URL format. The plugin is third-party and maintained separately; install it from the [CPI Helper repository](https://github.com/dbeck121/CPI-Helper-Chrome-Extension) and report plugin issues there.

---

## FAQ

### Can I use this for production CPI flows?
Use it to develop and debug a mapping step with simulated parameters, headers, properties, and CPI set functions. It does not emulate an entire SAP tenant or guarantee identical behavior in every runtime. Test the mapping in your CPI development tenant before promoting it.

### Does this work offline?
Execution is local once the app and its dependencies have loaded. Monaco Editor and some UI assets come from CDNs, so the first load requires a connection and a later offline reload is not guaranteed.

### Can I save my work?
**Yes.** Use the Explorer for named local sessions and folders, export a workspace ZIP backup, create a Share URL, or download individual panes. Browser data is device/profile-specific, so keep a backup for important work.

### Why is my XSLT slow?
Payload size, stylesheet compilation, and mapping complexity affect execution time. Use `xsl:message` to identify expensive templates. XSLT runs in a separate browser worker so editing remains responsive; Cancel and the Settings execution limit stop runaway runs.

### Can I use an existing XSLT 1.0 or 2.0 stylesheet?
The app targets XSLT 3.0 with Saxon-JS 2. Older stylesheets can run through the engine's backwards compatibility when their features are supported. The library includes an adapted SAP XSLT 2.0 purchase-order pattern, with an explicit numeric conversion for the string quantity parameter. This does not guarantee compatibility with every older processor or SAP runtime.

### Why are my namespaces stripped from output?
Check `exclude-result-prefixes="cpi xs"` — namespaces declared but not in the exclude list will appear in output.

### Can I debug multi-step CPI flows?
**One step at a time.** XSLTDebugX simulates a single XSLT mapping step. Chain steps manually: copy the output of one transform into the input of the next.

### Can I submit examples?
**Yes!** Fork the repo, add your example to `js/examples-data.js`, and open a PR. See **[.github/docs/reference/examples-data.md](.github/docs/reference/examples-data.md)** for the schema.

---

## Troubleshooting

### "Saxon not ready" error
Saxon-JS hasn't loaded yet (slow network or CDN blocked). Wait 2–3 seconds; if it persists, check the browser console for CDN errors.

### Transform produces no output
Most often: XML or XSLT not well-formed (look for red squiggles), no matching templates (start from "Identity Transform"), or `xsl:message terminate="yes"` halted execution (check the console).

### Headers / Properties not picked up
Param names in the XSLT must match the Headers / Properties panel exactly — case-sensitive. Load **"CPI Headers & Properties (Complete)"** as a reference.

For more recipes (XPath empty results, lost session, console filtering), see **[.github/docs/DEVELOPMENT.md](.github/docs/DEVELOPMENT.md)**.

---

## Known Limitations

| Limitation | Detail | Workaround |
|---|---|---|
| `$exchange` not a real object | Injected as a dummy string — only works as the first argument to `cpi:setHeader`/`cpi:setProperty` | Always pass `$exchange` as first param |
| Share URL length | Encoded URLs grow with XML and stylesheet content; very large URLs can be impractical | Transfer a case file or workspace ZIP backup |
| Share is XSLT only | XPath expressions and XPath mode aren't included in share URLs | Export an XPath case file or workspace backup |
| Large file performance | Editing and execution time depend on payload size, browser resources, and stylesheet complexity | Use the execution limit and Cancel; reduce a case to the data needed for debugging |
| No XSLT debugger | Cannot step through templates or inspect variables mid-execution | Use `xsl:message` extensively to trace flow |

---

## Architecture & Dependencies (at a glance)

Vanilla JavaScript with a static Cloudflare Pages build. Monaco Editor, Lucide, and pako load from pinned CDNs; Saxon-JS, fflate, and the xmldom execution worker are bundled locally.

The UI uses one canonical stylesheet. JavaScript stays grouped by responsibility: execution and output state, UI controls, XPath and namespaces, file/case operations, and dialogs. Focused modules own pane resizing, runtime profiles, session management, and storage. Source and production builds use the same script order.

| Component | Type | Purpose |
|---|---|---|
| **Monaco Editor** | CDN (`cdn.jsdelivr.net`) | Code editing & syntax highlighting |
| **Lucide Icons** | CDN (`cdn.jsdelivr.net`) | UI icons |
| **pako** | CDN (`cdnjs.cloudflare.com`) | Share-URL compression |
| **Saxon-JS 2.x** | Bundled (`lib/SaxonJS2.js`, MPL-2.0) | XSLT 3.0 + XPath 3.1 engine |
| **`@playwright/test`, `http-server`, `vite`** | Dev only | Tests, local server, production build |

Hosted on **Cloudflare Pages**, auto-deploys from `main`. CI (GitHub Actions) runs the Playwright E2E suite against the production bundle on every push and PR. For module dependency graphs, data-flow diagrams, the build pipeline, and design principles, see **[.github/docs/ARCHITECTURE.md](.github/docs/ARCHITECTURE.md)**; for the testing setup, see **[.github/docs/TESTING.md](.github/docs/TESTING.md)**.

---

## Security

- **Local processing** — the app is static HTML + JS. Source content stays in your browser unless you explicitly transfer a share URL, case file, or backup. The deployed site uses anonymous, cookie-less GoatCounter pageview pings; source content is not included.
- **Local runtime libraries** — fflate supports workspace backups; @xmldom/xmldom supplies the XML DOM in the browser worker. Monaco / Lucide / pako load from pinned CDNs; Saxon-JS is bundled locally. Build and test tools do not ship.
- **Continuous scanning** — every push and PR is analysed by [CodeQL](https://github.com/linusdevx/XSLTDebugX/actions/workflows/codeql.yml) (`security-and-quality` query suite); [OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/linusdevx/XSLTDebugX) scores repo practices weekly; Dependabot tracks dev-deps and GitHub Actions.
- **Auditable** — full source under AGPL-3.0; the deployed bundle is reproducible from this repo via `npm run build`.
- **Reporting** — see [SECURITY.md](SECURITY.md) for the policy, or open a private [GitHub Security Advisory](https://github.com/linusdevx/XSLTDebugX/security/advisories/new).

---

## Support

- **Bugs and feature requests** — [GitHub Issues](https://github.com/linusdevx/XSLTDebugX/issues)
- **Questions** — start by checking the [FAQ](#faq) or [.github/docs/DEVELOPMENT.md](.github/docs/DEVELOPMENT.md)
- **Security** — see [Security](#security) above or [SECURITY.md](SECURITY.md) for the full policy

---

## Contributing

PRs welcome — actively maintained, issues and example submissions appreciated. Read **[CONTRIBUTING.md](CONTRIBUTING.md)** for the code-style guide, commit format, testing checklist, and PR process. Its [UI review tools](CONTRIBUTING.md#ui-review-tools) document the reusable preview-capture and 76-scenario style-comparison scripts. Example schemas (XSLT examples, XPath examples, new categories) are documented in **[.github/docs/reference/examples-data.md](.github/docs/reference/examples-data.md)**.

---

## License

AGPL-3.0-or-later — see [LICENSE](LICENSE) for full text.

### Third-Party Licenses

| Library | License | Usage |
|---|---|---|
| [Saxon-JS 2.x](https://www.saxonica.com/saxon-js/documentation/index.html) | [MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/) | XSLT/XPath engine — bundled in `lib/SaxonJS2.js` |
| [Monaco Editor](https://microsoft.github.io/monaco-editor/) | [MIT](https://github.com/microsoft/monaco-editor/blob/main/LICENSE.md) | Code editor — CDN |
| [Pako](https://github.com/nodeca/pako) | [MIT](https://github.com/nodeca/pako/blob/master/LICENSE) | Share-URL compression — CDN |
| [JetBrains Mono](https://www.jetbrains.com/legalforms/fonts/) | [OFL-1.1](https://scripts.sil.org/OFL) | Monospace font — Google Fonts |

### Trademarks

SAP®, SAP Cloud Integration, and SAP Cloud Platform Integration (CPI) are registered trademarks of SAP SE. SuccessFactors® and IDoc® are trademarks or registered trademarks of SAP SE.

This project is not affiliated with, endorsed by, or in any way officially connected with SAP SE.
