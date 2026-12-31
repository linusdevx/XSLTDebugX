# JavaScript integration review

Three agents reviewed all 22 application JavaScript files, grouped by ownership. The parent integrated their fixes on `feature/ui-revamp` and reviews the combined production build.

This table records the original audit. The subsequent cleanup moved the mixed helper file into its existing owners.

| Group | Files |
| --- | --- |
| Workspace and storage | workspace-store, session-controller, explorer, backup, runtime-profile, mode-manager |
| Editors and UI | editor, panes, pane-layout, ui, ui-refinements, state, themes, modal |
| Runtime and data | transform, transform-core, execution-worker, validate, xpath, files, share, examples-data |

The runtime review also covered the worker build script. The SEO review covered Vite packaging, asset references and Cloudflare cache/indexing headers. Vendor engine internals were not rewritten.

## Current ownership after cleanup

- transform.js owns execution lifecycle and output freshness.
- ui.js owns UI preferences, Undo feedback, panel search, and session-title initialization.
- xpath.js owns query evaluation and namespace management.
- files.js owns uploads, downloads, and single-case import/export.
- modal.js owns dialogs and example presentation helpers.
- pane-layout.js, runtime-profile.js, session-controller.js, and workspace-store.js retain their focused responsibilities.

The mixed js/ui-refinements.js file was removed. There are now 20 ordered browser modules plus execution-worker.js; index.html and Vite use the same module order. The existing regression specifications continue to verify the moved behavior.

## Confirmed fixes

- Format and Minify affect only the active XML mode and preserve Undo, text, CDATA, mixed content, whitespace-only xsl:text and xml:space. XML with a DTD or incomplete token structure is left intact.
- XML transform output is automatically pretty-printed after each successful run, preserving mixed content, leaf text, CDATA, and xml:space. JSON/text retain the engine's serialization and numeric precision. Copy and Download use the displayed value; text downloads retain leading/trailing whitespace, and copied XPath nodes retain their namespace declarations.
- CPI parameters retain their string values and whitespace. Prototype-like header names and XPath/namespace names work correctly. Executable-call detection ignores literal text, quoted strings and comments; array/map arguments are counted correctly.
- CPI snippets honor existing root namespace declarations, including spaces around the equals sign, without duplicating declarations or losing the cursor position.
- Example loading clears stale output and awaits execution, with a generation guard preventing an older pending example from replacing a newer choice. Hint expressions split at the final description delimiter.
- Delayed file reads cannot overwrite a changed editor, another session or a newer file selection.
- Conflict copies include the latest edits and metadata. Clear captures its initiating mode and record before waiting and runs in the persistence queue.
- Backup preview validation ignores superseded or cancelled reads and disables import while validation is pending. Folder moves enforce the depth limit across the entire subtree.
- Explorer, console and key/value parent keyboard controls leave child-button actions intact. Console search, reading position, cancellation and buffered error counts remain consistent.

## Footer

Build date and short revision are restored beside the social links, following the dev placement, without the product version. Main historically placed the build between the author and GitHub links. The compact footer shows build details on desktop/tablet; phones retain access through About. Save feedback keeps its own space.

## Shared contracts checked

The application still uses one mode manager and isolated XML models; controller operations serialize through the save queue; the worker streams messages and returns output/captured CPI values; backups import new copies; sharing retains the CPI Helper raw-deflate contract. The build fingerprints the worker and its matching engine together.

The subsequent layout/transition review removed automatic Output collapse when Explorer widens, fixed the first drag to pin every visible pane, and made presets discard manual widths. XPath now honors its saved Results collapse state on mode return. Silent cancellation settles the outgoing run state before a mode/session switch resets result data.

Regression specifications cover editor preservation, runtime data integrity, workspace races, console behavior, CPI/examples, toolbar layout, SEO/loading, and the existing application workflows. Final verification results are recorded in FEATURE_VERIFICATION.md.

The full audit ran 263 tests, identifying seven failing checks. Native Chrome XML error handling now supports both known browser namespaces; Saxon-JS receives a safe internal alias for __proto__ while input/history remain unchanged; result copying uses raw values committed with the rendered result; toolbar checks target each mode's visible header. All 78 final affected-workflow tests pass without skips or retries.
