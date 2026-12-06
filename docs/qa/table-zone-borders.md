# Retained asOne zone perimeter: partial rendering completion

Based on PR132 `e4083d02494168681791794352087a762b71fb57`, branch `feat/table-zone-borders`. This adds missing four-side paint for a conflict-free subset of existing `TableZone` data. It does not complete general “하나의 셀처럼 적용” editing, change the immediate-preview guard, or establish precedence between zone, cell and table borders.

The existing setter/getter, four-edge storage and inverse command already worked. The normal table layout painted zone backgrounds and diagonals, then collected only cell-owned edges. With all cell BFIDs zero, a zone could change in the query, save and history while its perimeter never appeared. Both a native render-tree test and the preserved PR132 WASM failed with four expected outer strokes and zero actual strokes before this change.

[Hancom’s help](https://help.hancom.com/hoffice120/ko-KR/Hwp/table/cellborder/cellborder%28many%29.htm) describes a regular contiguous selection treated as one cell for borders/background/diagonal. It does not settle conflicting owners or overlapping-zone precedence. The query’s last-zone whole-brush lookup is therefore not used as an edge priority rule.

## Supported retained input

An ordinary root-body table must fit wholly in its body column vertically, use aligned row/column geometry and zero cell spacing, and contain exactly one valid rectangular zone. Every table cell must have own BFID0; the table brush must have no visible four-side edges (BFID0 is also accepted). Grid occupancy must be complete and nonoverlapping. A merged cell must lie wholly inside or outside the zone.

Only the zone perimeter enters the existing edge grid/painter. Existing width, dash/style, COLORREF conversion and Body-top clipping remain authoritative. `None` produces no stroke; no per-cell boxes or internal strokes are added. Rendering does not mutate source geometry, cell ownership, text or formatting. The background/image and diagonal code paths are unchanged; actual baseline paint equality is verified for retained solid/pattern fill, diagonal and text. Image-fill pixel fidelity was not separately exercised.

Cell-owned brushes (including explicit `None`), a visible outer frame, multiple/overlapping zones, a merge crossing the zone boundary, holes/overlap/invalid spans or references, misaligned/independent geometry, spacing, nested/header/footer and split/page-fragment paths keep their previous behavior. These remain incomplete. In particular, the earlier immediate-preview reproduction retains a visible table BFID3 and is outside this conservative subset. This renderer-only branch does not include or enable the separate immediate-preview worktree’s guarded asOne option.

## Focused verification

- Native: **4 passed**, with four literal RGB colors/widths, one merged span, retained `None`, exact source-model equality, existing 0.55px Body-top inset, 22 admission negatives and an actual multipage negative.
- Actual source-built WASM: **5 passed, 0 failed, 0 skipped**. Tests cover SVG and paint endpoints/widths/colors, no internal duplicate stroke, baseline non-edge paint equality, merged/None behavior, production `SetCellBorderFillCommand` + `CommandHistory` + bridge Undo/Redo, exact original HWP bytes after Undo, and public HWP/HWPX export/reopen with exact perimeter paint geometry/style/bounds.
- Eight runtime negatives compare complete SVG bytes and exact flattened paint values against the preserved PR132 candidate: own `None`, own visible border, visible table frame, separate zones, overlapping zones, crossing merge, cell spacing and actual multipage fragments.
- Installed software CanvasKit executes the production `renderLine` path on actual candidate paint: 0.4px antialiased stroke, RGB channel order, four sides/corner ink, absent interior, `None` removal and exact restored pixels.
- `git diff --check` passed. Product UI, types, APIs and wire code are unchanged, so a separate standalone UI bundle or TypeScript rebuild was unnecessary; candidate-bound runtime/CPU proof verifies this renderer-only change. No GUI, deployment, external Hancom rendering or broad Rust suite was run.

From this checkout, with the preserved artifacts present:

```sh
GEULGYEOL_TABLE_ZONE_ENGINE="$PWD/../.qa-artifacts/table-zone-borders/pkg-candidate" \
GEULGYEOL_TABLE_ZONE_BASE_ENGINE="$PWD/../.qa-artifacts/cell-gradient-background/pkg-final" \
node --test desktop/tests/table-zone-borders.test.cjs

python3 ../.qa-artifacts/table-zone-borders/run-cargo.py test --offline --locked \
  --manifest-path engine/Cargo.toml -p rhwp --lib table_zone_border_ -- --nocapture
```

All five Node tests operate in memory and contain no filesystem cleanup. Native execution is limited to the four named tests; held recovery and unrelated suites remain excluded.

## Candidate provenance

The offline candidate uses an owned cache clone and separate target/output directories. All **1,276 engine files** matched before/after the build. Candidate WASM SHA256 is `2f7b871c403f21a1c05099a8844c739cc9d98c6384bb7adf0bc5f7e78dff822c`.

The original SDK WASM remains `918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`; the preserved PR132 comparison WASM remains `adbcd6c840bb6aeeaf2b7dc6fa5072318ac886d2c58abdb9afbb1bd2733793e8`. Neither was modified. No installs, file deletions, existing table-worktree edits, PR96 work or deployment occurred.

Evidence is under `.qa-artifacts/table-zone-borders/`: `SCOPE.md`, `selection.json`, `native-red.log`, `wasm-baseline-red.tap`, `native-four.log`, `runtime-final.tap`, `build-output-proof.json`, and `final-manifest.json`. Intermediate compiler/test setup diagnostics and the initial endpoint assertion (which exposed the existing top-clip inset) are retained separately. Independent review status is recorded in the final manifest/publication receipt; passing this subset does not imply all editor features are complete.
