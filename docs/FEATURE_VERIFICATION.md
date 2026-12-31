# UI revamp feature verification

Verified locally on `feature/ui-revamp`, using Chromium against the static production bundle at http://localhost:8000/. The bundle uses the same build command as Cloudflare Pages. Production and dev deployments were not changed.

## Existing feature coverage

The full integrated suite checked **263 cases**: 256 passed and seven failed. Those failures exposed native XML parse-error namespace handling, Saxon-JS's handling of the __proto__ prefix, copying Monaco's presentation whitespace, and toolbar tests selecting a hidden XPath header. All seven checks were corrected; **all 78 final affected-workflow rechecks pass** against the rebuilt production bundle, with zero skips or retries.

The full run verified all **66 examples and 225 XPath hints**, including the adapted SAP XSLT 2.0 purchase-order mapping. Workspace, persistence, backup, conflict, sharing and CPI workflows passed in that run. The final checks also exercise namespace alias collisions, quoted text, comments and EQNames without changing the visible query.

| Area | Workflows checked |
| --- | --- |
| Workspace | Create and rename saved mappings/queries, favorites, duplication, folders, moves, Trash and restore |
| Save and restore | Independent mode drafts, named sessions, reload recovery, outgoing edit flush, Ctrl+S, failed saves and retries, concurrent-tab conflicts |
| Backups | ZIP export/import, exact source round-trip, pending-edit flush, corruption/schema/checksum rejection, transactional rollback |
| XSLT and CPI | Worker execution, cancellation, previous output after failure, runtime profiles, headers/properties, preflight errors and xsl:message |
| XPath | Expressions, node results, mode isolation, namespace detection/editing/persistence and validation |
| Share and ingress | Sender/receiver round-trip, CPI Helper transfer contract, preview/cancel, safe opening, size limits, file/example ingress |
| Editor and layout | Format/copy/wrap/clear/Undo/download, pane collapse and expansion, resize persistence/reset, automatic Output reveal |
| App controls | Examples, Help, Settings, About, saved preferences, visible save feedback, desktop/phone containment and reduced motion |

## Audit findings and fixes

- XML context-menu Minify wrote the active source into the hidden mode's model. It now edits only the active model, uses normal save/validation listeners, and isolates the edit on the Undo stack.
- Console and key/value header keyboard handlers consumed Enter/Space from child controls. Parent toggles now respond only when the parent itself is focused; child buttons and search inputs retain their native behavior.
- The legacy console test helper read nonexistent `clog.getMessages`/`clog.clear` APIs. It now reads real console DOM lines and calls the actual clear function.
- Light-theme panels were too gray. Explorer, code and console surfaces are white, pane headers use a white-to-pale-blue gradient, and the surrounding workspace is lighter. SAP blue gradients remain on the header and footer.
- Build date and short hash are restored beside the footer's social links without the product version. Small editor panes use aligned rows so all toolbar actions remain visible.
- The complete JavaScript audit and fixes are documented in [JAVASCRIPT_REVIEW.md](JAVASCRIPT_REVIEW.md); CPI examples and the personal-project scan are documented in [CPI_EXAMPLES_REVIEW.md](CPI_EXAMPLES_REVIEW.md).

Supplementary checks exercise Minify isolation in both modes, keyboard controls, filtered console copying, XML/JSON/text download contents and Output Undo, named save/reload/run/case/ZIP export, XPath history and context-menu copy, and malformed-XML recovery. JSON download validation allows the existing pretty-print formatting and checks the resulting data and editor contents.

Desktop and phone screenshots were inspected in light mode; responsive checks cover both themes. The usage guide works without JavaScript, all fingerprinted app/engine/worker assets resolve, production is indexable, and a separate Cloudflare dev build correctly produces preview noindex metadata and headers.

This is local Chromium verification, including emulated phone widths. It does not assert native Safari/Firefox coverage or a deployed Cloudflare preview.

After restoring the single-row header and grouping its controls, 25 focused Chromium checks passed across runtime profiles, editor toolbars, app options, workspace regressions, and responsive layouts. This includes current-session highlighting through Explorer selection and language changes. The final production build also passed.

## Custom layouts and data transitions

The layout audit passed 35 checks, including all twelve combinations of XSLT/XPath, Explorer open/closed, and Editors/All/Output presets. The subsequent broader transition run checked 77 cases: 75 passed; two assertions needed correction for internal persisted row IDs and floating Monaco-menu automation.

Final affected checks passed: 25 layout/runtime/session cases, a prototype-name XPath copy command check, and the command-palette copy UI workflow. The copy tests use registered Monaco commands and the command palette; this does not claim repeated native floating-menu click coverage.

- First dragging either divider, including extreme movement, keeps the untouched pane in place and Output within the workspace.
- Explorer resizing preserves selected panes. Manual layouts unselect presets; selecting a preset clears custom ratios and restores default Explorer width and pane visibility.
- Custom widths survive mode switches and reload independently for XSLT and XPath. A shared custom Explorer width is reflected in both modes' preset selection.
- XML, XSLT, CPI headers/properties, XPath expressions/namespaces, and source metadata survive layout, runtime, and mode transitions in named sessions and drafts.
- Layout-only changes do not advance saved-session revisions or trigger conflicts in another browser tab. Pending edits survive mode changes and reload; true two-tab conflicts preserve the second editor as a new copy.
- A runtime change during execution retains inputs and marks the old-profile result stale. Switching mode during execution cancels the worker and settles its output state. XPath Results collapse/preset state is restored on mode return.

All checks above use local Chromium and the production bundle; the Cloudflare deployments were not changed.

## Consolidation cleanup

Removed css/ui-refinements.css and js/ui-refinements.js after integrating their effective styles and behavior into their existing owners. The canonical stylesheet is css/style.css; execution/output state, UI helpers, XPath namespaces, case IO, and example presentation now live in transform.js, ui.js, xpath.js, files.js, and modal.js. Focused runtime, layout, session, and storage modules remain separate.

The cleanup production build passed. All 20 browser modules exist and use identical source/build ordering; JavaScript syntax and whitespace checks pass. The integrated cleanup run passed 80 cases without retries or skips. After restoring About spacing, all five UI option checks passed again. Computed-style and geometry comparisons match across 56 editor scenarios and 20 dialog scenarios; static dialog comparisons disable decorative motion. CSS source size decreased from 148,449 to 108,830 bytes, and emitted production CSS decreased from about 98 KB to 87 KB.

Contributor, architecture, feature-reference, development, testing, and usage documentation now reflects the current runtime labels, IndexedDB persistence, module ownership, worker execution, and asset packaging. Historical audit counts remain documented as historical results.
