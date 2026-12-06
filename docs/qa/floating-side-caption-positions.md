# Floating picture caption positions

The six left/right position menus support one unrotated, floating picture selected
in the normal editable document body. Each command sets direction and vertical
alignment in one snapshot, preserves existing caption text, character formatting,
numbering, width, spacing and margin settings, and reselects the picture. Exact
position no-ops retain pending redo and selection. Creating a caption uses the
existing 30mm width and 3mm gap defaults and normal picture automatic numbering.

The current engine reports `captionSidePositionSupported` in picture properties.
An existing caption qualifies only when it has paragraphs, a width from 1 through
`i32::MAX` HWPUNIT, Picture AutoNumber controls only, and no fields, orphan field
ends or range tags. Unsupported caption content remains unchanged when a side
command is requested. Top, bottom and removal can recover known side positions.
The engine flag does not replace the live selection, rotation, form, inline,
multi-selection or nested-container guards.

Body side captions receive a temporary render projection at their caption width,
including when saved lines came from a wider top/bottom position. This keeps
mixed-style wrapping and vertical alignment consistent through HWP and HWPX
reopening while preserving stored caption data. Only the normal body picture
layout caller opts into this side projection. Existing top/bottom projection
behavior is retained for the other callers.

## Focused verification

Use a candidate SDK built from the current engine source. Older preserved SDKs
omit the derived support flag and intentionally keep the six side menus disabled.
No existing packaged SDK needs to be modified for these checks.

```sh
cargo test --offline --locked --manifest-path engine/Cargo.toml -p rhwp --lib side_caption_
GEULGYEOL_CAPTION_WASM_PKG=/path/to/current-source-candidate node --test rhwp-studio/tests/picture-caption-position.test.mjs rhwp-studio/tests/picture-caption-format.test.mjs
node scripts/check-caption-history.mjs /path/to/current-source-candidate /path/to/existing-caption-fixtures /path/to/new-check-output
```

The position tests exercise the real registry, dispatcher, property bridge,
snapshot/history and engine. Six positions are checked both with a new caption
and an existing mixed-style Korean/emoji caption. Assertions cover caption-band
alignment, exact reopened geometry and content in both formats, body/image/sibling
preservation, repeated undo/redo, no-ops, failure rollback and rejected contexts.
The native tests cover stale/missing line projection, width and complex-content
boundaries, immutable stored data, and the projection's context/rotation boundary.
Cursor painting, DOM controls and repaint scheduling remain adapters.

Additional v2 SDK probes covered empty and number-only captions made by the
normal deletion API after 25pt formatting: six alignment cases retained exact
visible SVG and geometry through twelve HWP/HWPX reopens. Two accepted HWPX
fixtures with a stale 9000-HWPUNIT saved line height also retained exact SVG and
geometry through both formats. On reopening, empty raw text may become a blank
through existing canonicalization; these checks establish visible geometry,
not equality of every raw IR string. A separate fresh Vite UI build passed with
the same v2 candidate engine.

## Remaining caption work

Inline side positioning and side-caption text editing remain unsupported. The
existing text-edit guard is unchanged. Rotated, cell, header/footer, note and
complex captions have no newly enabled side-position command. This change does
not complete all caption functionality, and no GUI or physical IME verification
is claimed.
