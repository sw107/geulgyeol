const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const pkg=process.env.GEULGYEOL_QA_ENGINE_DIR;
async function engine(dir=pkg){assert(dir,'Set GEULGYEOL_QA_ENGINE_DIR to the isolated candidate package');const m=await import(pathToFileURL(path.join(dir,'rhwp.js')));m.initSync({module:fs.readFileSync(path.join(dir,'rhwp_bg.wasm'))});return m;}
function find(n,type,out=[]){if(n.type===type)out.push(n);for(const c of n.children||[])find(c,type,out);return out;}
function state(d,c){const tree=JSON.parse(d.getPageRenderTree(0));return {props:JSON.parse(d.getEquationProperties(0,0,c,-1,-1)),eq:find(tree,'Equation')[0],lines:find(tree,'TextLine'),runs:JSON.parse(d.getPageTextLayout(0)).runs,cursors:[0,1,2,3].map(i=>JSON.parse(d.getCursorRect(0,0,i))),next:JSON.parse(d.getCursorRect(0,1,0)),text:d.getTextFileText(),svg:d.renderPageSvg(0)};}
function fixture(HwpDocument){const d=HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'A B');const {controlIdx:c}=JSON.parse(d.insertEquation(0,0,1,'x',1000,0));d.setEquationProperties(0,0,c,-1,-1,JSON.stringify({width:2000,height:1600,outerMarginLeft:0,outerMarginRight:0,outerMarginTop:0,outerMarginBottom:0}));d.insertText(0,0,3,'Z');d.insertParagraph(0,1);d.insertText(0,1,0,'next');return {d,c};}
const patch={outerMarginLeft:300,outerMarginRight:600,outerMarginTop:900,outerMarginBottom:1200};
const near=(a,b,label)=>assert(Math.abs(a-b)<0.16,`${label}: ${a} != ${b}`);
test('real WASM margin-only edit reserves the full slot and ascent/descent while preserving glyph/body/style and snapshot history',async()=>{
 const {HwpDocument}=await engine();const {d,c}=fixture(HwpDocument);
 try{const before=state(d,c),undo=d.saveSnapshot();assert.equal(before.props.canEditOuterMargins,true);d.setEquationOuterMargins(0,0,c,JSON.stringify(patch));const after=state(d,c),redo=d.saveSnapshot();
  for(const k of ['width','height','script','fontSize','fontName','color','baseline','instanceId','horzOffset','vertOffset'])assert.deepEqual(after.props[k],before.props[k],k);
  assert.equal(after.text,before.text);assert.deepEqual(after.runs.map(r=>[r.text,r.fontFamily,r.fontSize,r.bold,r.italic,r.textColor]),before.runs.map(r=>[r.text,r.fontFamily,r.fontSize,r.bold,r.italic,r.textColor]));
  near(after.eq.bbox.x-before.eq.bbox.x,4,'left glyph inset');near(after.eq.bbox.y-before.eq.bbox.y,12,'glyph ascent');
  assert.equal(after.eq.bbox.w,before.eq.bbox.w);assert.equal(after.eq.bbox.h,before.eq.bbox.h);
  near(after.runs[1].x-before.runs[1].x,12,'suffix full slot advance');near(after.lines[0].bbox.h-before.lines[0].bbox.h,28,'row outer height');
  near(after.cursors[0].x,before.cursors[0].x,'prefix x');near(after.cursors[0].y-before.cursors[0].y,12,'text baseline shift');
  near(after.cursors[1].x,before.cursors[1].x,'before equation slot boundary');near(after.cursors[2].x-before.cursors[2].x,12,'after equation slot boundary');
  near(after.next.y-before.next.y,28,'next paragraph advance');near(after.eq.bbox.y-after.cursors[0].y,before.eq.bbox.y-before.cursors[0].y,'original glyph baseline relative to body');
  d.restoreSnapshot(undo);assert.equal(d.renderPageSvg(0),before.svg);d.restoreSnapshot(redo);assert.equal(d.renderPageSvg(0),after.svg);
  const svg=d.renderPageSvg(0);d.setEquationOuterMargins(0,0,c,JSON.stringify(patch));assert.equal(d.renderPageSvg(0),svg);
  for(const format of ['Hwp','Hwpx']){const report=d['export'+format+'WithReport']();try{assert.equal(JSON.parse(report.contentLoss()).count,0);const reopened=new HwpDocument(report.takeBytes());try{const r=state(reopened,c);assert.equal(r.text,after.text);for(const k of Object.keys(patch))assert.equal(r.props[k],patch[k]);for(const k of ['width','height','script','fontSize','color','baseline'])assert.equal(r.props[k],after.props[k],`${format} ${k}`);near(r.eq.bbox.x,after.eq.bbox.x,format+' glyph x');near(r.eq.bbox.y,after.eq.bbox.y,format+' glyph y');near(r.next.y,after.next.y,format+' next paragraph');}finally{reopened.free();}}finally{report.free();}}
 }finally{d.free();}
});
test('real WASM rejects invalid patches atomically and new method/capability mismatch remains safely detectable',async()=>{
 const {HwpDocument}=await engine();const {d,c}=fixture(HwpDocument);try{
 const before=state(d,c);for(const value of [null,[],{}, {outerMarginLeft:null},{outerMarginLeft:true},{outerMarginLeft:'2'},{outerMarginLeft:-1},{outerMarginLeft:32768},{outerMarginLeft:2.5},{width:3}]){assert.throws(()=>d.setEquationOuterMargins(0,0,c,JSON.stringify(value)));assert.equal(d.renderPageSvg(0),before.svg);assert.deepEqual(JSON.parse(d.getEquationProperties(0,0,c,-1,-1)),before.props);}
 const method=d.setEquationOuterMargins;d.setEquationOuterMargins=undefined;assert.equal(JSON.parse(d.getEquationProperties(0,0,c,-1,-1)).canEditOuterMargins,true);assert.equal(typeof d.setEquationOuterMargins,'undefined');d.setEquationOuterMargins=method;
 }finally{d.free();}
});
test('terminal inline equation margins shift the baseline by top and preserve the following body paragraph advance',async()=>{
 const {HwpDocument}=await engine();const d=HwpDocument.createEmpty();try{d.createBlankDocument();d.insertText(0,0,0,'A');const {controlIdx:c}=JSON.parse(d.insertEquation(0,0,1,'x',1000,0));d.setEquationProperties(0,0,c,-1,-1,JSON.stringify({width:2000,height:1600,outerMarginLeft:0,outerMarginRight:0,outerMarginTop:0,outerMarginBottom:0}));d.insertText(0,0,0,'B');d.insertParagraph(0,1);d.insertText(0,1,0,'next');const get=()=>({eq:find(JSON.parse(d.getPageRenderTree(0)),'Equation')[0].bbox,cursor:JSON.parse(d.getCursorRect(0,0,0)),next:JSON.parse(d.getCursorRect(0,1,0))});const before=get();d.setEquationOuterMargins(0,0,c,JSON.stringify(patch));const after=get();near(after.eq.y-before.eq.y,12,'terminal glyph top');near(after.cursor.y-before.cursor.y,12,'terminal body baseline');near(after.next.y-before.next.y,28,'terminal next paragraph');}finally{d.free();}
});
test('zero-margin legacy SVG/layout/cursors stay exact and old or mismatched SDK cannot author margins',async()=>{
 const oldDir=process.env.GEULGYEOL_QA_OLD_ENGINE_DIR;assert(oldDir,'Set GEULGYEOL_QA_OLD_ENGINE_DIR to the preserved SDK');
 const old=await engine(oldDir),current=await engine();const a=fixture(old.HwpDocument),b=fixture(current.HwpDocument);
 try{
  const before=state(a.d,a.c),after=state(b.d,b.c);assert.equal(after.svg,before.svg);assert.deepEqual(after.runs,before.runs);assert.deepEqual(after.cursors,before.cursors);assert.deepEqual(after.next,before.next);
  assert.equal(before.props.canEditOuterMargins,undefined);assert.equal(after.props.canEditOuterMargins,true);
  const {stripTypeScriptTypes}=require('node:module'),vm=require('node:vm');const source=fs.readFileSync(path.resolve(__dirname,'../../rhwp-studio/src/core/wasm-bridge.ts'),'utf8');
  const methods=source.slice(source.indexOf('  supportsEquationOuterMargins():'),source.indexOf('  getNoteEquationProperties('));
  const Bridge=vm.runInNewContext(stripTypeScriptTypes('class Bridge {'+methods+'}\nBridge',{mode:'transform'}));
  const bridge=Object.assign(Object.create(Bridge.prototype),{doc:a.d});assert.equal(bridge.supportsEquationOuterMargins(),false);assert.throws(()=>bridge.setEquationOuterMargins(0,0,a.c,patch));
  bridge.doc=b.d;assert.equal(bridge.supportsEquationOuterMargins(),true);const method=b.d.setEquationOuterMargins;b.d.setEquationOuterMargins=undefined;assert.equal(bridge.supportsEquationOuterMargins(),false);assert.throws(()=>bridge.setEquationOuterMargins(0,0,b.c,patch));b.d.setEquationOuterMargins=method;
 }finally{a.d.free();b.d.free();}
});
