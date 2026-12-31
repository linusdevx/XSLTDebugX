---
description: "Saxon-JS worker execution, CPI namespace rewriting, parameter binding, output formatting, and error mapping."
applyTo:
  - "js/transform.js"
  - "js/transform-core.js"
  - "js/execution-worker.js"
---

# Transform Module Guidelines

XSLTDebugX simulates one SAP Cloud Integration mapping step, runs general-purpose stylesheets in Standard XSLT runtime, and evaluates XPath independently. The separate [CPI Helper plugin](https://github.com/dbeck121/CPI-Helper-Chrome-Extension/blob/dev/plugins/xsltDebugX.js) can provide trace context through a share URL. Processing runs in the browser; see the [README](../../README.md) for workflows and client-data privacy.

## Execution owners

| File | Responsibility |
| --- | --- |
| `js/transform.js` | Run controls, preflight, worker lifecycle, parameters, output language and formatting, captured values, and result freshness |
| `js/transform-core.js` | Shared `XSLTCore.cpiCallSource()`, `rewriteCPICalls()`, and `ensureJsExcluded()` helpers |
| `js/execution-worker.js` | Worker DOM support, Saxon-JS execution, CPI interceptors, streamed messages, and structured errors |
| `js/validate.js` | Input/CPI validation and error-line mapping to the original stylesheet |
| `scripts/build-worker.mjs` | Bundles the worker and its xmldom dependency |

`npm run serve` generates `lib/execution-worker.js` before starting the source server. After changing the worker or `transform-core.js`, regenerate it with `node scripts/build-worker.mjs` before reloading. `npm run build` generates the production worker and fingerprints it together with Saxon-JS. Keep source and build script order in sync.

## Run lifecycle

`runTransform()` guards readiness and concurrent execution, reads the active XML/XSLT, and runs `preflight()`. It captures the current model, runtime, and input headers/properties before awaiting `executeTransform()`.

`executeTransform()` creates a dedicated worker for the run. The worker evaluates the XPath `transform(map { ... })?output` function with stylesheet text, parsed source XML, and serialized delivery. The main thread receives output, elapsed time, computed CPI values, or a structured error. It terminates the worker and clears the timer after completion or failure.

Cancel and mode/session transitions terminate the active worker. The configurable time limit defaults to 60 seconds. The Run spinner remains visible for at least 300 ms when execution started; validation failures do not incur that delay.

## CPI rewriting and capture

CPI simulation applies only when the XSLT runtime is `cpi`; Standard runtime skips CPI preprocessing and parameter bindings. XPath evaluation does not use the CPI input panels.

`XSLTCore.cpiCallSource(xslt)` locates executable calls while ignoring XML comments, CDATA, XPath string literals, and nested XPath comments. `rewriteCPICalls(xslt)` returns `{ rewritten, hasCPI }`. If no supported calls are found, it returns the original stylesheet.

For supported `cpi:setHeader` and `cpi:setProperty` calls, the rewriter selects an unused `xdCpi` prefix bound to `http://saxonica.com/ns/globalJS`, replaces executable calls with worker interceptors, and excludes the generated prefix from result namespaces. Existing user namespace declarations and literal text remain intact. `ensureJsExcluded()` is a compatibility helper for a user-authored `js` prefix; the worker does not call it as a separate preprocessing step.

The worker installs `self.cpiSetHeader` and `self.cpiSetProperty` for the run. Saxon evaluates their XPath arguments, and the worker converts the resulting values to strings with its local `stringValue` helper. Arrays are concatenated and DOM nodes use `textContent`. Captured dictionaries have null prototypes. Interceptors return an empty string and are removed in the worker's `finally` block.

Headers and properties are read through declared `xsl:param` names. `cpi:getHeader` and `cpi:getProperty` are not supported Cloud Integration setters. `$exchange` is a simulated placeholder, not a tenant exchange object.

## Parameter binding

`buildParamsXPath()` constructs the `stylesheet-params` map used by the worker's `transform()` call. It supplies a dummy `exchange` parameter and named inputs from headers followed by properties.

- Names are trimmed and checked by `isValidNCName()`; invalid names are skipped with a warning.
- Values remain strings, including whitespace; single quotes are doubled for XPath literals.
- Duplicate names replace an earlier map entry rather than producing duplicate map keys. Later rows win, and properties take precedence over headers.
- A user input named `exchange` replaces the dummy entry.

Cast numeric parameters explicitly in a stylesheet when needed.

## Validation and error reporting

`preflight()` checks XML/XSLT and, in CPI runtime, validates supported function names, argument counts, namespace declarations, and exchange binding. Hard errors prevent execution; missing result-prefix exclusion can produce a warning.

Worker errors retain useful fields such as `xsltModule`, `xsltLineNr`, and string error-object values. The main thread first uses structured error information, then searches the original stylesheet for an expression from the message, and finally falls back to message line numbers. Runtime locations are labelled approximate because Saxon-JS can identify a nearby instruction or closing tag. The original stylesheet is never replaced by the rewritten buffer.

Line locations remain best-effort: repeated expressions and engine-reported runtime locations can be ambiguous. Console links retain their originating editor, language mode, and item; they restore that mode before navigation and avoid targeting another item. Validation and execution preserve leading source lines. Test the actual failing expression and message rather than assuming every reported line identifies the exact instruction.

## xsl:message

The worker temporarily intercepts Saxon's `console.log` messages beginning with `xsl:message: `. It posts each message immediately; `executeTransform()` displays it through `clog()` as an amber warning before the final outcome. The main thread's `console.log` is not patched. The worker restores its original logger in `finally`.

`terminate="yes"` halts execution. Its termination message is logged as a warning, while the output state records failure and retains any previous successful result. XPath has no `xsl:message` instruction.

## Output display and downloads

After a successful run, `transform.js` detects XML, valid JSON objects/arrays, or plain text. XML is automatically pretty-printed with `prettyXML()` from `panes.js` before entering the read-only Output editor. The formatter preserves mixed content, leaf text, CDATA, and `xml:space`; DTD or unsupported token structures remain intact.

JSON and text keep the processor's exact serialization. JSON parsing is used only to detect its language, so large numbers and whitespace are not rewritten. Copy and Download use the displayed editor value: formatted XML, or original JSON/text. The badge and filename extension match the detected language.

For CPI runtime, computed headers/properties take precedence over pass-through input values. Standard runtime leaves output CPI panels empty. A successful empty result counts as completed output. Failures and cancellation retain the previous result with a status label. Changes to source, runtime, or input values mark the completed result stale.

## Change and verification checklist

- Preserve the user's source and mode-specific models.
- Keep worker cleanup, cancellation, limits, and structured errors intact.
- Test literal text, quoted strings/comments, namespace collisions, dynamic setter values, duplicate parameters, and `xsl:message` termination when changing CPI preprocessing.
- Check XML formatting, exact JSON/text copy/download, previous-output retention, and stale-result state when changing rendering.
- Regenerate the worker after worker/core changes, and verify the production bundle when changing packaging.
- Run relevant Playwright workflows; the CI suite runs Chromium against `dist/`.

## References

- [Architecture](ARCHITECTURE.md)
- [Testing](TESTING.md)
- [Saxon-JS JavaScript extension functions](https://www.saxonica.com/saxon-js/documentation/#!extensibility/js-calls)
- [SAP Cloud Integration documentation](https://help.sap.com/docs/cloud-integration/)
- [XPath 3.1 specification](https://www.w3.org/TR/xpath-31/)
