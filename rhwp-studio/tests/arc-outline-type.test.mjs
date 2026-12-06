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
const glowImports=fs.existsSync(path.join(root,'ui/picture-glow-model.ts'))
 ? {'./picture-glow-model.ts':load(read('ui/picture-glow-model.ts'))} : {};
const model=load(read('ui/picture-props-apply-model.ts'),{'./color-ref.ts':colors,...glowImports});
const toasts=[];
const {PicturePropsDialog}=load(read('ui/picture-props-dialog.ts'),{
 '@/core/user-settings':{userSettings:{}},'./dialog-drag':{enableDialogDrag(){}},'./color-ref.ts':colors,
 './toast':{showToast:x=>toasts.push(x)},'./picture-props-apply-model':model,...glowImports,
});
const {Bridge}=load(`export class Bridge {doc;constructor(d){this.doc=d;}assertDocumentWritable(){}
${['getShapeProperties','setShapeProperties','saveSnapshot','restoreSnapshot','discardSnapshot'].map(n=>method(read('core/wasm-bridge.ts'),n)).join('\n')}}`);
const pkg=process.env.GEULGYEOL_ARC_OUTLINE_ENGINE;
const M=pkg?await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js'))):null;if(M)M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
const candidateOnly={skip:!pkg?'Set GEULGYEOL_ARC_OUTLINE_ENGINE to source-built candidate':false};
function fixture(){
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'body retained');
 const r=JSON.parse(d.createShapeControl(JSON.stringify({sectionIdx:0,paraIdx:0,charOffset:3,width:7200,height:3600,horzOffset:16000,vertOffset:18000,treatAsChar:false,textWrap:'InFrontOfText',shapeType:'arc'})));
 const ci=r.controlIdx,para=r.paraIdx;
 d.setShapeProperties(0,para,ci,JSON.stringify({shadowType:1,shadowColor:0x80563412|0,borderColor:0x80563412|0,shadowOffsetX:87,shadowOffsetY:-631,fillAlpha:1}));
 const wasm=new Bridge(d),history=new CommandHistory(),ref={sec:0,ppi:para,ci,type:'shape'};
 const context={hasDocument:true,isEditable:true,editMode:'normal',isFormMode:false,inPictureObjectSelection:true};let multi=false,selected=ref;
 const pos={sectionIndex:0,paragraphIndex:para,charOffset:0};
 const ih={getSelectedPictureRef:()=>selected,isMultiPictureSelection:()=>multi,getCursorPosition:()=>pos,
  executeOperation(spec){return history.execute(new commands.SnapshotCommand(spec.operationType,pos,pos,()=>spec.operation()),wasm);}};
 const dialog=Object.create(PicturePropsDialog.prototype);Object.assign(dialog,{wasm,services:{getContext:()=>context,getInputHandler:()=>ih},eventBus:{emit(){}},sec:0,para,ci,objectType:'shape',hide(){this.hidden=true;},getSelectedWrap(){return this.props.textWrap;}});
 function controls(){
  const p=wasm.getShapeProperties(0,para,ci);dialog.props=p;dialog.shapeProps=p;
  for(const [field,key] of [['widthInput','width'],['heightInput','height'],['horzOffsetInput','horzOffset'],['vertOffsetInput','vertOffset'],['outerMarginLeftInput','outerMarginLeft'],['outerMarginRightInput','outerMarginRight'],['outerMarginTopInput','outerMarginTop'],['outerMarginBottomInput','outerMarginBottom'],['tbMarginLeftInput','tbMarginLeft'],['tbMarginRightInput','tbMarginRight'],['tbMarginTopInput','tbMarginTop'],['tbMarginBottomInput','tbMarginBottom']])dialog[field]={value:((p[key]??0)*25.4/7200).toFixed(2)};
  for(const [field,key] of [['sizeFixedCheck','sizeProtect'],['treatAsCharCheck','treatAsChar'],['pageAreaLimitCheck','restrictInPage'],['overlapAllowCheck','allowOverlap'],['horzFlipCheck','horzFlip'],['vertFlipCheck','vertFlip']])dialog[field]={checked:Boolean(p[key]),disabled:false};
  for(const [field,key] of [['horzRelSelect','horzRelTo'],['horzAlignSelect','horzAlign'],['vertRelSelect','vertRelTo'],['vertAlignSelect','vertAlign'],['descInput','description'],['lineTypeSelect','lineType'],['lineEndSelect','lineEndShape'],['arrowStartSelect','arrowStart'],['arrowEndSelect','arrowEnd'],['arrowStartSizeSelect','arrowStartSize'],['arrowEndSizeSelect','arrowEndSize']])dialog[field]={value:String(p[key]??'')};
  dialog.rotationInput={value:String(p.rotationAngle),disabled:false};dialog.captionBtns=Array.from({length:9},(_,i)=>({classList:{contains:()=>i===4}}));
  dialog.captionSizeInput={value:'0'};dialog.captionGapInput={value:'0'};dialog.captionExpandCheck={checked:false};
  dialog.tbVertAlignBtns=[{classList:{contains:()=>true},dataset:{value:p.tbVerticalAlign??'Top'}}];dialog.cornerBtns=Array.from({length:3},(_,i)=>({classList:{contains:()=>i===0}}));
  dialog.cornerCustomRadio={checked:false};dialog.cornerCustomInput={value:'20'};
  dialog.lineColorInput={value:colors.colorRefToHex(p.borderColor)};dialog.lineWidthInput={value:(p.borderWidth*25.4/7200).toFixed(2)};
  dialog.fillNoneRadio={checked:p.fillType==='none'};dialog.fillSolidRadio={checked:p.fillType==='solid'};dialog.fillGradientRadio={checked:p.fillType==='gradient'};
  dialog.solidFaceColor={value:colors.colorRefToHex(p.fillBgColor??0xffffff)};dialog.solidPatColor={value:colors.colorRefToHex(p.fillPatColor??0)};dialog.solidPatternSelect={value:'0'};
  dialog.gradTypeSelect={value:'0'};dialog.gradTiltInput={value:String(p.gradientAngle??0)};dialog.gradCenterXInput={value:String(p.gradientCenterX??50)};dialog.gradCenterYInput={value:String(p.gradientCenterY??50)};dialog.gradBlurInput={value:String(p.gradientBlur??0)};
  dialog.fillTransInput={value:String(Math.round((p.fillAlpha??0)*100/255))};
  dialog.shadowTypeBtns=Array.from({length:10},(_,i)=>({classList:{contains:()=>i===p.shadowType}}));
  dialog.shadowColorInput={value:colors.colorRefToHex(p.shadowColor)};dialog.shadowHInput={value:(p.shadowOffsetX*25.4/7200).toFixed(1)};dialog.shadowVInput={value:(p.shadowOffsetY*25.4/7200).toFixed(1)};dialog.shadowTransInput={value:String(Math.round(p.shadowAlpha*100/255))};
  dialog.arcBtns=Array.from({length:3},(_,i)=>({classList:{contains:()=>i===p.arcType}}));dialog.picEffectRadios=[];
 }
 controls();return {d,wasm,history,dialog,context,controls,ci,para,ih,ref,setMulti(v){multi=v;},setSelected(v){selected=v;},free(){history.clear(wasm);d.free();}};
}

