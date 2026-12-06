const {test} = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const {stripTypeScriptTypes} = require('node:module');
const root = path.resolve(__dirname, '../..');
const entry = require.resolve('canvaskit-wasm', {paths: [path.join(root, 'rhwp-studio') ]});
const CanvasKitInit = require(entry);

test('production CanvasKit image draw paints a colored halo outside the image and removal restores the baseline', async () => {
  const CK = await CanvasKitInit({locateFile: file => path.join(path.dirname(entry), file)});
  const source = fs.readFileSync(path.join(root, 'rhwp-studio/src/view/canvaskit-renderer.ts'), 'utf8');
  const method = name => { const a=source.indexOf('  private '+name+'('), b=source.indexOf('\n  }\n',a); assert(a>=0&&b>a);return source.slice(a,b+4); };
  const replay=fs.readFileSync(path.join(root,'rhwp-studio/src/view/canvaskit/image-replay.ts'),'utf8').replace(/^import .*;$/gm,'').replace(/export /g,'');
  const code = stripTypeScriptTypes(replay+'\nclass Probe {' + ['drawImageOp','drawImageRect','boundsAreDrawable'].map(method).join('\n') + '}', {mode:'transform'})+'\nreturn Probe;';
  const Probe=new Function(code)(),p=Object.create(Probe.prototype);p.canvasKit=CK;p.unsupportedOps=new Set();
  const sourceSurface = CK.MakeSurface(32, 32), surface = CK.MakeSurface(96, 96);
  assert(sourceSurface && surface);
  const fill = new CK.Paint(); fill.setColor(CK.Color(255,255,255,1));
  sourceSurface.getCanvas().drawRect(CK.XYWHRect(0,0,32,32), fill); sourceSurface.flush();
  const image = sourceSurface.makeImageSnapshot(), canvas = surface.getCanvas();
  const read = () => {surface.flush();const shot=surface.makeImageSnapshot();try{return shot.readPixels(0,0,{width:96,height:96,colorType:CK.ColorType.RGBA_8888,alphaType:CK.AlphaType.Unpremul,colorSpace:CK.ColorSpace.SRGB});}finally{shot.delete();}};
  const draw = glow => {canvas.clear(CK.TRANSPARENT);p.drawImageOp(canvas,image,{type:'image',bbox:{x:32,y:32,width:32,height:32},opacity:1,fillMode:'fitToSize',glow});return read();};
  try {
    const before=draw(), after=draw({color:'#123456',sigma:4,opacity:0.8}), i=(48*96+28)*4;
    assert.equal(before[i+3],0); assert(after[i+3]>0,'real image filter paints beyond object bounds');
    assert(after[i+2]>after[i],'halo retains the requested blue-dominant color');
    assert.deepEqual(draw(),before,'removing glow returns identical pixels');
  } finally {image.delete();fill.delete();sourceSurface.delete();surface.delete();}
});
