# XSLTDebugX — XSLT Debugger for SAP Integration Suite

![XSLT 3.0](https://img.shields.io/badge/XSLT-3.0-blue?logo=w3c) ![XPath 3.1](https://img.shields.io/badge/XPath-3.1-blue) ![Saxon-JS](https://img.shields.io/badge/Saxon--JS-2.x-green) [![License](https://img.shields.io/badge/license-AGPL%203.0-blue)](LICENSE) [![CI](https://github.com/linusdevx/XSLTDebugX/actions/workflows/e2e-tests.yml/badge.svg)](https://github.com/linusdevx/XSLTDebugX/actions/workflows/e2e-tests.yml) [![CodeQL](https://github.com/linusdevx/XSLTDebugX/actions/workflows/codeql.yml/badge.svg)](https://github.com/linusdevx/XSLTDebugX/actions/workflows/codeql.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/linusdevx/XSLTDebugX/badge)](https://scorecard.dev/viewer/?uri=github.com/linusdevx/XSLTDebugX) [![Dependabot](https://img.shields.io/badge/Dependabot-enabled-025e8c?logo=dependabot&logoColor=white)](.github/dependabot.yml) ![Built with Vite](https://img.shields.io/badge/built%20with-vite-646cff?logo=vite&logoColor=white) ![Deployed on Cloudflare Pages](https://img.shields.io/badge/deployed%20on-Cloudflare%20Pages-f38020?logo=cloudflare&logoColor=white)

> A browser-based XSLT debugger for **Cloud Integration in SAP Integration Suite**, commonly known as **SAP CPI**. Reproduce mapping issues with XML, headers, and properties from CPI Helper traces; inspect output and `xsl:message` logs before deploying to your tenant. Choose **Standard XSLT** runtime for general-purpose XSLT development, or **XPath mode** to evaluate XPath 3.1 expressions against XML.

**[Try XSLTDebugX](https://xsltdebugx.pages.dev)** · **[CPI Helper integration](https://github.com/dbeck121/CPI-Helper-Chrome-Extension/blob/dev/plugins/xsltDebugX.js)**

**Your client XML and XSLT are processed locally. XSLTDebugX does not upload your editor content or store your mappings on its servers.** Drafts and saved sessions live in your browser. See [Privacy and Client Data](#privacy-and-client-data) for storage, sharing, and network details.

## Built for SAP Integration Suite Developers

Debugging an iFlow mapping often means collecting XML input, the stylesheet, headers, and exchange properties, changing the mapping, and deploying again to inspect the result. XSLTDebugX puts that context into one browser workspace so you can reproduce a case, inspect the output, and iterate locally.

- **Cloud Integration runtime** — select **SAP IS** to simulate input headers and exchange properties through `xsl:param` bindings; capture values written by `cpi:setHeader` and `cpi:setProperty`.
- **CPI Helper integration** — bring selected trace data and the mapping stylesheet into XSLTDebugX from a highlighted XSLT step.
- **Debugging feedback** — inspect transformed XML, JSON, or text, output headers/properties, validation errors, and `xsl:message` logs.
- **Local cases** — save named mappings, organize folders, favorite useful cases, and export ZIP backups without an account.

This simulates a single mapping step. Validate the final mapping in your Cloud Integration development tenant before deployment to production.

![SAP Integration Suite mapping workspace with XML, XSLT, output, headers, properties, and console](docs/screenshots/hero-xslt-mode.png)

## CPI Helper Integration

The community-maintained **[CPI Helper Chrome extension](https://github.com/dbeck121/CPI-Helper-Chrome-Extension)** includes an **[XSLTDebugX IDE plugin](https://github.com/dbeck121/CPI-Helper-Chrome-Extension/blob/dev/plugins/xsltDebugX.js)**. It extracts available trace context and opens XSLTDebugX with the data you choose, reducing manual copying between your tenant and local test cases.

1. Install CPI Helper and enable its **XSLTDebugX IDE** plugin.
2. Process the iFlow message in **Trace Mode**, then open its message monitoring view.
3. Choose **Debug XSLT Steps**. The plugin highlights XSLT Mapping steps with available trace data.
4. Click a highlighted step and select **Debug Externally**.
5. Review the destination and select which **Message Body, XSLT Script, Headers, and Properties** to include; confirm the transfer.
6. XSLTDebugX opens an incoming-share dialog. Preview the case temporarily or save an explicit local copy, then run it using the **SAP IS** runtime for Cloud Integration simulation.

The plugin encodes selected data as a compressed URL fragment beginning with **#share/**. XSLTDebugX decodes it in the receiving browser; the fragment is not sent in the HTTP request to the hosting server. The plugin supports a custom IDE URL, such as a self-hosted deployment. Headers and properties are optional selections, so include them when reproducing a context-dependent mapping.

CPI Helper is maintained separately. Availability depends on captured trace data and tenant permissions; report extension issues in the [CPI Helper repository](https://github.com/dbeck121/CPI-Helper-Chrome-Extension/issues). The linked source is on its dev branch; installed extension versions may differ.

## Standard XSLT Runtime

For general XML transformation work, select **Standard** in the runtime switcher (or **Settings → XSLT runtime → Standard XSLT**). This provides an XML → XSLT → Output workflow with the same Saxon-JS engine, cancellable worker execution, editor tools, validation, and `xsl:message` debugging, while hiding Cloud Integration headers and properties. Use it for XML transformations, JSON/text output, learning XSLT, and testing stylesheets outside SAP.

The runtime profile belongs to the XSLT case. Switching to Standard preserves your Cloud Integration inputs; switching back restores the Cloud Integration panels. Debugging uses logs and output inspection; template stepping and variable breakpoints are not available.

XML output is automatically pretty-printed after each successful run, preserving mixed content, CDATA, and `xml:space`. JSON and text keep the processor's serialization. Copy and Download use the displayed output.

## XPath 3.1 Mode

Choose **XPath** to evaluate expressions against XML without running a stylesheet. XPath mode is independent of the XSLT runtime profile.

- Inspect matching nodes highlighted in the XML and values in the results panel.
- Use predicates, functions, and standard namespace bindings (xs, fn, math, map, array); detect and edit XML namespace bindings.
- Browse the last 20 expressions with **↑ / ↓**, or load **Examples → XPath Explorer**.
- Right-click an XML element for **Copy XPath — Exact** or **Copy XPath — General**.
- Save named XPath cases in the Explorer and include them in workspace ZIP backups.

![XPath mode with matching XML nodes and query results](docs/screenshots/xpath-mode.png)

See the [usage guide](guide.html) for step-by-step workflows, supported Cloud Integration behavior, and local workspace tools.

## Quick Start

### Use online

Open **[xsltdebugx.pages.dev](https://xsltdebugx.pages.dev)** in a modern browser. No account or installation is required to use XSLTDebugX; the CPI Helper workflow requires the separate extension.

### Try a Cloud Integration mapping

1. Open **Examples → SAP CPI Patterns → CPI Headers & Properties (Complete)**.
2. Inspect the supplied XML, XSLT, and input headers/properties.
3. Press **Run XSLT** or **Ctrl+Enter / Cmd+Enter**.
4. Inspect the output, captured headers/properties, and console logs.
5. Change an input value and run again to compare the behavior.

### Try Standard XSLT or XPath

For general XSLT, select **Standard XSLT** in Settings, load a transformation example, and run it. For XPath, switch to **XPath**, load **XPath Explorer → Navigation & Predicates**, and press **Enter** to run an expression.

### Run locally

Use **Node.js 24 (recommended, matching CI)** and npm. Vite requires Node.js 20.19+ on the 20.x line or 22.12+ on later supported releases.

```bash
git clone https://github.com/linusdevx/XSLTDebugX.git
cd XSLTDebugX
npm ci
npm run serve
```

Open <http://localhost:8000>. Install dependencies before serving source files, including the local fflate library. Use HTTP rather than opening index.html as a file. The serve lifecycle generates the browser execution worker before starting the local server. For production, run **npm run build**, then **npm run preview**. See the [development guide](.github/docs/DEVELOPMENT.md).

### Keyboard shortcuts

| Shortcut | XSLT mode | XPath mode |
|---|---|---|
| Ctrl+Enter / Cmd+Enter | Run XSLT | Run XPath |
| Enter in the XPath query bar | — | Run XPath |
| ↑ / ↓ in the XPath query bar | — | Expression history |
| Ctrl+B / Cmd+B | Toggle Explorer | Toggle Explorer |
| Escape | Close a dialog | Close a dialog |

## Privacy and Client Data

### Processing and storage stay in your browser

XSLTDebugX is a static application. **There is no XSLTDebugX backend receiving or storing your client XML, XSLT, headers, properties, XPath expressions, saved sessions, or backups.** Transformations and XPath evaluation run in your browser using Saxon-JS. You do not need an account.

Quick Playground drafts, named sessions, folders, and workspace settings are stored in **IndexedDB in your current browser profile**. Theme and small UI preferences use localStorage. This is local browser storage, not cloud storage: the app does not synchronize your work to another browser, device, or tenant.

Local data can remain after closing the tab. Anyone with access to the same browser profile may be able to open it. Clearing the site's browser storage removes local work; browser cleanup, private browsing, or storage restrictions can also remove it. Use the Explorer to manage cases, and export a backup before clearing storage if you need to retain them.

### You control transfers

- **Share URLs and CPI Helper imports:** selected source content is encoded in a URL fragment and decoded locally. The fragment is not included in HTTP requests to XSLTDebugX hosting, but anyone who receives the complete link can read the included data. Treat links as copies of the client material; they may remain in browser history, clipboard history, or the messaging tool used to send them.
- **Downloads and ZIP backups:** files are generated locally and saved to the destination you choose. That destination may be managed by your device or cloud-sync software. XSLTDebugX does not upload the files.
- **CPI Helper:** the extension reads trace data from your SAP tenant and asks you to choose what to include. Its tenant access and data-handling behavior are controlled by the separate extension; review its transfer dialog and destination.

### Network requests and self-hosting

Loading the hosted app requests static assets from Cloudflare Pages and pinned editor/UI libraries from CDNs; fonts load from Google Fonts. The deployed site also uses anonymous, cookie-less **[GoatCounter](https://www.goatcounter.com/)** pageview analytics. **Editor content is not attached to those analytics requests.** Hosting and asset providers receive ordinary request metadata, so this is not a claim of zero network traffic or zero analytics.

For client work, follow your organization's rules for browser tools, third-party extensions, external assets, and sharing. You can self-host the app and remove the GoatCounter script. Self-hosting still uses the configured CDNs unless you also serve those assets locally and adjust the content security policy.

These statements describe XSLTDebugX storage and processing. Stylesheets that explicitly request external resources may make network requests.

Execution is local once required assets have loaded. Offline reload is not guaranteed because CDN and browser-cache availability varies. See [SECURITY.md](SECURITY.md) for the dependency inventory and reporting policy.

## Features

- **Monaco Editor** — XML/XSLT highlighting, inline validation, format/minify, word wrap, drag-and-drop loading, and pane downloads.
- **Console** — timestamped `xsl:message` logs, error details, search, type filtering, and minimize/restore controls.
- **Explorer** — named XSLT and XPath cases, folders, search, favorites, duplicate/move, Trash, and restore.
- **Examples** — searchable transformation, aggregation, format conversion, XSLT 3.0, Cloud Integration mapping patterns, and XPath categories.
- **Local persistence** — browser-local drafts and named cases; no account or service-side session storage.
- **Backup and restore** — export workspace ZIP files and import as new copies without overwriting existing sessions.
- **Sharing** — XSLT, XML, headers, properties, and runtime profile in a URL; recipients choose a temporary preview or explicit local copy. XPath expressions are not included in Share URLs.
- **Output detection** — XML, JSON, or text highlighting and matching download filenames.
- **Workspace controls** — light/dark themes, draggable dividers, pane collapse, layout presets, cursor status, responsive layout, Help, Settings, and About.
- **Execution controls** — cancellable browser worker, configurable time limit, streaming logs, and stale-result indicators; failures preserve the previous successful output with a status label.
- **Single-case files** — export/import XSLT or XPath cases as JSON; imports create new saved copies.

See the [feature reference](.github/docs/reference/features.md) for implementation details.

## Cloud Integration Cheat Sheet

Choose the **SAP IS** runtime for Cloud Integration simulation. Declare input names as `xsl:param` values and use the supported setters to capture output headers and properties. For the following XML and an input header named **SAPClient**, this stylesheet produces a result and captures two output values:

```xml
<Order><Id>42</Id><Amount>1500</Amount></Order>
```

```xslt
<xsl:stylesheet version="3.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:cpi="http://sap.com/it/"
  exclude-result-prefixes="cpi">
  <xsl:param name="exchange"/>
  <xsl:param name="SAPClient"/>
  <xsl:template match="/">
    <xsl:value-of select="cpi:setHeader($exchange, 'OrderRef', concat('REF-', Order/Id))"/>
    <xsl:value-of select="cpi:setProperty($exchange, 'Status', if (Order/Amount gt 1000) then 'HIGH' else 'LOW')"/>
    <xsl:message select="concat('Client = ', $SAPClient)"/>
    <Result><xsl:value-of select="Order/Id"/></Result>
  </xsl:template>
</xsl:stylesheet>
```

**$exchange** is a simulated placeholder, not a tenant exchange object. Headers and properties are strings; cast numeric parameters explicitly when needed. Reads use parameters, not `cpi:getHeader` or `cpi:getProperty` extension functions. **`xsl:message` terminate="yes"** intentionally halts execution and is logged as a warning. See the [transform guide](.github/docs/TRANSFORM.md) for rewriting and line mapping.

## FAQ and Troubleshooting

**Is this a SAP CPI XSLT debugger?** Yes. SAP CPI is the familiar name many developers still use for Cloud Integration in SAP Integration Suite. Select **SAP IS** for its mapping simulation. Existing names such as **CPI Helper**, **SAP CPI Patterns**, and the `cpi:` extension namespace retain their original names.

**Can I debug an entire iFlow?** The app simulates one XSLT mapping step. Reproduce steps individually, or copy output into the next case. It does not emulate a full SAP tenant.

**Can I step through templates?** Debugging uses `xsl:message`, validation, and output inspection. Template stepping and variable breakpoints are not available.

**Which versions are supported?** The app targets XSLT 3.0 and XPath 3.1 with Saxon-JS 2. Older stylesheets may run through the engine's compatibility behavior when their features are supported; check the result against your target processor.

**Why are input headers/properties missing?** Select the Cloud Integration runtime and declare matching `xsl:param` names, including case. In CPI Helper, explicitly select Headers/Properties when transferring the case.

**Why is Saxon not ready?** Check whether the local `lib/SaxonJS2.js` loaded successfully. Editor startup also depends on CDN assets. Inspect the browser Network and Console panels.

**Why is there no output?** Check XML/XSLT validation, matching templates, and intentional terminate="yes" messages. Start from a working example and reduce the case.

**Why is a mapping slow?** Performance depends on XML size, stylesheet compilation, recursive templates, and browser resources. Use logs and smaller representative payloads to isolate expensive work.

**Can I share large cases?** Long URLs may be truncated by browsers or messaging tools. Prefer a ZIP backup or individual pane downloads for large payloads. XPath cases can be transferred in workspace backups.

## Architecture and Dependencies

Vanilla JavaScript, no application framework, with a Vite + esbuild production build deployed as a static site on Cloudflare Pages. Source files run directly under a local HTTP server after dependency installation.

| Component | Distribution | Purpose |
|---|---|---|
| Saxon-JS 2 | Local `lib/SaxonJS2.js` | XSLT 3.0 and XPath 3.1 execution |
| Monaco Editor | Pinned jsDelivr CDN | Code editing and validation |
| Lucide Icons | Pinned jsDelivr CDN | UI icons |
| pako | Pinned cdnjs CDN | Share-URL compression |
| @xmldom/xmldom | npm dependency; bundled in the execution worker | XML DOM for worker execution |
| fflate | npm dependency; fingerprinted as `lib/fflate.<hash>.js` in production | Workspace ZIP backups |
| Playwright, http-server, Vite, esbuild | Development dependencies | Tests, local serving, production build |

The production site deploys from main; GitHub Actions runs Playwright against the production build for pushes and PRs targeting main and dev. See [Architecture](.github/docs/ARCHITECTURE.md) and [Testing](.github/docs/TESTING.md).

## Support and Contributing

Report bugs and feature requests in [GitHub Issues](https://github.com/linusdevx/XSLTDebugX/issues). Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, style, and the PR process; use the [examples schema](.github/docs/reference/examples-data.md) when contributing mappings or XPath queries. For sensitive security reports, use the [security policy](SECURITY.md).

## License and Trademarks

**AGPL-3.0-or-later** — see [LICENSE](LICENSE).

| Library | License |
|---|---|
| [Saxon-JS 2](https://www.saxonica.com/saxon-js/documentation/index.html) | [MPL-2.0](https://www.mozilla.org/en-US/MPL/2.0/) |
| [Monaco Editor](https://microsoft.github.io/monaco-editor/) | MIT |
| [Lucide](https://lucide.dev/license) | ISC |
| [pako](https://github.com/nodeca/pako) | MIT |
| [fflate](https://github.com/101arrowz/fflate) | MIT |
| [xmldom](https://github.com/xmldom/xmldom) | MIT |
| [JetBrains Mono](https://www.jetbrains.com/legalforms/fonts/) | OFL-1.1 |

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). SAP, SAP Integration Suite, SAP Cloud Integration, and CPI are trademarks of SAP SE. This independent project is not affiliated with or endorsed by SAP SE.
