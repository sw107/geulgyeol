// Production dialog capture/apply, real SnapshotCommand/CommandHistory and source-built WASM.
// DOM controls and operation scheduling are adapters; no GUI is used.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {test} from 'node:test';import {stripTypeScriptTypes} from 'node:module';import {pathToFileURL} from 'node:url';
const repo=path.resolve(import.meta.dirname,'../..'),root=repo+'/rhwp-studio/src';
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
function load(source, imports = {}) {
  const stripped = stripTypeScriptTypes(source, {mode: 'transform'});
  const names = [...stripped.matchAll(/\bexport (?:class|function|const|let) (\w+)/g)].map(m => m[1]);
  const code = stripped.replace(/^import[\s\S]*?;\s*$/gm, '').replace(/\bexport (?=class|function|const|let)/g, '');
  // Bind only explicitly imported runtime names, keeping the production code intact.
  const bindings = [];
  for (const match of stripped.matchAll(/^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?/gm)) {
    assert(match[2] in imports, `Unexpected runtime dependency: ${match[2]}`);
    bindings.push(`const {${match[1].replace(/\bas\b/g, ':')}} = imports[${JSON.stringify(match[2])}];`);
  }
  for (const match of stripped.matchAll(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?/gm)) {
    assert(match[2] in imports); bindings.push(`const ${match[1]} = imports[${JSON.stringify(match[2])}];`);
  }
  return new Function('imports', bindings.join('\n') + '\n' + code + `\nreturn {${names.join(',')}};`)(imports);
}
function method(source, name) {
  const start = source.indexOf(`  ${name}(`) >= 0 ? source.indexOf(`  ${name}(`) : source.indexOf(`  private ${name}(`);
  const end = source.indexOf('\n  }\n', start);
  assert(start >= 0 && end > start, name);
  return source.slice(start, end + 4);
}
const objects = load(read('engine/object-props.ts'), {'./equation-target': {}});
const commands = load(read('engine/command.ts'), {
  './object-props': objects, './input-edit-invalidation': {MAX_PAGE_LOCAL_TEXT_EDIT_CHARS: 10000},
});
const {CommandHistory} = load(read('engine/history.ts'), {'./command': commands});

