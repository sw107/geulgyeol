# Shape shadow transparency — bounded candidate

Base `6e061db3bfc5df46e2764b3da345a5465a3b773f`, branch `feat/shape-shadow-transparency`. This implements one ordinary UI option; the product and broader shadow support remain incomplete. No GUI, Hancom application, deployment or PDF validation was performed.

## Supported editing and rendering

One selected root-body floating rectangle, unrotated/unflipped, without textbox, caption, group, shear or nonidentity scale/translation; known translated shadow type1; canonical rectangle vertices; positive supported dimensions; InFrontOfText/BehindText placement; no fill or an explicit unpatterned solid fill. The native getter advertises `shadowTransparencySupported`. The dialog also requires the live editable normal context and exact single root-shape selection. Old SDKs lacking the marker remain disabled. Cell/header/footer/note/form contexts and patterned/gradient/image brushes remain outside this capability.

The new SVG path uses a default-false internal rectangle eligibility flag set only by this root-body layout path. Generic rectangle drawing, pictures and other contexts retain their existing SVG path. Existing CanvasKit shadow rendering is reused without production changes. Alpha is the existing transparency byte: SVG and CanvasKit opacity is `1 - byte/255`. A translated silhouette fill and independent stroke match the existing CanvasKit contract, including shapes with no fill.

Whole-percent UI values map to bytes only after a deliberate displayed-value change. Unchanged displayed percent, exact HU offsets and color high bits survive a shadow-only edit. Eligible complete forms also preserve unchanged displayed border color and fill transparency, avoiding incidental flag stripping or byte quantization. Pattern/gradient controls are intentionally excluded because their existing selectors do not faithfully hydrate every imported brush. Invalid byte/percent requests reject before mutation. Native capability is checked against current and proposed geometry/type. Root shape API full-getter echoes carrying unchanged shadowAlpha remain no-ops for tested noncanonical/rotated rectangles outside capability; equal alpha combined with a genuine description change still applies that change. This does not repair unrelated legacy setter edits outside capability.

## HWPX wire boundary

Main6e wrote type1 `LEFT_TOP` with byte alpha, while its reader scaled values <=1; the retained red probe shows byte1 becoming255. The future type1 writer now emits official enum spelling `PARELLEL_LEFTTOP` with `byte/255`; that canonical alias uses nearest-byte inversion. All256 bytes round-trip exactly. The legacy `LEFT_TOP` reader behavior remains unchanged: raw0→0,0.5→127,1→255,128→128. Canonical inputs0→0,0.5→128,1→255,128→128 are separately asserted. Ambiguous old literal1 is not guessed to mean byte1. Other shadow-kind writers are unchanged. Canonical type1 serialization applies wherever that retained model is saved; authoring and new SVG scope remain the smaller rectangle contract above.

The pinned [official ShadowType header](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/ShadowType.h) and [implementation](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/ShadowType.cpp) establish a FLOAT carrier, default0.0 and direct alpha read/write; the [enum declaration](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/enumdef.h) establishes the type1 spelling. They do not establish normalized alpha endpoints or visual equivalence. The normalized decision is explicitly based on the existing engine reader/model contract. Hancom interoperability remains unverified.

## Focused verification

All evidence is under task-root `.qa-artifacts/shape-shadow-transparency/`.

- `node-final.tap`:18/18, zero skipped. Six apply-model cases, seven existing color-ref cases, three actual source-WASM dialog/history/public-adapter cases, and two real CPU CanvasKit cases.
- Actual dialog capture uses the complete common/transform/margin/caption/line/textbox/corner/fill/shadow controls. A retained fill alpha1, shadow alpha1, flagged border/shadow colors and offsets87/-631 remain exact on no-op and alpha-only edits. Source-built WASM checks HWP/HWPX save/reopen, public HWPX→HWP adapter, exact SVG, Undo/Redo, no-op history, stale capability/context rejection and snapshot rollback on rejected/incorrect readback.
- CPU tests replay actual WASM paint JSON through production `renderRectangle`/`drawStyledShape` and real installed software CanvasKit. Solid/no-fill shadow-only pixels at byte0/128/255 have alpha255/127/0; requested RGB, positions and unaffected body pixels are checked. These are CPU rendering assertions, not screen or PDF pixel certification.
- `native-reviewed-final.log`: focused synthetic example passes boundary bytes0/1/128/255,256 canonical inversions,eight known inputs, exact metadata, atomic malformed/combined requests, hidden vertices and brush read-only preservation, unsupported SVG negative cases, native public adapter, two formats and snapshots. Example changed after WASM build only to add verification assertions; runtime production sources remained identical.
- Root separately built the production UI against this exact candidate:263 modules,seven fresh outputs, Vite `write:false`, no GUI/deployment or SDK modification. Task-root `.qa-artifacts/20261206-shape-shadow-build/proof.json` records output hashes; its bundled engine hash matches the candidate below.
- `typescript-final.log`: `tsc --noEmit` exit0. `git diff --check` passed. No broad Rust/full application suites were run.
- Preserved red evidence: `ui-red-complete-form.tap`, `unopened-fill-red.tap`, `full-border-red.tap`, `native-red.log`, `native-stage1.log`, `hidden-geometry-red-2.log`, `brush-scope-red.log`. Earlier fixture/setup failures are retained separately and are not product-failure claims. `cpu-first.tap` includes a test sampling region that overlapped the no-fill shadow; the corrected unaffected sample is in `cpu-green.tap`/`node-final.tap`.

