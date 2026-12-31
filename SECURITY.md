# Security Policy

## Supported versions

Only the latest revision on `main`, as deployed to **[xsltdebugx.pages.dev](https://xsltdebugx.pages.dev)**, is supported. Older commits are not patched.

## Reporting a vulnerability

Please use **[GitHub Security Advisories](https://github.com/linusdevx/XSLTDebugX/security/advisories/new)** for any sensitive report. Do **not** open a public issue for security problems.

- **Acknowledgement target:** within 7 days of report.
- **Fix target:** depends on severity — critical issues are prioritised over feature work.
- Public disclosure is coordinated with the reporter after a fix is released.

For non-sensitive bugs (broken UI, wrong output, etc.), use the regular [issue tracker](https://github.com/linusdevx/XSLTDebugX/issues).

## Security posture

XSLTDebugX is a **purely client-side** application. Knowing how it's built is the simplest way to evaluate whether it's safe for your environment.

### Browser-local client data and network requests

- There is **no server-side component**. The app is static HTML + JS served from Cloudflare Pages.
- XSLTDebugX does not upload or store client XML, XSLT, headers, properties, XPath expressions, sessions, or backups on its servers. Transformations and XPath evaluation run locally in the browser.
- Drafts, sessions, folders, and workspace settings use IndexedDB in the current browser profile; theme and small UI preferences use localStorage. There is no app-managed cloud synchronization. Local work can remain after closing the tab, and clearing site storage removes it. Export a ZIP backup if you need to retain it.
- **Share** encodes selected case data into a URL fragment (#share/...), which is not sent in the HTTP request to hosting. Anyone with the complete link can decode it; links may remain in browser/clipboard history or messaging tools. Downloads and ZIP backups are generated locally, and the chosen destination may be cloud-synced by device software.
- The separate [CPI Helper XSLTDebugX plugin](https://github.com/dbeck121/CPI-Helper-Chrome-Extension/blob/dev/plugins/xsltDebugX.js) reads tenant trace data and confirms the destination and selected body, stylesheet, headers, and properties before opening a share URL. Its permissions and data handling belong to the extension.
- Loading the app requests hosting, CDN, and font assets. Providers receive ordinary network request metadata; local processing does not mean zero network traffic.
- The deployed site uses **[GoatCounter](https://www.goatcounter.com/)** for anonymous, aggregate pageview counts. It does not set cookies, does not fingerprint visitors, and does not see editor content. Self-hosters can remove the GoatCounter `<script>` tag from `index.html` to disable it entirely.

Stylesheets that explicitly request external resources may make network requests; the local processing statements describe the app's handling of editor content.

### Runtime dependency inventory

The static app uses local and CDN libraries, including npm runtime dependencies fflate for backups and @xmldom/xmldom for worker execution:

| Component | Source | License |
|---|---|---|
| Saxon-JS 2.x (XSLT/XPath engine) | Bundled locally in `lib/SaxonJS2.js` at a pinned version | MPL-2.0 |
| Monaco Editor | CDN (`cdn.jsdelivr.net`) at a pinned version | MIT |
| Lucide Icons | CDN (`cdn.jsdelivr.net`) at a pinned version | ISC |
| pako (share-URL compression) | CDN (`cdnjs.cloudflare.com`) at a pinned version | MIT |
| fflate (ZIP backup compression) | Bundled locally as `lib/fflate.<hash>.js` at a pinned version | MIT |
| @xmldom/xmldom (worker XML DOM) | Bundled into the browser execution worker | MIT |
| JetBrains Mono | Google Fonts | OFL-1.1 |

`npm ci` installs fflate and @xmldom/xmldom plus development tools (Playwright, Vite, http-server, esbuild). The build fingerprints fflate in `dist/lib/` and distributes full fflate and xmldom license texts alongside the libraries; development tools are not shipped as browser runtime libraries.

Self-hosting is supported. Remove the GoatCounter script to disable analytics; CDN/font requests remain unless those assets are also served locally and the content security policy is adjusted. Offline reload is not guaranteed. Follow your organization's rules for client material, browser storage, extensions, and sharing. See the [README privacy section](README.md#privacy-and-client-data).

### Auditing the source

The full source is AGPL-3.0-or-later. The deployed bundle (`dist/app.{hash}.js`) is produced by `npm run build` from this repo — there is no minified-only artifact you cannot rebuild. The build pipeline is documented in [`.github/docs/ARCHITECTURE.md`](.github/docs/ARCHITECTURE.md).

### Transport security

- The deployed site is served over HTTPS only.
- HTTP response headers (CSP, X-Content-Type-Options, Referrer-Policy, etc.) are set via the Cloudflare Pages `_headers` file in the repo root.

## Automated scanning

The repository is continuously scanned by GitHub-native tooling. Results are public; click the badges in the README to view live reports.

| Tool | What it checks | Schedule |
|---|---|---|
| **CodeQL** | Static analysis of our JavaScript (XSS sinks, prototype pollution, unsafe `eval`, suspicious network calls, etc.) using the `security-and-quality` query suite. | Every push, every PR, weekly cron |
| **OpenSSF Scorecard** | Repository security practices: branch protection, signed releases, dangerous workflow patterns, SAST presence, dependency pinning. | Weekly cron + push to `main` |
| **Dependabot** | Version updates for runtime/development dependencies and GitHub Actions. | Weekly |

Configuration lives in [`.github/workflows/codeql.yml`](.github/workflows/codeql.yml), [`.github/workflows/scorecard.yml`](.github/workflows/scorecard.yml), and [`.github/dependabot.yml`](.github/dependabot.yml).

## What this project does *not* claim

- **Not a certified product.** No SOC2 / ISO27001 / FedRAMP audit has been performed.
- **Not affiliated with SAP SE.** "SAP", "SAP Cloud Integration", and "CPI" are trademarks of SAP SE; this is an independent open-source tool.
- **Your XSLT is still your responsibility.** XSLTDebugX simulates the CPI runtime — it does not validate that the resulting iFlow is correct for your business case.
