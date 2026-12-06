# Arc outline closure — bounded candidate

Stacked base PR136 `527e75b9739e1e895b7fefa391463d48b0e57f1f`, branch `feat/arc-outline-type`. Root selected this base before Arc production changes to reuse the reviewed common form-preservation helpers. The initial main6e RED and the stacked-base RED are retained. No shadow authoring, SVG or wire feature is duplicated in this delta.

## Behavior and limits

The existing line-tab buttons now select open Arc0 / Pie1 / Chord2 for one eligible root-body Arc: floating, positive dimensions, unrotated/unflipped identity rendering matrix, supported stored kind0..2, no textbox/caption, InFrontOfText/BehindText placement, no fill or explicit unpatterned solid fill. Other brush selectors are not faithfully hydrated by the existing dialog and remain outside this capability. Cell/group/header/footer/note/form and transformed contexts remain read-only for this option. Native `arcOutlineTypeSupported` and exact live single-shape selection/context checks control editing; old SDKs without the marker remain disabled.

`arcType` is strictly an integer0..2. The new native path validates current and proposed geometry before mutation; nested/array/wrong-type requests reject. Closure-only changes mutate only `ArcShape.arc_type`, retaining original center/axes, logical and original/current sizes, formatting and source metadata. Exact queried echoes are filtered before legacy setters can normalize unrelated fields. For known stored kinds, same-value root requests/full-getter echoes are no-ops even in tested rotated contexts; equal kind combined with a genuine description change still applies that change. Unknown imported kind7 is exposed read-only and a changed-kind request rejects without source mutation; no general unknown-kind echo/migration or serialization repair is claimed.

The Arc form opts into PR136's existing unchanged-display preservation of border high flags and fill alpha. Its existing props-aware shadow color/offset preservation is reused. Arc does not gain shadow transparency capability. The actual complete form preserves retained fill alpha1, flagged border/shadow colors and offsets87/-631 while applying only `arcType`. Explicit edits to other controls retain their existing paths. The inherited shadow-dialog test adapter supplies the newly captured Arc button array; its existing feature behavior is unchanged.

No renderer/parser/serializer production change is included. Existing affine Arc composition supplies the same curved commands, adding center line+close for Pie, close for Chord and neither for open Arc. Existing HWP byte and HWPX NORMAL/PIE/CHORD encodings are reused. This completes this bounded authoring flow; broader Arc contexts and overall product completion are not claimed. No GUI, Hancom application, PDF or deployment validation was performed.

## Focused evidence

Task-root `.qa-artifacts/arc-outline-type/` retains the following:

- `native-red.log`: initial main6e missing query field, null vs0. `native-stacked-red.log`: same meaningful failure on PR136 before Arc production edits. `model-red.tap`: closure missing and complete-form border/fill normalization before the Arc opt-in.
- `native-full-first.log`: focused native example passes0/1/2, actual SVG closure, exact full source-model preservation, HWP/HWPX and snapshots. The fixture deliberately uses non-axis-aligned axes: center3377/1991, axis1=6943/1653, axis2=3821/-87; original size9901/4403 and current size7603/3607 differ from logical7200/3600. Both formats retain these coordinates/sizes and exact SVG. Source-preservation checks cover retained formatting and metadata; they do not claim all hidden format flags are externally identical after cross-format conversion.
- Native finite guards cover malformed/out-of-range/nested closure, combined rotation/flip/inline/gradient changes and unsupported shadow-alpha authoring, genuine other edits, known-kind rotated echo and unknown kind7 read-only preservation. These are new in-memory Arc feature checks, not a retry of the held historical native failure/recovery investigation.
- `node-final.tap`:19/19, failure0, skipped0. Eight new Arc cases (model4, actual source-WASM dialog3, real CPU CanvasKit1) plus the eleven safe inherited shadow cases. No cleanup-containing color-ref suite was executed in this task.
- Actual dialog capture uses the complete common/transform/margin/caption/line/textbox/corner/fill/shadow/Arc controls, production apply model and actual SnapshotCommand/CommandHistory. It proves0/1/2 transitions, no-op history, exact other exposed properties, SVG, Undo/Redo, public HWP/HWPX save/reopen and HWPX→HWP adapter, stale capability/context rejection and snapshot rollback on rejection/readback mismatch. DOM controls/scheduling are adapters; no browser/GUI is used.
- CPU proof replays actual candidate paint JSON through production `renderPath`, path construction and styled drawing into installed software CanvasKit. Literal command tails and distinct Pie center-boundary/Chord diagonal-boundary pixels are checked; common curved pixels and geometry/style remain identical, and reverting closure restores exact pixels. It does not certify screen or PDF rendering.
- Root separately built the production UI against this same candidate:263 modules/seven outputs, Vite `write:false`, no SDK modification/GUI/deployment. Task-root `.qa-artifacts/20261206-arc-outline-build/proof.json` binds all seven output hashes, independently matched with zero mismatches and the candidate WASM. Its preserved `base` field labels main ancestor6e; adjacent `proof-provenance.json` binds the original proof hash and explicitly identifies the actual feature branch base as PR136527e75b. Neither UI artifacts nor candidate were rebuilt for this metadata clarification.
- `typescript-final.log`: `tsc --noEmit` exit0. `git diff --check` passed. No broad Rust/application suite was run.