Safe focused Node command from the worktree (11 new in-memory cases; exclude the historical color-ref suite):

```sh
GEULGYEOL_SHAPE_SHADOW_ENGINE="$PWD/../.qa-artifacts/shape-shadow-transparency/pkg-candidate" node --test desktop/tests/shape-shadow-transparency.test.cjs desktop/tests/shape-shadow-transparency-render.test.cjs rhwp-studio/tests/shape-shadow-transparency.test.mjs
```

Native example: `python3 ../.qa-artifacts/shape-shadow-transparency/run-cargo.py run --offline --locked --manifest-path engine/Cargo.toml --example shape_shadow_transparency_check`. TypeScript: `./rhwp-studio/node_modules/.bin/tsc --noEmit -p rhwp-studio/tsconfig.json`.

## Historical test cleanup disclosure

The historical18-case run included existing `color-ref.test.cjs` test7, whose passing execution created its own unique `os.tmpdir()/geulgyeol-color-loader-*` directory, wrote `model.ts` and `color-ref.ts`, unlinked that newly written helper, then recursively removed only that newly created directory. Four retained TAP records contain this cleanup-containing test passing; this does not establish four distinct executions. At least the historical18-case invocation executed that path. `cleanup-audit.json` lists those log records, exact source lines and bounded targets. The randomized directory suffix was not logged and cannot be reconstructed. The code receives no original document or SDK deletion path; preserved SDK hash remains unchanged. This is source/log evidence rather than a whole-filesystem audit. Further execution of that suite is stopped. The review/recommended command above excludes it and runs11 in-memory tests.

## Source and binary identity

Independent owned offline cache/target and candidate package were used; original SDK/toolchain/cache were not written. `build-output-proof.json` records base, exact build/bindgen commands and SHA256 for879 engine files, with all changed production engine files included and pre/post source equality. Candidate WASM SHA256: `9f8787838da22f9000b82b51cbfab808237ac8c0ce97f05b3c14b7f3d6b0f095`. Candidate JS SHA256: `ee523c96927902827137658cebdcf2120c7cde842da69beb72d9b2bc9046d13f`. Preserved original `plain-paste/pkg/rhwp_bg.wasm` remains `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`. `final-manifest.json` binds changed source/tests/docs and evidence. Candidate packages, caches, targets and the temporary worktree `pkg` symlink are not intended commit content.

Independent reviewer approved the bounded source/runtime/wire scope and executed the new in-memory11 subset:11/11, zero skipped. Parent coordinates commit/push/PR; no deployment authorization is implied.

## 통합 검사 로더 후속 보완

원래 기능 커밋 `527e75b9739e1e895b7fefa391463d48b0e57f1f`의 엔진·제품 동작은 유지한다. 다른 draft의 실제 네온 helper가 통합 속성창 import에 추가될 때 검사 로더도 그 파일의 실제 exports를 두 import map에 바인딩하도록 보완했다. helper가 없는 원래 branch에서는 기존 동작이며 strict 의존성 assertion과 원본 세 검사 본문은 바이트 단위로 같다. 안전한 11개 검사가 다시 통과했고 독립 검토를 받았다. 기존 manifest는 원래 기능 증거로 보존하며 후속 검사 소스·본문 해시는 `test-compat-verification.json`에 별도로 기록했다. 엔진 재빌드·GUI·추가 cleanup 실행은 없다.
