# Workspace UI revamp

The redesign lives on **feature/ui-revamp**, based on dev. Production is deployed from main to https://xsltdebugx.pages.dev/; the existing dev preview is https://dev.xsltdebugx.pages.dev/.

## Design

The first header row identifies the current session and contains save and workspace utilities. The second row contains runtime selection, pane views, examples, language mode, and Run. Smaller screens use the session menu for secondary commands.

System typography makes interface labels readable while Monaco and query results retain monospace text. Flat surfaces, restrained borders, and a quiet status bar keep code central. Input, Transform, and Output retain their familiar order. Wide screens show all panes; Explorer reduces the visible pane count only when the available width is insufficient.

## Workflow changes

- Results show completion time, input changes, failures, and cancellation. A failed run preserves the previous successful output with an explicit label.
- Clear XML affects only the active mode. Pane clears preserve Monaco Undo; a session reset offers guarded Undo before subsequent edits or session switches.
- XPath namespaces can be detected or edited and are saved with query metadata, backups, and case files. Invalid or duplicate prefixes block execution with an inline message.
- Search appears on demand in console and key/value panel headers. Duplicate CPI names show precedence beside the affected row. Console errors offer a jump to their source line.
- Examples show suggested difficulty and output type. Single-case JSON export/import complements workspace ZIP backups; import always creates a new saved item.

## Execution and build

The serve script first generates lib/execution-worker.js, then serves the source app. The build script bundles both stylesheets and all UI scripts, emits the execution worker into dist/lib, copies Saxon-JS and the XML DOM license, and produces the static Cloudflare Pages artifact. The preview script serves this artifact on port 8000.

The worker uses the existing Saxon-JS engine with @xmldom/xmldom for XML DOM operations. It preserves computed CPI headers/properties and streams xsl:message. Cancel terminates the worker; each run uses a new worker, and execution stops after a configurable limit (60 seconds by default). Source data stays in the browser.

## Validation

The production build is covered by the existing browser regression suite and focused cases for worker cancellation, CPI capture, stale output, Clear/Undo, namespace persistence, case import, and responsive layout. Screenshots cover XSLT and XPath in both themes at desktop and phone widths.

## SAP color reference

The supplied SAP RGB.ase contains 56 colors. The reference palette provides Blue 7 (#0070F2) for primary actions, Blue 2 (#D1EFFF) for light shell surfaces, Blue 10 (#002A86) for the status bar, Blue 11 (#00144A) for dark shell surfaces and light-theme text, Grey 2 (#EAECEE) for the light workspace, Grey 7 (#475E75) for supporting text, and Grey 10/11 as dark surface options. The extracted swatches are recorded in sap-color-palette.json.

The supplied brand guidance recommends solid colors in functional product UI. The user prefers the earlier SAP-blue gradient treatment, so the final shell keeps restrained blue gradients while retaining Blue 7 for primary controls. White code surfaces remain distinct from the blue shell and grey pane headers. The RGB swatch and pasted guidance differ for Grey 6, so the UI uses the RGB swatch value where needed.

Editor spacing uses one 5-pixel resize gutter with no extra flex gap. Workspace padding is 6 pixels.

## Motion

Pane and console transitions use 180 ms easing without overshoot. Mode selection uses 160 ms, dialogs enter with a short 6-pixel fade, and menus use a 120 ms fade. The running logo pulse and first-click ripple were removed. Reduced-motion preferences disable decorative CSS motion and smooth editor/pane scrolling.

Final verification: production build and whitespace checks pass; 31 targeted workflow checks and 10 final motion/dialog/responsive checks pass. The earlier broad run passed 186 of 189 tests; its three failing timing/mobile checks were corrected and passed targeted rechecks.

## Pane collapse and expansion

Saved pane ratios are applied only to expanded panes. The available width is measured from the workspace after subtracting Explorer, collapsed tabs, gutters, and margins. Ratios are recomputed after view and window changes, and desktop sizing is cleared on phones. The resize gutter is available only when both adjacent panes are expanded. Automatic Output reveal uses the same layout calculation as manual expansion.

Double-clicking a gutter or resetting layout from Settings invalidates pending resize saves, so an older pointer-up operation cannot overwrite the reset. Layout restoration also waits until active resizing has finished.