function select(dialog,kind){dialog.arcBtns.forEach((button,index)=>{button.classList.contains=()=>index===kind;});}
test('actual full dialog preserves untouched Arc style and0/1/2 closure with history/public two-format adapters',candidateOnly,()=>{
 const f=fixture();try{
  toasts.length=0;const original=f.wasm.getShapeProperties(0,f.para,f.ci),initial=f.d.renderPageSvg(0);
  assert.equal(original.arcOutlineTypeSupported,true);assert.equal(original.shadowTransparencySupported,false);
  assert.equal(original.shadowColor,0x80563412);assert.equal(original.borderColor,0x80563412);assert.equal(original.fillAlpha,1);
  assert.equal(f.dialog.shadowTransparencyEditable(),false);assert.equal(f.dialog.arcOutlineEditable(),true);
  assert.deepEqual(model.buildPicturePropsPatch('shape',original,original,f.dialog.captureApplyForm()),{});
  f.dialog.handleOk();assert.equal(f.history.canUndo(),false);
  for(const kind of [1,2,0]){
   f.controls();select(f.dialog,kind);const before=f.d.renderPageSvg(0),beforeProps=f.wasm.getShapeProperties(0,f.para,f.ci);
   assert.deepEqual(model.buildPicturePropsPatch('shape',beforeProps,beforeProps,f.dialog.captureApplyForm()),{arcType:kind});
   f.dialog.handleOk();assert.deepEqual(toasts,[]);
   const after=f.d.renderPageSvg(0),actual=f.wasm.getShapeProperties(0,f.para,f.ci);
   assert.equal(actual.arcType,kind);assert.deepEqual({...actual,arcType:beforeProps.arcType},beforeProps);assert.notEqual(after,before);
   for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const reopened=new M.HwpDocument(bytes);try{
    assert.equal(JSON.parse(reopened.getShapeProperties(0,f.para,f.ci)).arcType,kind);assert.equal(reopened.renderPageSvg(0),after);
    const crossed=new M.HwpDocument(reopened.exportHwp());try{assert.equal(JSON.parse(crossed.getShapeProperties(0,f.para,f.ci)).arcType,kind);assert.equal(crossed.renderPageSvg(0),after);}finally{crossed.free();}
   }finally{reopened.free();}}
   f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),before);f.history.redo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);
  }
  assert.equal(f.d.renderPageSvg(0),initial);f.controls();f.dialog.handleOk();assert.equal(f.history.undoStack.length,3);
 }finally{f.free();}
});
test('old SDK/context/stale native capability blocks only the new Arc closure authoring',candidateOnly,()=>{
 const f=fixture();try{
  const cases=[()=>{delete f.dialog.shapeProps.arcOutlineTypeSupported;},()=>{f.context.isEditable=false;},()=>{f.context.editMode='form';},()=>{f.context.isFormMode=true;},()=>{f.context.inTable=true;},()=>{f.setMulti(true);},()=>{f.dialog.headerFooter={kind:'header'};},()=>{f.dialog.cellPath=[];},()=>{f.setSelected({...f.ref,noteRef:{}});},()=>{f.setSelected({...f.ref,ci:f.ci+1});}];
  for(const mutate of cases){f.controls();Object.assign(f.context,{isEditable:true,editMode:'normal',isFormMode:false,inTable:false});f.setMulti(false);f.setSelected(f.ref);f.dialog.headerFooter=undefined;f.dialog.cellPath=undefined;mutate();assert.equal(f.dialog.arcOutlineEditable(),false);}
  f.controls();Object.assign(f.context,{isEditable:true,editMode:'normal',isFormMode:false,inTable:false});f.setSelected(f.ref);f.dialog.cellPath=undefined;f.dialog.headerFooter=undefined;
  f.d.setShapeProperties(0,f.para,f.ci,JSON.stringify({rotationAngle:30}));const before=f.d.renderPageSvg(0);
  assert.throws(()=>f.dialog.applyPropertyPatch({arcType:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}
});
test('invalid closure stays open and incorrect application rolls back real snapshots',candidateOnly,()=>{
 const f=fixture();try{
  const before=f.d.renderPageSvg(0);select(f.dialog,-1);f.dialog.handleOk();assert.equal(f.dialog.hidden,undefined);assert.equal(f.history.canUndo(),false);assert.equal(f.d.renderPageSvg(0),before);
  const set=f.wasm.setShapeProperties.bind(f.wasm);f.wasm.setShapeProperties=(...args)=>{set(...args);return {ok:false};};
  assert.throws(()=>f.dialog.applyPropertyPatch({arcType:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
  f.wasm.setShapeProperties=(s,p,c,patch)=>set(s,p,c,{...patch,arcType:2});
  assert.throws(()=>f.dialog.applyPropertyPatch({arcType:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}
});
