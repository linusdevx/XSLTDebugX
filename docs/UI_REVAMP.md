# Workspace UI revamp

The redesign lives on **feature/ui-revamp**, based on dev. Production is deployed from main to https://xsltdebugx.pages.dev/; the existing dev preview is https://dev.xsltdebugx.pages.dev/.

## Design

One compact header row keeps Explorer, the current session, and Save on the left. The command area restores the older UI grouping: pane views; Share and Examples; language and runtime; theme, Help, Settings, and About; then Run. Small separators distinguish the groups. Runtime, views, and language use matching segmented controls. SAP IS is the compact label for SAP Integration Suite; its tooltip explains the Cloud Integration simulation. Smaller screens use the session menu and Settings for secondary commands.

Compact monospace labels restore the familiar IDE character. SAP-blue gradients distinguish the header, pane toolbars, and status rail from white editor canvases in the light theme. Input, Transform, and Output retain their familiar order and green, blue, and amber accents. Explorer resizing preserves the chosen panes and adjusts their available width.

## Workflow changes

- Results show a compact completion state and rounded duration; detailed timestamps remain in the console. The output strip also marks input changes, failures, and cancellation. A failed run preserves the previous successful output with an explicit label.
- Clear XML affects only the active mode. Pane clears preserve Monaco Undo; a session reset offers guarded Undo before subsequent edits or session switches.
- XPath namespaces can be detected or edited and are saved with query metadata, backups, and case files. Invalid or duplicate prefixes block execution with an inline message.
- Search appears on demand in console and key/value panel headers. Duplicate CPI names show precedence beside the affected row. Console errors offer a jump to their source line.
- Examples show suggested difficulty and output type. Single-case JSON export/import complements workspace ZIP backups; import always creates a new saved item.

## Execution and build

The serve script first generates lib/execution-worker.js, then serves the source app. The build script bundles the canonical css/style.css and all UI scripts, emits the execution worker into dist/lib, copies Saxon-JS and the XML DOM license, and produces the static Cloudflare Pages artifact. The preview script serves this artifact on port 8000.

The worker uses the existing Saxon-JS engine with @xmldom/xmldom for XML DOM operations. It preserves computed CPI headers/properties and streams xsl:message. Cancel terminates the worker; each run uses a new worker, and execution stops after a configurable limit (60 seconds by default). Source data stays in the browser.

## Validation

The production build is covered by the existing browser regression suite and focused cases for worker cancellation, CPI capture, stale output, Clear/Undo, namespace persistence, case import, and responsive layout. Screenshots cover XSLT and XPath in both themes at desktop and phone widths.

## SAP color reference

The supplied SAP RGB.ase contains 56 colors. The reference palette provides Blue 7 (#0070F2) for primary actions, Blue 2 (#D1EFFF) for light shell surfaces, Blue 10 (#002A86) for the status bar, Blue 11 (#00144A) for dark shell surfaces and light-theme text, Grey 2 (#EAECEE) for the light workspace, Grey 7 (#475E75) for supporting text, and Grey 10/11 as dark surface options. The extracted swatches are recorded in sap-color-palette.json.

The supplied brand guidance recommends solid colors in functional product UI. The user prefers the earlier SAP-blue gradient treatment, so the final shell keeps restrained blue gradients while retaining Blue 7 for primary controls. White code, Explorer and console surfaces remain distinct from the blue shell and white-to-pale-blue pane headers. The RGB swatch and pasted guidance differ for Grey 6, so the UI uses the RGB swatch value where needed.

Editor spacing uses one 5-pixel resize gutter with no extra flex gap. Workspace padding is 6 pixels.

Explorer uses a blue open-state toggle, a separate creation-action row, matching blue filters, and a persistent highlight for the current saved session. Long session titles expose their full text in a tooltip. Touch screens keep row actions visible without hovering; desktop and mobile retain the inline sidebar and dismissible drawer layouts.

## Motion

Pane and console transitions use 180 ms easing without overshoot. Mode selection uses 160 ms, dialogs enter with a short 6-pixel fade, and menus use a 120 ms fade. The running logo pulse and first-click ripple were removed. Reduced-motion preferences disable decorative CSS motion and smooth editor/pane scrolling.

Final verification: production and preview builds and whitespace checks pass. The full integration audit checked 263 cases; its seven failing checks were corrected, and all 78 final affected-workflow checks pass. Detailed scope and results are in [FEATURE_VERIFICATION.md](FEATURE_VERIFICATION.md).

## Pane collapse and expansion

Saved pane ratios are applied only to expanded panes. The available width is measured from the workspace after subtracting Explorer, collapsed tabs, gutters, and margins. Ratios are recomputed after view and window changes, and desktop sizing is cleared on phones. The resize gutter is available only when both adjacent panes are expanded. Automatic Output reveal uses the same layout calculation as manual expansion.

Double-clicking a gutter or resetting layout from Settings invalidates pending resize saves, so an older pointer-up operation cannot overwrite the reset. Layout restoration also waits until active resizing has finished.

Manual pane resizing, collapse/expansion, and Explorer resizing leave all layout presets unselected. Selecting Editors, All, or Output restores that preset's pane visibility, clears the current mode's saved custom ratios, and resets Explorer to its default width. XSLT and XPath custom ratios remain independent. During dragging, every expanded pane has a fixed basis so the untouched pane cannot drift offscreen; drag limits also adapt when a pair is narrower than the usual minimum widths.
