const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..'),pkg=process.env.GEULGYEOL_ARC_OUTLINE_ENGINE;
test('actual Arc paint commands produce distinct open/pie/chord CPU pixels while preserving curved geometry',{
 skip:!pkg?'Set GEULGYEOL_ARC_OUTLINE_ENGINE to source-built candidate':false,
},async()=>{
 const M=await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js')));M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
 const entry=require.resolve('canvaskit-wasm',{paths:[root+'/rhwp-studio']});const CK=await require(entry)({locateFile:f=>path.join(path.dirname(entry),f)});
 const source=fs.readFileSync(root+'/rhwp-studio/src/view/canvaskit-renderer.ts','utf8');
 const method=name=>{const a=source.indexOf('  private '+name+'('),b=source.indexOf('\n  }\n',a);assert(a>=0&&b>a,name);return source.slice(a,b+4);};
 const parse=source.slice(source.indexOf('function parseCssColor('),source.indexOf('\nfunction clampUnit('));
 const Probe=new Function(stripTypeScriptTypes(parse+'\nclass Probe {'+['renderPath','makeLayerPath','applyPathCommand','drawStyledPath','drawStyledShape','resolvedShadow','makeShapeGradientShader','drawStrokeWithDash','makeFillPaint','makeStrokePaint','rect','color'].map(method).join('\n')+'}',{mode:'transform'})+'\nreturn Probe;')();
 const p=Object.create(Probe.prototype);p.canvasKit=CK;p.unsupportedOps=new Set();p.currentReplayFeatureCounts={dashedStrokes:0};
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();const r=JSON.parse(d.createShapeControl(JSON.stringify({sectionIdx:0,paraIdx:0,charOffset:0,width:7200,height:3600,horzOffset:16000,vertOffset:18000,treatAsChar:false,textWrap:'InFrontOfText',shapeType:'arc'})));
 d.setShapeProperties(0,0,r.controlIdx,JSON.stringify({fillType:'none',borderColor:5649426}));
 const find=n=>{if(n?.type==='path'&&n.commands?.some(c=>c.type==='arcTo'))return n;for(const v of Object.values(n??{}))if(v&&typeof v==='object'){const found=find(v);if(found)return found;}};
 const surface=CK.MakeSurface(160,100);assert(surface);const canvas=surface.getCanvas();
 const draw=kind=>{d.setShapeProperties(0,0,r.controlIdx,JSON.stringify({arcType:kind}));const op=find(JSON.parse(d.getPageLayerTree(0)));assert(op);
  canvas.clear(CK.TRANSPARENT);canvas.save();canvas.translate(20-op.bbox.x,20-op.bbox.y);p.renderPath(canvas,op);canvas.restore();surface.flush();
  const shot=surface.makeImageSnapshot();try{return {op,pixels:shot.readPixels(0,0,{width:160,height:100,colorType:CK.ColorType.RGBA_8888,alphaType:CK.AlphaType.Unpremul,colorSpace:CK.ColorSpace.SRGB})};}finally{shot.delete();}};
 try{
  const open=draw(0),pie=draw(1),chord=draw(2);
  assert.deepEqual(open.op.commands.map(c=>c.type),['moveTo','arcTo']);
  assert.deepEqual(pie.op.commands.map(c=>c.type),['moveTo','arcTo','lineTo','closePath']);
  assert.deepEqual(chord.op.commands.map(c=>c.type),['moveTo','arcTo','closePath']);
  for(const changed of [pie,chord]){assert.deepEqual(changed.op.commands.slice(0,2),open.op.commands);assert.deepEqual(changed.op.bbox,open.op.bbox);assert.deepEqual(changed.op.style,open.op.style);}
  const alpha=(pixels,x,y)=>pixels[(y*160+x)*4+3];
  assert.equal(alpha(open.pixels,90,44),0);assert(alpha(pie.pixels,90,44)>0,'Pie paints its center-to-start boundary');assert.equal(alpha(chord.pixels,90,44),0);
  assert.equal(alpha(open.pixels,90,31),0);assert.equal(alpha(pie.pixels,90,31),0);assert(alpha(chord.pixels,90,31)>0,'Chord paints its endpoint-to-start boundary');
  assert(alpha(open.pixels,102,27)>0,'retained curved edge is painted');for(const result of [pie,chord])assert.equal(alpha(result.pixels,102,27),alpha(open.pixels,102,27));
  assert.deepEqual(draw(0).pixels,open.pixels,'reverting closure restores exact CPU pixels');assert.deepEqual(p.unsupportedOps,new Set());
 }finally{surface.delete();d.free();}
});
