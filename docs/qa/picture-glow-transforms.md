# Retained picture glow through ordinary transforms

Stacked on PR131 (`cf2bd4d493e942fc2f8a1efb571d0c24d1f24731`). Existing recognized
solid glow now survives rotation and floating/inline changes of an embedded root
picture in the ordinary body. The image and halo use the existing SVG/CanvasKit
image transform. This change reuses PR131's effect model, wire encoding and blur
mapping; it does not introduce a second effect format or authoring implementation.

Rendering eligibility is separate from authoring. `pictureGlowSupported` remains
false for rotated or inline pictures, explicit glow edits there still fail before
mutation, and returning to floating/unrotated restores the existing authoring
controls. Unknown/concurrent effects and unsupported wire values stay read-only;
the raw HWP bytes and retained HWPX namespace/XML contract remain unchanged.
Cells, headers/footers, master pages, captions containing pictures and notes are
outside this retained-rendering extension. Their full/nested image constructors
are unchanged; the ordinary inline projection excludes nested and sentinel contexts.

## Focused evidence

Fixtures are synthetic and generated in memory. No GUI, original SDK replacement,
dependency installation, deployment, or broad Rust regression is part of this proof.

- `cargo run --offline --locked --manifest-path engine/Cargo.toml --example picture_glow_transforms_check`
  covers four cases: rotation45, rotation90, inline0 and combined inline90. It
  compares actual image paint geometry against identical no-glow transitions,
  verifies exact retained values, unchanged body text, one emitted image, actual
  SVG filter, direct HWP/HWPX exact SVG reopen, native snapshot undo/redo and
  unchanged authoring limits. Reopens exercise imported recognized transformed
  effects as well as the original property transitions. A further imported-HWPX
  rotation45 case uses the same HWP adapter as public WASM export and reopens with
  exact SVG, retained glow and no external image path.
- The existing `picture_glow_check` example retains the original wire, unknown
  effect, namespace, snapshot and two-format checks; its old transform-rejection
  assertions now require retained rendering with authoring still disabled.
- `GEULGYEOL_PICTURE_GLOW_ENGINE=<source-candidate> node --test rhwp-studio/tests/picture-glow.test.mjs`
  includes the existing four actual dialog/history cases and a new four-transition
  case using the real SnapshotCommand/CommandHistory and both format reopens.
- With the same candidate, `node --test desktop/tests/picture-glow-transforms-render.test.cjs`
  consumes actual engine paint JSON and replays production `renderImage` →
  `withImageTransform` → `drawImageOp` → `drawImageRect` on the installed CanvasKit
  software renderer. It checks the colored halo outside each transformed image
  and exact baseline pixel restoration when glow metadata is omitted. Only image
  resource lookup is adapted to decode the actual emitted bytes.

Original guard failures were observed by both the native and real-WASM CPU test
before implementation. Commands, red/green logs, source/candidate identifiers and
preserved SDK hash are under `.qa-artifacts/picture-glow-transforms/`.

## Limits

Direct native-document exports to HWP and HWPX are tested separately. An initial
native fixture incorrectly used low-level `export_hwp_native` after loading HWPX.
That function only serializes already-mapped IR; HWPX input intentionally has
`BinData.attr=0` before mapping. Bypassing the adapter wrote a Link record and
produced a control-code external path. The original red evidence is preserved.
The native `export_hwp_with_adapter_snapshot` proof now passes the exact imported
HWPX → retained-glow rotation45 → HWP-reopen path, matching public WASM
`exportHwp` and its verified exact SVG. This was an export precondition mismatch
in the initial probe, not an established native/platform or baseline product bug.
No parser/serializer change is included here.

A separate source-WASM probe covers a real Bottom caption containing text during
45/90-degree rotation and inline transitions. All three retain image geometry,
glow, caption content/properties, and source paragraph/run style references; live
text positions and formatting equal an identical no-glow baseline. HWP reopen
is exact in all three. The final probe records HWPX full-SVG text-position drift
for90-degree and inline captions in both glow and no-glow fixtures. Reopened text
nodes match the no-glow baseline exactly, and image geometry/content remain
intact. The initial full-SVG assertion failure and both variants are preserved in
`caption-present-full-svg-red.log` and the caption probe artifacts. This change
does not repair or hide the existing caption-format roundtrip difference.

There is no Hancom pixel equivalence, physical
GUI verification, transformed glow authoring, or overall feature-completion claim.

Final focused checks: native four-transition contract and existing base glow
contract pass; source-built WASM dialog/history5/5 and CPU replay1/1 (four actual
transitions) pass with zero skips; existing focused JS17/17, TypeScript and diff
checks pass. Candidate WASM SHA256 is
`e2930120a9851e6e6382b1d1d5c2dcdd4184e4ab335792850a39b85fcb7773d4`.
Build-input/output proofs bind880 source files and confirm unchanged source across
the offline build. Original SDK remains
`918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`.
