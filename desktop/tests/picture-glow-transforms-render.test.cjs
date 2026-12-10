const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {stripTypeScriptTypes} = require('node:module');
const root = path.resolve(__dirname, '../..');
const pkg = process.env.GEULGYEOL_PICTURE_GLOW_ENGINE;

test('actual engine root-body transforms retain glow in production CanvasKit image replay', {
  skip: !pkg ? 'Set GEULGYEOL_PICTURE_GLOW_ENGINE to the source-built candidate' : false,
}, async () => {
  const M = await import(pathToFileURL(fs.realpathSync(path.join(pkg, 'rhwp.js'))));
  M.initSync({module: fs.readFileSync(path.join(pkg, 'rhwp_bg.wasm'))});
  const entry = require.resolve('canvaskit-wasm', {paths: [path.join(root, 'rhwp-studio')]});
  const CK = await require(entry)({locateFile: file => path.join(path.dirname(entry), file)});
  const source = fs.readFileSync(path.join(root, 'rhwp-studio/src/view/canvaskit-renderer.ts'), 'utf8');
  const method = name => {
    const a = source.indexOf(`  private ${name}(`), b = source.indexOf('\n  }\n', a);
    assert(a >= 0 && b > a, name); return source.slice(a, b + 4);
  };
  const replay = fs.readFileSync(path.join(root, 'rhwp-studio/src/view/canvaskit/image-replay.ts'), 'utf8')
    .replace(/^import .*;$/gm, '').replace(/export /g, '');
  const code = stripTypeScriptTypes(replay + '\nclass Probe {' + [
    'renderImage', 'drawImageOp', 'drawImageRect', 'boundsAreDrawable', 'withImageTransform', 'recordImageCoverageGaps',
  ].map(method).join('\n') + '}', {mode: 'transform'}) + '\nreturn Probe;';
  const Probe = new Function(code)();
  const probe = Object.create(Probe.prototype);
  probe.canvasKit = CK; probe.unsupportedOps = new Set();
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=', 'base64'));
  function imageOp(d) {
    const images = [];
    function visit(value) {
      if (!value || typeof value !== 'object') return;
      if (value.type === 'image') images.push(value);
      Object.values(value).forEach(visit);
    }
    visit(JSON.parse(d.getPageLayerTree(0))); assert.equal(images.length, 1); return images[0];
  }
  const fixture = M.HwpDocument.createEmpty(); let bytes;
  try {
    fixture.createBlankDocument(); fixture.insertText(0, 0, 0, 'before after');
    const ref = JSON.parse(fixture.insertPicture(0, 0, 7, '[]', png, 7200, 3600, 1, 1, 'png', 'retained glow'));
    fixture.setPictureProperties(0, ref.paraIdx, ref.controlIdx, JSON.stringify({glow: {color: '#123456', transparency: 20, radius: 600}}));
    bytes = fixture.exportHwpx();
    for (const patch of [{rotationAngle: 45}, {rotationAngle: 90}, {treatAsChar: true}, {rotationAngle: 90, treatAsChar: true}]) {
      const doc = new M.HwpDocument(bytes);
      try {
        doc.setPictureProperties(0, ref.paraIdx, ref.controlIdx, JSON.stringify(patch));
        const op = imageOp(doc);
        assert.equal(op.glow?.color, '#123456', 'actual engine paint must carry retained glow');
        assert.equal(op.transform.rotation, patch.rotationAngle ?? 0);
        const image = CK.MakeImageFromEncoded(Buffer.from(op.base64, 'base64'));
        assert(image, 'decode the actual engine image');
        const surface = CK.MakeSurface(1000, 1000); assert(surface);
        const canvas = surface.getCanvas(); probe.imageForOp = () => image;
        const draw = actual => {
          canvas.clear(CK.TRANSPARENT); probe.renderImage(canvas, actual); surface.flush();
          const shot = surface.makeImageSnapshot();
          try { return shot.readPixels(0, 0, {width: 1000, height: 1000,
            colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB}); }
          finally { shot.delete(); }
        };
        try {
          const plain = {...op}; delete plain.glow;
          const baseline = draw(plain), halo = draw(op);
          let outsideHaloPixels = 0;
          for (let i = 0; i < halo.length; i += 4) {
            if (baseline[i + 3] === 0 && halo[i + 3] > 0 && halo[i + 2] > halo[i]) outsideHaloPixels++;
          }
          assert(outsideHaloPixels > 50, 'colored halo survives outside the transformed image');
          assert.deepEqual(draw(plain), baseline, 'removing metadata restores exact transformed pixels');
          assert.deepEqual([...probe.unsupportedOps], []);
        } finally { image.delete(); surface.delete(); }
      } finally { doc.free(); }
    }
  } finally { fixture.free(); }
});
