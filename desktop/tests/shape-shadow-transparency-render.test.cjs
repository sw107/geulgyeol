const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');const {pathToFileURL}=require('node:url');
const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..'),pkg=process.env.GEULGYEOL_SHAPE_SHADOW_ENGINE;
const candidateOnly={skip:!pkg?'Set GEULGYEOL_SHAPE_SHADOW_ENGINE to source-built candidate':false};

for(const fillType of ['solid','none'])test(`source-built paint JSON drives production CPU CanvasKit shadow opacity (${fillType})`,candidateOnly,async()=>{
 const M=await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js')));M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
 const entry=require.resolve('canvaskit-wasm',{paths:[root+'/rhwp-studio']});
 const CK=await require(entry)({locateFile:file=>path.join(path.dirname(entry),file)});
 const source=fs.readFileSync(root+'/rhwp-studio/src/view/canvaskit-renderer.ts','utf8');
 const method=name=>{const a=source.indexOf('  private '+name+'('),b=source.indexOf('\n  }\n',a);assert(a>=0&&b>a,name);return source.slice(a,b+4);};
 const parse=source.slice(source.indexOf('function parseCssColor('),source.indexOf('\nfunction clampUnit('));
 const Probe=new Function(stripTypeScriptTypes(parse+'\nclass Probe {'+['renderRectangle','drawStyledShape','resolvedShadow','makeShapeGradientShader','drawStrokeWithDash','makeFillPaint','makeStrokePaint','rect','color'].map(method).join('\n')+'}',{mode:'transform'})+'\nreturn Probe;')();
 const p=Object.create(Probe.prototype);p.canvasKit=CK;p.unsupportedOps=new Set();p.currentReplayFeatureCounts={dashedStrokes:0};
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'body retained');
 const r=JSON.parse(d.createShapeControl(JSON.stringify({sectionIdx:0,paraIdx:0,charOffset:3,width:7200,height:3600,horzOffset:16000,vertOffset:18000,treatAsChar:false,textWrap:'InFrontOfText',shapeType:'rectangle'})));
 d.setShapeProperties(0,0,r.controlIdx,JSON.stringify({fillType,shadowType:1,shadowColor:5649426,shadowOffsetX:87,shadowOffsetY:-631}));
 assert.equal(JSON.parse(d.getShapeProperties(0,0,r.controlIdx)).shadowTransparencySupported,true);
 const find=node=>{if(!node||typeof node!=='object')return; if(node.type==='rectangle'&&node.style?.shadow)return node;for(const x of Object.values(node)){if(typeof x==='object'){const r=find(x);if(r)return r;}}};
 const surface=CK.MakeSurface(160,100);assert(surface);const canvas=surface.getCanvas();
 const draw=alpha=>{
  d.setShapeProperties(0,0,r.controlIdx,JSON.stringify({shadowAlpha:alpha}));const op=find(JSON.parse(d.getPageLayerTree(0)));assert(op);assert.equal(op.style.shadow.alpha,alpha);assert.equal(op.style.shadow.offsetX,1.160);assert.equal(op.style.shadow.offsetY,-8.413);
  assert.match(d.renderPageSvg(0),/fill="#123456"/);
  canvas.clear(CK.TRANSPARENT);canvas.save();canvas.translate(20-op.bbox.x,20-op.bbox.y);p.renderRectangle(canvas,op);canvas.restore();surface.flush();
  const shot=surface.makeImageSnapshot();try{return {op,pixels:shot.readPixels(0,0,{width:160,height:100,colorType:CK.ColorType.RGBA_8888,alphaType:CK.AlphaType.Unpremul,colorSpace:CK.ColorSpace.SRGB})};}finally{shot.delete();}
 };
 try{
  const opaque=draw(0),half=draw(128),clear=draw(255);assert.deepEqual(p.unsupportedOps,new Set());
  assert.deepEqual({...half.op.style.shadow,alpha:0},opaque.op.style.shadow);assert.deepEqual(half.op.bbox,opaque.op.bbox);
  const i=(14*160+60)*4;assert.equal(opaque.pixels[i+3],255,'shadow-only region is opaque at byte0');assert.equal(half.pixels[i+3],127,'byte128 makes the same region half transparent');assert.equal(clear.pixels[i+3],0,'byte255 removes the shadow');assert(half.pixels[i+2]>half.pixels[i],'requested shadow color survives');
  const body=(65*160+60)*4;assert.deepEqual(half.pixels.slice(body,body+4),opaque.pixels.slice(body,body+4));assert.deepEqual(clear.pixels.slice(body,body+4),opaque.pixels.slice(body,body+4),'shadow alpha leaves original fill pixels unchanged');
  assert.deepEqual(draw(0).pixels,opaque.pixels,'restoring exact alpha restores exact software pixels');
 }finally{surface.delete();d.free();}
});
