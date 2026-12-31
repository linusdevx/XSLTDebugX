# Dev to main review — 2027-01-01

Reviewed the JavaScript, CSS, HTML, E2E tests, Markdown, build configuration, CI workflows, dependency metadata, and deployment configuration with three review agents. Compared `dev` at `4ccf075a981eff55f913f349ab66052b94f3f845` with GitHub `main` at `3202685fd6e28e3e994e32ac27ded22a44a3df41`. Main is an ancestor of dev; dev contains 90 additional commits.

The review and validation below were completed locally before committing these changes to dev. Published CI results listed here apply to the original dev commit; check CI separately for the commit containing the corrections.

## Confirmed issues corrected

| Area | Trigger and correction | Coverage |
| --- | --- | --- |
| Editor headers | Panes narrower than 480px forced actions onto a second row. Compact single-row headers retain all actions; phone buttons retain their previous 32px width. | Toolbar checks at 828, 1280, 1600, and 1920px, both themes and Explorer states. |
| Toast capacity | The fifth simultaneous toast entered a synchronous loop while dismissal removed children asynchronously. Capacity eviction now removes the oldest element synchronously. | Eight-notification burst; app remains responsive. |
| Storage notices | A zero-duration blocked-storage notice disappeared immediately. Zero duration now persists until dismissal. | Storage-blocked event and explicit dismissal. |
| XPath persistence | Clear and history navigation changed textarea values without scheduling autosave. Both now save the changed expression. | Named query and playground draft persistence. |
| CPI AVTs | Literal quotes or XPath-comment markers before an attribute expression masked supported CPI setters. XPath quote/comment state now applies only within expressions. | Apostrophe, comment marker, and encoded quote fixtures. |
| CPI text templates | Calls inside enabled XSLT 3.0 text templates were ignored. The scanner tracks inherited expansion flags, including enabled CDATA. | Inheritance, disable/re-enable, sibling restoration, escaped braces, literals, and CDATA. |
| Standard runtime | SAP-only preflight rejected a user-defined function using the `cpi` prefix. SAP signature validation now runs only in the CPI runtime. | Custom Standard XSLT function execution. |
| Session execution | Opening a file or shared mapping could leave the outgoing worker running against the new session. Temporary XSLT transitions and share application now cancel that run and clear derived output. | File, temporary share, and saved shared-copy transitions. |
| Text downloads | Whitespace-only successful output was treated as empty. Downloads now reject only an empty string. | Whitespace-only execution and exact downloaded bytes. |
| Console navigation | XML-input errors could jump to XSLT, and historical errors followed the current mode. Links now retain the original editor, mode, model, and item, and avoid targeting a replacement item. | XML preflight, cross-mode XSLT and XPath errors, and replacement temporary items. |
| Error-line offsets | App trimming and Saxon's own stylesheet compilation shifted diagnostics when editors had leading blank lines. Validation retains original sources, and engine locations receive the leading-line offset; lines found directly in the source remain unchanged. | XML validation in both modes, live validation, and CPI compile/runtime errors with leading lines. |
| Build verification | The CI raw-source script check printed failure but exited successfully. It now explicitly fails, and rejects missing or empty built HTML. | Bash fixtures and existing production-asset test. |
| Distribution notices | Production omitted fflate's full MIT license and referenced an unavailable node_modules path. Source and production now include its license; the copyright notice matches the installed version. | Exact source license comparison and production license HTTP assertions. |
| Screenshot capture | Reused storage could restore XPath for a scenario labelled XSLT. Capture now awaits session restoration and explicitly selects either requested mode. | Script syntax and mode-selection review. |

## Requested output behavior

XML is automatically pretty-printed after each successful run. The existing formatter retains mixed content, leaf text, CDATA, and `xml:space="preserve"`; DTDs and unsupported token structures remain intact. Copy and Download use the displayed formatted XML. JSON and text retain the processor's serialization, including numeric precision and significant whitespace. Dedicated tests cover nested XML, mixed content, preserved whitespace, clipboard contents, and downloads.

## Documentation

Updated the README, architecture, development, testing, transform and feature references, security/dependency notices, and contribution checklist. Removed obsolete test totals and references to unavailable release tools. Historical plans and audits retain their dated context. Local link targets across 40 existing Markdown files were checked without missing paths.

## Verification

- Published dev [E2E CI](https://github.com/linusdevx/XSLTDebugX/actions/runs/52956658764): passed.
- Published dev [CodeQL CI](https://github.com/linusdevx/XSLTDebugX/actions/runs/52956658780): passed.
- Final local production build: passed.
- Focused source checks for XML formatting, outgoing-run cancellation, toast capacity, sticky notices, and XPath persistence: nine passed before the additional saved-share fixture.
- Full production Chromium suite: 323/323 passed in 15.6 minutes, before the additional focused error-navigation changes.
- Post-full production regression sweep: 69/70 passed; the remaining compile-line case exposed Saxon's own leading-whitespace offset, which was corrected.
- Final production CPI/console/error-navigation checks after that correction: 28/28 passed in 1.3 minutes, including compile and runtime errors with leading source lines.
- Local environment uses Windows and Node.js 25.2.1; GitHub CI uses Ubuntu and Node.js 24.

Check CI for the commit containing these changes before merging.

Saxon-JS runtime error metadata can identify a nearby instruction or closing tag. Runtime locations are explicitly labelled approximate; the console link and Monaco marker use the same reported location. Static/compile errors use structured engine locations and original-source expression matching. CPI rewriting preserves newlines. Intentional `xsl:message terminate="yes"` is presented as a warning and halts the run.