Safe final Node command from this worktree (in-memory cases only):

```sh
GEULGYEOL_ARC_OUTLINE_ENGINE="$PWD/../.qa-artifacts/arc-outline-type/pkg-candidate" GEULGYEOL_SHAPE_SHADOW_ENGINE="$PWD/../.qa-artifacts/arc-outline-type/pkg-candidate" node --test desktop/tests/arc-outline-type.test.cjs desktop/tests/arc-outline-type-render.test.cjs rhwp-studio/tests/arc-outline-type.test.mjs desktop/tests/shape-shadow-transparency.test.cjs desktop/tests/shape-shadow-transparency-render.test.cjs rhwp-studio/tests/shape-shadow-transparency.test.mjs
```

Native: `python3 ../.qa-artifacts/arc-outline-type/run-cargo.py run --offline --locked --manifest-path engine/Cargo.toml --example arc_outline_type_check`. TypeScript: `./rhwp-studio/node_modules/.bin/tsc --noEmit -p rhwp-studio/tsconfig.json`.

## Test-loader integration follow-up

The five-feature integration revealed a strict source-test loader import-map mismatch, not an established product defect: the combined model/dialog also import `./picture-glow-model.ts`. Only the new Arc dialog test now loads that actual helper when its source file exists and binds its real exports in both import maps. When absent, the previous import map remains unchanged. No stub, assertion weakening or skip change is introduced; the inherited shadow test's optional-helper fix remains owned by PR136's follow-up.

`node-loader-followup.tap` records the safe19 passing again with failure0/skipped0 against the unchanged candidate. `loader-present-proof.json` separately loads existing real glow helper/model/dialog source in memory through the revised strict loader and checks its actual glow patch output. `loader-body-proof.json` binds the approved pre-change file hash and confirms Bridge, complete fixture and all three test bodies/assertions/skip are byte-identical. No engine/product source was edited or rebuilt; all879 candidate engine-source hashes and the original SDK hash remain unchanged. This is focused loader-composition evidence, not a claim that the entire five-feature integration suite passed.

## Identity and review

`build-output-proof.json` binds the exact stacked base, build/bindgen commands and879 engine-file hashes, with pre/post equality and all changed production engine files included. Current source matches the candidate. WASM SHA256 `6efd0f6e2e555e4391f37b23c5659f831691658a294235d2392998e4439bee58`; generated JS `ee523c96927902827137658cebdcf2120c7cde842da69beb72d9b2bc9046d13f`. Preserved original `plain-paste/pkg/rhwp_bg.wasm` stays `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`.

Owned cloned offline cache/target and a separate candidate package were used; originals were not written. `final-manifest.json` binds source/tests/docs and evidence; `stage-files.txt` lists intended commit files. Worktree `pkg` and ignored `node_modules` are read-only dependency symlinks, not commit content. Production source is frozen. Independent final review approved the bounded scope and independently reran the safe19 cases:19 passed, failure0, skipped0; source/evidence/candidate/SDK hashes matched. Parent coordinates commit/push/PR. No deployment authorization is implied.
