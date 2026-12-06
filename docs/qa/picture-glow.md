# Picture glow authoring

This main-based change completes the practical Neon tab controls for one selected,
embedded, floating, unrotated picture in the ordinary document body: no effect,
solid RGB color, integer transparency 0–100%, and radius 0.5–30pt (integer HWPUNIT).
It connects the property dialog, validated engine API, document model, SVG output,
CanvasKit replay, and the standard HWP/HWPX picture-effect records. Reflection,
soft-edge authoring, transformed/inline/nested/header/note authoring, and multiple
selection remain outside this change. Old engines without `pictureGlowSupported`
leave these controls disabled.

The initial PR131 implementation rejected rotation/inline transitions to prevent
silent effect loss. The [retained-transform follow-up](picture-glow-transforms.md)
preserves recognized glow through ordinary root-body rotation and inline changes,
while keeping transformed/inline glow authoring disabled.
Unknown/concurrent effects and unsupported wire values are read-only. Original
HWP effect bytes are retained when not safely rewritable. Loaded HWPX effects
retain their original subtree on unchanged save; necessary inherited namespace
bindings are materialized on the effects opening tag. Explicit supported glow
editing replaces that subtree with the standard canonical solid-glow elements.
This does **not** promise cross-format preservation/rendering of arbitrary
unsupported shadow/reflection/soft-edge/color-effect data. Such broader baseline
format limitations have not been changed or declared complete.

## Wire evidence

- [Official Hancom HWP5 revision1.3](https://cdn.hancom.com/link/docs/한글문서파일형식_5.0_revision1.3.pdf),
  tables108/110/113/116: float transparency, float radius, effect color type,
  RGB `0x00rrggbb`, and color-effect count. Effects RGB differs from ordinary
  HWP COLORREF. Independent hwplib readers/writers confirm glow bit1 and the
 20-byte glow-only payload:
  [ForPictureEffect](https://github.com/neolord0/hwplib/blob/main/src/main/java/kr/dogfoot/hwplib/reader/bodytext/paragraph/control/gso/part/ForPictureEffect.java).
- [Official pinned OWPML glow implementation](https://github.com/hancom-io/hwpx-owpml-model/blob/ae666fcc77d21baa515d35e9e032e8f469bee04e/OWPML/Class/Para/glow.cpp)
  writes `hp:glow alpha/radius` and `effectsColor`/RGB children.
- [Independent pinned PictureGlow definition](https://github.com/airmang/python-hwpx/blob/af74bf94d00edcdd27a342bd79c38db526abae35/src/hwpx/oxml/shape_position.py)
  explicitly defines alpha as **transparency** (0 opaque,1 invisible) and radius
  in HWPUNIT. UI percent/100 is wire alpha; renderer opacity is1-alpha;100HU=1pt.
  Renderer blur sigma is radius-in-pixels/3, with a three-sigma filter region.

## Focused verification

All fixtures are generated in memory. No GUI, installed application replacement,
external document, network dependency installation, broad Rust suite, or deployment
is part of this evidence.

- `cargo run --offline --locked --manifest-path engine/Cargo.toml --example picture_glow_check`
  uses a separate target/cache and the existing compiler. It checks actual SVG,
  exact SVG and descriptor/body preservation after HWP and HWPX reopen,
  snapshot undo/redo/removal, literal RGB output bytes plus an independently
  hand-encoded input, actual image paint JSON, guarded rotation/inline changes,
  unrelated transparency/quoted description preservation, unsupported HWPX
  concurrent/unknown effects and namespace-alias output validity.
- `node --test desktop/tests/picture-glow.test.cjs desktop/tests/picture-glow-render.test.cjs desktop/tests/color-ref.test.cjs`
  checks value conversions, validation, old-engine/context guards, true no-op,
  unchanged caption attributes/HU precision, and production `drawImageOp` →
  `drawImageRect` on the real CanvasKit software renderer. Pixel evidence checks
  the colored halo outside the original image and exact removal restoration.
- With `GEULGYEOL_PICTURE_GLOW_ENGINE` explicitly set to the new candidate,
  `node --test rhwp-studio/tests/picture-glow.test.mjs` runs4 cases without skips:
  production dialog capture/build/apply, real SnapshotCommand/CommandHistory,
  caption present/absent, two-format exact SVG reopen, undo/redo/no-op/removal,
  stale/context guards and rejected or incorrect-readback rollback. DOM controls
  and scheduling are adapters; these are not physical GUI claims. Without that
  environment variable these candidate-only cases are explicitly skipped.
- Existing22 caption-format tests run against the same candidate; the7 color
  tests also cover the updated data-URL QA loader dependency. TypeScript is checked.

Detailed source/candidate hashes, preserved SDK hash, commands and logs are in
`.qa-artifacts/picture-glow/`. The first candidate predates the inherited-namespace
and root-attribute preservation fix. Candidate v2 also predates the
namespace-identity and decoded-JSON-key guards. Final evidence must identify candidate v3
explicitly; source review is not binary validation. Native cases include canonical aliases,
ancestor-bound vendor glow and empty effects, and escaped glow JSON keys. This is one bounded feature,
not a claim that every picture effect or every editor function is complete.

Final candidate: `pkg-candidate-v3/rhwp_bg.wasm`, SHA256
`520be5e19ea7c6331f91f1d53126f738b3a4144b0fad17a328dc9c3243db92ab`.
`aggregate.json`, `build-output-proof-v3.json`, `wasm-normal-proof.json`, and
`ui-build-proof-v3.json` bind the current source and executable evidence.
Final checks:17 focused JS/CanvasKit/color cases,22 existing caption-format cases,
4 production dialog/history WASM cases with zero skips, focused native contract,
TypeScript, and production Vite build. Independent review also reproduced and
verified the escaped-key and inherited-vendor regressions against this candidate.
Original SDK SHA256 remains
`918c9c7dc584e4bdf28a8afa42fce062a077d944744d58bb4c37de74d559f697`.
