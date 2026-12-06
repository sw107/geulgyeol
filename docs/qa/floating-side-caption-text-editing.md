# Floating side-caption text editing

This change is stacked on PR126 at `88c72171c6b04e23fce36b856aa200d871d23933`
(branch `feat/floating-picture-side-captions`). It extends text editing for an
existing simple Left/Right caption on one ordinary root-body floating, unrotated
picture. It reuses the caption editor, composition, formatting, invalidation and
snapshot/history paths. The six position menu commands remain PR126's work.

The supported caption has a positive signed-HWPUNIT width, known text/control
mapping, no fields/ranges/orphan ends/other controls, and at most one Picture
AutoNumber owned by its first paragraph. Text-only subsequent paragraphs are
editable. Later or additional owned numbers remain read-only: deletion across
paragraphs needs a different ownership contract. Inline, nested, rotated,
header/footer, note and composite caption editing are outside this step.

The engine edit-info reply includes `sideTextEditingSupported` for the supported
side case. Frontend entry and mutation require the live capability. Old SDKs
reject Left/Right edit-info and cannot authorize the new path. Number/label
prefixes remain protected by the existing `editFrom` metadata.

Three geometry contracts required implementation alongside API admission:

- Picture-caption text mutation uses the side caption width, preserving the
  image width and caption attributes.
- HWPX does not store synthetic caption rows. The line-navigation query reuses
  PR126's render projection for the supported side caption, so reopened caret,
  hit and navigation agree instead of returning one stale line. Home/End visual
  row queries and vertical movement reuse that same read-only projection after
  reopening; side-caption paragraph transitions retain their flat text-editor
  identity. Generic cells and the existing soft-wrap end affinity are preserved.
- Legacy number display inserts digits into a composed run's logical text.
  For the supported root-side path only, owned number display uses one logical
  slot and derived `display_text`. Prefix/suffix/number glyphs and run styles
  remain visible while subsequent Unicode offsets keep their original meaning.
  The derived marker never enters stored IR or either file format. Existing
  Top/Bottom/table/header/rotated paths keep the prior renderer.

Supported pointer hits return a flat caption position with `isTextBox` and no
`cellPath`; the caption editor retains its guard rejecting table/nested paths.
These runs use their own text bounds because they sit outside the picture's
shape rectangle. Their hit span includes actual fractional caret endpoints plus
0.1px for the existing public rectangle precision; unrelated hit bounds are
unchanged. This does not relax shape-textbox or generic table hit guards.

The diagnostic page-text-layout reply keeps side-number visible text and actual
measured display `charX`, with additive `logicalText`, `logicalCharCount` and
`logicalCharX` describing the one owned slot. `charStart` stays logical. Other
text, PUA, field and PDF extraction semantics are not changed.

Focused verification is recorded in `.qa-artifacts/side-caption-editing/`.
The baseline PR126 candidate passed all109 position/format cases. New native
contracts were observed failing for API rejection, wrong mutation width, stale
navigation and pointer routing before implementation. Ownership rejection was
also tested before adding its narrow boundary. Finite display checks cover a
number with decorations and assigned value123, emoji, the existing F861→D7C6
PUA display mapping, mixed style IDs and actual SVG glyph output.

Final source-built candidate `pkg-candidate-v3` has WASM SHA256
`975975cb7fd56ba381c01fb55a298c6b851062fea85e55e39b34149705c59a86`.
Focused native tests passed9/9; candidate editor tests passed13/13 and existing
position/format tests passed109/109, both with zero skips. The real production
Cursor Home/End/Up/Down and split-paragraph movement pass after both HWP and
HWPX reopening. An independent Home reproduction confirms the
reopened HWPX row now matches the painted row. Existing history checks passed
19 operations,76 saves and91 Undo/Redo pairs, including16 refusals/no-ops.
TypeScript and whitespace checks passed. Root also built the production UI with
this v3 candidate:263 modules and7 outputs, using fresh output with
`write:false`; proof is
`.qa-artifacts/20261206-side-caption-editing-build/proof.json`. The normal synthetic document proof
preserves body/image/attributes/prefix styles, exact Undo/Redo SVG and exact SVG
after both-format reopening. Build proof verifies966 Rust/Cargo inputs and the
embedded blank document resource unchanged through compilation; preserved SDKs
are unchanged. Earlier v1/v2 candidates and failing evidence remain separate.
Exact commands, manifests and results are in the artifact `RESULT.md` and
`aggregate.json`. DOM/cursor painting
and scheduling adapters do not establish physical GUI or IME behavior. There is
no GUI retry, installation, deployment, old native/atomic-field recovery work or
claim that all editor functions are complete.
