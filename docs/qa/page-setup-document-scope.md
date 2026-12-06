# Page setup: document-wide apply

Base PR139: `bd113fb2282499bbbe723982784de0f8510dcdf1`. Branch: `feat/page-setup-document-scope`.

The existing page-setup dialog showed “문서 전체” but Confirm always called `setPageDef` for one section. It now applies the dialog’s eleven visible values to every existing section in one normal snapshot/history operation. These are paper width/height, seven margins, orientation and binding. No engine, native API, type or wire change is required.

[Hancom’s page-setup help](https://help.hancom.com/hoffice/multi/ko_kr/hwp/format/setting_paper/setting_paper.htm) describes document-wide paper settings across sections and a separate new-section insertion at the cursor. No existing normal insertion command was found in the public bridge/WASM commands. “새 구역으로” is therefore disabled, visibly explained and rejected if its value is forced. Inserting a new section remains incomplete; no new current-section option was added.

## Exact apply and preservation contract

“문서 전체” copies the whole visible form, including values the user did not edit. An unchanged displayed field uses the current dialog section’s exact HWPUNIT value, avoiding a one-decimal millimetre conversion. Orientation changes preserve untouched original dimensions. Another section with the same rounded display but a different exact HU intentionally adopts the current value.

Confirming an untouched form **changes other sections when their values differ**. It is a no-op only when all eleven visible fields already match exactly in every section. No-op and Cancel create no write/history entry. The dialog explains that document-wide apply makes existing sections’ paper and margins equal.

The existing setter updates each section’s PageDef in place. Hidden PageDef/SectionDef fields, body/header/footer text and formatting, section numbering, page-border/background variants, first-page flags and header/footer inclusion flags remain section-specific. Expected body reflow and page geometry changes follow the existing setter. The normal injected services path creates one Undo/Redo group and retains the cursor position. The pre-existing services-absent fallback still applies directly without history; it is not an undo-group guarantee.

Generation, section count and all captured visible PageDefs are rechecked before applying. Read-only/form contexts, unsupported scope, stale settings and invalid/nonfinite/negative/out-of-u32 inputs are refused before writes. The existing body-size limit is retained. This is a UI connection to the existing per-section setter; no new large-document batching/performance claim is made.

## Focused evidence

- Actual DOM select/Confirm/Cancel handlers, production ModalDialog/router, production SnapshotCommand/CommandHistory and bridge: **9 passed, 0 failed, 0 skipped** with the exact PR139 source-matched WASM.
- Cases include three genuinely independent loaded sections; nonzero dialog section; complete eleven-field application; same-display/different-HU adoption; unchanged heterogeneous form; exact all-equal no-op; Cancel; disabled/forced new-section; invalid input; stale generation/count/PageDef; read-only/form guard; single history entry; exact original HWP bytes after Undo; exact Redo state.
- Public HWP/HWPX export/reopen preserves all eleven visible values, three sections, their distinct section settings, body/HF text and border/background/first-page/inclusion metadata. HWP full SVG is exact after reopen. HWPX rendering has the explicit limitation below.
- One focused native example proves the existing setter retains each section’s high PageDef.attr bits, runtime pagination tolerance, non-page SectionDef metadata, paragraph/control/HF contents and formatting, and synchronizes the first SectionDef control’s PageDef. Paragraph layout `line_segs`, including nested header/footer paragraph segments, are excluded from this native source equality; width changes legitimately reflow body segments. This example therefore does not certify unchanged stored header/footer line-segment data. Runtime pagination tolerance is an in-memory preservation check, not a claim that the field is stored in both formats.
- Candidate-bound TypeScript and `git diff --check` passed. All tests stay in memory; the installed ZIP library only assembles the synthetic multi-section input in memory. No cleanup/deletion suite, broad Rust regression, GUI, original SDK mutation, installation or deployment was run.

From this checkout with preserved candidate artifacts:

```sh
GEULGYEOL_PAGE_SETUP_ENGINE="$PWD/../.qa-artifacts/page-border-header-footer/pkg-v2" \
node --test desktop/tests/page-setup-document-scope.test.cjs

rhwp-studio/node_modules/.bin/tsc -p rhwp-studio --pretty false

python3 ../.qa-artifacts/page-setup-document-scope/run-cargo.py run --offline --locked \
  --manifest-path engine/Cargo.toml --example page_setup_document_scope_check
```

## Existing HWPX reflow limitation

The initial strict full-SVG HWPX check failed after the first section’s width changed. A separate diagnostic on the unchanged PR139 engine reproduced the same result using only the pre-existing **single-section** `setPageDef(0, next)` route: exactly eight body glyph baselines shift from `162.5066666666667` to `161.84`. Untouched HWP/HWPX reopen is exact; changed HWP reopen is exact.

The final test keeps this distinction: HWP requires full-SVG equality. HWPX must have exactly the same eight changed SVG text lines as the independent existing-single-setter comparison, with only their `y` coordinate changed by `2/3px`; text, style, x, advance and every other SVG line remain exact. No bounding-box omission or arbitrary tolerance hides other differences. This does **not** claim full-SVG HWPX equality, fix reflow/serialization, identify its internal cause, or certify external Hancom compatibility. The existing cross-format reflow issue remains incomplete and is tracked separately; held recovery work was not opened.

## Source and binary provenance

The existing read-only PR139 `pkg-v2` candidate is reused after **all 972 recorded source/Cargo inputs and the one recorded blank-template resource matched** this exact base. Six `include_bytes!` fallback files in `blank2010_assets` were absent from those original build-input lists. A current audit matches all six to the exact PR139 Git blobs and frozen original feature checkout; it does not retroactively claim they were recorded at build time. This is UI-only reuse of the unchanged existing candidate, not a new complete build-input attestation. No product engine input changed and no SDK rebuild was needed. The new native example is test-only, outside the reused library build graph.

Candidate WASM SHA256: `634bdaaad3927d3018cb91c80133e7919c59a264c20e82a95092051eb77f7708`. The preserved original SDK remains `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`.

Evidence directory: `.qa-artifacts/page-setup-document-scope/`. It retains the valid UI RED (`ui-red.tap`), original full-SVG failure (`actual-fixture-corrected.tap`), exact diagnostic (`render-diagnostic.json`), final bounded runtime pass (`actual-bounded-green.tap`), native contract proof (`native-contract-green.log`), TypeScript log, candidate reuse proof and final manifest. Fixture setup/compiler diagnostics are retained and are not reported as feature RED evidence. Root also completed the separate production UI build against the same frozen source and PR139 candidate: 264 modules and seven outputs, fresh output with `write:false`, no engine rebuild/SDK change, GUI or deployment. All seven emitted output hashes and the candidate WASM hash were independently checked. Evidence: `.qa-artifacts/20261206-page-setup-build/proof.json` and `root-ui-input.json`. Root owns commit/push and publication; independent review status is recorded separately.

Historical manifest identifiers are retained in `final-manifest-before-resource.json` and `final-manifest-before-doc-fix.json`. They were reconstructed afterward by reversing only the documented metadata/doc change; their exact bytes match the previously announced SHA256 values. `manifest-history-reconstruction.json` records this distinction.