const colors=load(read('ui/color-ref.ts'));
const glow=load(read('ui/picture-glow-model.ts'));
const model=load(read('ui/picture-props-apply-model.ts'),{'./color-ref.ts':colors,'./picture-glow-model.ts':glow});
const toasts=[];
const {PicturePropsDialog}=load(read('ui/picture-props-dialog.ts'),{
 '@/core/user-settings':{userSettings:{}},'./dialog-drag':{enableDialogDrag(){}},'./color-ref.ts':colors,
 './picture-glow-model.ts':glow,'./toast':{showToast:x=>toasts.push(x)},'./picture-props-apply-model':model,
});
const {Bridge}=load(`export class Bridge {doc;constructor(d){this.doc=d;}assertDocumentWritable(){}
${['getPictureProperties','setPictureProperties','saveSnapshot','restoreSnapshot','discardSnapshot'].map(n=>method(read('core/wasm-bridge.ts'),n)).join('\n')}}`);
const pkg=process.env.GEULGYEOL_PICTURE_GLOW_ENGINE;
const M=pkg?await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js'))):null;if(M)M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
const candidateOnly={skip:!pkg?'Set GEULGYEOL_PICTURE_GLOW_ENGINE to source-built candidate':false};
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=','base64'));
function fixture(caption=false){
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'BODY🙂 preserved');
 const r=JSON.parse(d.insertPicture(0,0,15,'[]',png,7200,3600,1,1,'png','glow contract'));
 const ci=r.controlIdx,para=r.paraIdx;
 d.setPictureProperties(0,para,ci,JSON.stringify(caption?{hasCaption:true,captionDirection:'Bottom',captionVertAlign:'Center',captionWidth:9933,captionSpacing:432,captionIncludeMargin:true}:{}));
 const wasm=new Bridge(d),history=new CommandHistory(),ref={sec:0,ppi:para,ci,type:'image'};
 const context={hasDocument:true,isEditable:true,editMode:'normal',isFormMode:false,inPictureObjectSelection:true};let multi=false,selected=ref;
 const pos={sectionIndex:0,paragraphIndex:para,charOffset:0};
 const ih={getSelectedPictureRef:()=>selected,isMultiPictureSelection:()=>multi,getCursorPosition:()=>pos,
  executeOperation(spec){return history.execute(new commands.SnapshotCommand(spec.operationType,pos,pos,()=>spec.operation()),wasm);}};
 const dialog=Object.create(PicturePropsDialog.prototype);Object.assign(dialog,{wasm,services:{getContext:()=>context,getInputHandler:()=>ih},eventBus:{emit(){}},sec:0,para,ci,objectType:'image',shapeProps:null,hide(){this.hidden=true;},getSelectedWrap(){return this.props.textWrap;}});
 function controls(){
  const p=wasm.getPictureProperties(0,para,ci);dialog.props=p;
  for(const [field,key] of [['widthInput','width'],['heightInput','height'],['horzOffsetInput','horzOffset'],['vertOffsetInput','vertOffset']])dialog[field]={value:(p[key]*25.4/7200).toFixed(2)};
  for(const [field,key] of [['sizeFixedCheck','sizeProtect'],['treatAsCharCheck','treatAsChar'],['pageAreaLimitCheck','restrictInPage'],['overlapAllowCheck','allowOverlap']])dialog[field]={checked:Boolean(p[key])};
  for(const [field,key] of [['horzRelSelect','horzRelTo'],['horzAlignSelect','horzAlign'],['vertRelSelect','vertRelTo'],['vertAlignSelect','vertAlign'],['descInput','description']])dialog[field]={value:p[key]};
  const f=glow.pictureGlowForm(p,true);dialog.glowNoneCheck={checked:!f.enabled};dialog.glowColorInput={value:f.color};dialog.glowTransparencyInput={value:f.transparency};dialog.glowRadiusInput={value:f.radiusPt};
  dialog.captionBtns=Array.from({length:9},(_,i)=>({classList:{contains:()=>i===(p.hasCaption?7:4)}}));
  dialog.captionSizeInput={value:(p.captionWidth*25.4/7200).toFixed(2)};dialog.captionGapInput={value:(p.captionSpacing*25.4/7200).toFixed(2)};dialog.captionExpandCheck={checked:p.captionIncludeMargin};
  for(const field of ['tbVertAlignBtns','cornerBtns','shadowTypeBtns','picEffectRadios','arcBtns'])dialog[field]=[];
 }
 controls();return {d,wasm,history,dialog,context,controls,ci,para,ih,setMulti(v){multi=v;},setSelected(v){selected=v;},free(){history.clear(wasm);d.free();}};
}
for(const caption of [false,true])test(`real dialog glow and preserved caption/body with history and two formats (caption=${caption})`,candidateOnly,()=>{
 const f=fixture(caption);try{
  const before=f.d.renderPageSvg(0),props=f.wasm.getPictureProperties(0,f.para,f.ci);
  f.dialog.handleOk();assert.equal(f.history.canUndo(),false,'unchanged dialog creates no history');
  f.dialog.glowNoneCheck.checked=false;f.dialog.glowColorInput.value='#123456';f.dialog.glowTransparencyInput.value='20';f.dialog.glowRadiusInput.value='1.1';
  f.dialog.handleOk();assert.equal(toasts.length,0);assert.equal(f.history.canUndo(),true);
  const after=f.d.renderPageSvg(0),actual=f.wasm.getPictureProperties(0,f.para,f.ci);
  assert.deepEqual(actual.glow,{color:'#123456',transparency:20,radius:110});assert.match(after,/feGaussianBlur/);assert.match(after,/#123456/);
  // The source-state guard is derived from the intentionally changed glow.
  const {pictureBorderTransparencyToken:_beforeToken,...beforeProperties}=props;
  const {pictureBorderTransparencyToken:_afterToken,...comparable}={...actual,glow:props.glow};assert.deepEqual(comparable,beforeProperties);
  for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const reopened=new M.HwpDocument(bytes);try{assert.equal(reopened.renderPageSvg(0),after);assert.deepEqual(JSON.parse(reopened.getPictureProperties(0,f.para,f.ci)).glow,actual.glow);}finally{reopened.free();}}
  f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),before);f.history.redo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);
  f.controls();f.dialog.handleOk();assert.equal(f.history.undoStack.length,1,'reopened values are a history no-op');
  f.dialog.glowNoneCheck.checked=true;f.dialog.handleOk();assert.equal(f.d.renderPageSvg(0),before);f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);
 }finally{f.free();}
});
test('unsupported SDK/context/multi/stale capability fails closed before write',candidateOnly,()=>{
 const f=fixture();try{
  for(const mutate of [()=>{delete f.dialog.props.pictureGlowSupported;},()=>{f.context.isEditable=false;},()=>{f.context.editMode='form';},()=>{f.context.inTable=true;},()=>{f.setMulti(true);},()=>{f.dialog.cellPath=[{tableControlIndex:0,cellIndex:0,paragraphIndex:0}];}]){
   f.controls();f.context.isEditable=true;f.context.editMode='normal';f.context.inTable=false;f.setMulti(false);f.dialog.cellPath=undefined;mutate();assert.equal(f.dialog.glowEditable(),false);
  }
  f.controls();f.context.isEditable=true;f.context.editMode='normal';f.context.inTable=false;f.setMulti(false);f.dialog.cellPath=undefined;
  const before=f.d.renderPageSvg(0);f.dialog.props.pictureGlowSupported=false;
  assert.throws(()=>f.dialog.applyPropertyPatch({glow:{color:'#123456',transparency:20,radius:600}}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}
});
test('set rejection and incorrect readback roll back real snapshots',candidateOnly,()=>{
 const f=fixture();try{
  const before=f.d.renderPageSvg(0),set=f.wasm.setPictureProperties.bind(f.wasm);
  f.wasm.setPictureProperties=(...args)=>{set(...args);return {ok:false};};
  assert.throws(()=>f.dialog.applyPropertyPatch({glow:{color:'#123456',transparency:20,radius:600}}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
  f.wasm.setPictureProperties=(s,p,c,patch)=>set(s,p,c,{glow:{...patch.glow,color:'#ffffff'}});
  assert.throws(()=>f.dialog.applyPropertyPatch({glow:{color:'#123456',transparency:20,radius:600}}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}
});

test('recognized glow survives root-body rotation and inline changes with real history',candidateOnly,()=>{
 for(const patch of [{rotationAngle:45},{rotationAngle:90},{treatAsChar:true},{rotationAngle:90,treatAsChar:true}]) {
  const f=fixture();try {
   f.dialog.glowNoneCheck.checked=false;f.dialog.glowColorInput.value='#123456';
   f.dialog.glowTransparencyInput.value='20';f.dialog.glowRadiusInput.value='6';f.dialog.handleOk();
   const before=f.d.renderPageSvg(0);
   const operation={operationType:'picture-properties',operation:()=>f.wasm.setPictureProperties(0,f.para,f.ci,patch)};
   f.ih.executeOperation(operation);
   const after=f.d.renderPageSvg(0),props=f.wasm.getPictureProperties(0,f.para,f.ci);
   assert.match(after,/feGaussianBlur/);assert.deepEqual(props.glow,{color:'#123456',transparency:20,radius:600});
   assert.equal(props.pictureGlowSupported,false);f.controls();assert.equal(f.dialog.glowEditable(),false);
   f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),before);
   f.history.redo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);
   for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]) {
    const reopened=new M.HwpDocument(bytes);try {
     assert.equal(reopened.renderPageSvg(0),after,'imported recognized transformed glow retains exact SVG');
     assert.equal(JSON.parse(reopened.getPictureProperties(0,f.para,f.ci)).pictureGlowSupported,false);
    }finally{reopened.free();}
   }
  }finally{f.free();}
 }
});
