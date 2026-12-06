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
const {CursorState}=load(read('engine/cursor.ts'),{'./command':commands,'./cell-block-format':load(read('engine/cell-block-format.ts'))});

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
${['getShapeProperties','setShapeProperties','saveSnapshot','restoreSnapshot','discardSnapshot','getCursorRectByPath','getCursorRectByPathNear','getCursorRectInCell','moveVerticalByPath','moveVertical'].map(n=>method(read('core/wasm-bridge.ts'),n)).join('\n')}}`);
const pkg=process.env.GEULGYEOL_TEXTBOX_VERTICAL_ENGINE;
const M=pkg?await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js'))):null;if(M)M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
const candidateOnly={skip:!pkg?'Set GEULGYEOL_TEXTBOX_VERTICAL_ENGINE to source-built candidate':false};
function fixture(){
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'body retained');
 const r=JSON.parse(d.createShapeControl(JSON.stringify({sectionIdx:0,paraIdx:0,charOffset:3,width:10800,height:14400,horzOffset:16000,vertOffset:18000,treatAsChar:false,textWrap:'InFrontOfText',shapeType:'textbox'})));
 const ci=r.controlIdx,para=r.paraIdx;
 const cellPath=JSON.stringify([{controlIndex:ci,cellIndex:0,cellParaIndex:0}]);d.insertTextInCellByPath(0,para,cellPath,0,'가A나B');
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
  dialog.tbVertWriteCheck={checked:p.tbTextDirection!==0};dialog.tbEngLay={classList:{contains:()=>p.tbTextDirection!==2}};dialog.tbEngStand={classList:{contains:()=>p.tbTextDirection===2}};
  dialog.arcBtns=Array.from({length:3},(_,i)=>({classList:{contains:()=>i===p.arcType}}));dialog.picEffectRadios=[];
 }
 controls();return {d,wasm,history,dialog,context,controls,ci,para,ih,ref,cellPath,setMulti(v){multi=v;},setSelected(v){selected=v;},free(){history.clear(wasm);d.free();}};
}


function select(dialog,mode){dialog.tbVertWriteCheck.checked=mode!==0;dialog.tbEngStand.classList.contains=()=>mode===2;dialog.tbEngLay.classList.contains=()=>mode!==2;}
function runs(n,out=[]){if(n?.type==='textRun'&&n.isVertical)out.push(n);for(const v of Object.values(n??{}))if(v&&typeof v==='object')runs(v,out);return out;}
const {CaretRenderer}=new Function(stripTypeScriptTypes(read('engine/caret-renderer.ts'),{mode:'transform'}).replace(/^import.*;$/gm,'').replace('export class','class')+'\nreturn {CaretRenderer};')();
test('actual complete dialog preserves source values with two Latin modes, exact vertical caret/hit and public formats/history',candidateOnly,()=>{
 const f=fixture();try{
  toasts.length=0;const bodyRect=JSON.parse(f.d.getCursorRect(0,0,2));const initial=f.d.renderPageSvg(0),original=f.wasm.getShapeProperties(0,f.para,f.ci);assert.equal(original.tbVerticalWritingSupported,true);assert.equal(original.tbTextDirection,0);assert.equal(original.shadowTransparencySupported,false);
  assert.deepEqual(model.buildPicturePropsPatch('shape',original,original,f.dialog.captureApplyForm()),{});f.dialog.handleOk();assert.equal(f.history.canUndo(),false);
  for(const mode of [1,2,0]){
   f.controls();const before=f.d.renderPageSvg(0),previous=f.wasm.getShapeProperties(0,f.para,f.ci);select(f.dialog,mode);
   assert.deepEqual(model.buildPicturePropsPatch('shape',previous,previous,f.dialog.captureApplyForm()),{tbTextDirection:mode});f.dialog.handleOk();assert.deepEqual(toasts,[]);
   assert.deepEqual(JSON.parse(f.d.getCursorRect(0,0,2)),bodyRect);const after=f.d.renderPageSvg(0),current=f.wasm.getShapeProperties(0,f.para,f.ci);assert.equal(current.tbTextDirection,mode);assert.deepEqual({...current,tbTextDirection:previous.tbTextDirection},previous);
   if(mode){
    const glyphs=runs(JSON.parse(f.d.getPageLayerTree(0)));assert.deepEqual(glyphs.map(g=>g.text),['가','A','나','B']);assert.deepEqual(glyphs.map(g=>g.rotation),mode===1?[0,90,0,90]:[0,0,0,0]);
    const rects=Array.from({length:5},(_,i)=>JSON.parse(f.d.getCursorRectByPath(0,f.para,f.cellPath,i)));
    const yOffsets=mode===1?[0,13.333333,22.746666,36.08,44.146667]:[0,13.333333,26.666667,40,53.333333];
    for(let i=0;i<5;i++){assert.equal(rects[i].writingMode,'vertical-rl');assert(Math.abs(rects[i].x-rects[0].x)<0.001);assert(Math.abs(rects[i].y-rects[0].y-yOffsets[i])<0.01);assert(Math.abs(rects[i].width-13.333333)<0.01);}
    for(let i=0;i<4;i++)for(const [fraction,offset] of [[0.25,i],[0.75,i+1]]){const g=glyphs[i],hit=JSON.parse(f.d.hitTest(0,g.bbox.x+g.bbox.width/2,g.bbox.y+g.bbox.height*fraction));assert.equal(hit.charOffset,offset);assert.equal(hit.cursorRect.pageIndex,rects[offset].pageIndex);assert.equal(hit.cursorRect.writingMode,rects[offset].writingMode);for(const key of ['x','y','width','height'])assert(Math.abs(hit.cursorRect[key]-rects[offset][key])<1e-8);}
    for(const [start,delta,want] of [[0,1,1],[2,-1,1],[4,1,4]]){const move=JSON.parse(f.d.moveVerticalByPath(0,f.para,f.cellPath,start,delta,-1));assert.equal(move.charOffset,want);assert(Math.abs(move.y-rects[want].y)<0.01);}
    const editorCursor=new CursorState(f.wasm);editorCursor.moveTo({sectionIndex:0,paragraphIndex:0,charOffset:0,parentParaIndex:f.para,controlIndex:f.ci,cellIndex:0,cellParaIndex:0,isTextBox:true,cellPath:JSON.parse(f.cellPath)});assert.equal(editorCursor.getRect().writingMode,'vertical-rl');editorCursor.moveVertical(1);assert.equal(editorCursor.getPosition().charOffset,1);assert.equal(editorCursor.getPosition().isTextBox,true);assert.equal(editorCursor.getRect().writingMode,'vertical-rl');
    const flatCursor=new CursorState(f.wasm);flatCursor.moveTo({sectionIndex:0,paragraphIndex:0,charOffset:0,parentParaIndex:f.para,controlIndex:f.ci,cellIndex:0,cellParaIndex:0,isTextBox:true});assert.equal(flatCursor.getRect().writingMode,'vertical-rl');flatCursor.moveVertical(1);assert.equal(flatCursor.getPosition().charOffset,1);assert.equal(flatCursor.getRect().writingMode,'vertical-rl');
    const caret=Object.create(CaretRenderer.prototype);caret.caretEl={style:{width:'2px'}};caret.container={querySelector:()=>null};caret.virtualScroll={getPageLeft:()=>0,getPageOffset:()=>0};caret.currentRect=rects[1];caret.updatePosition(2);assert.equal(caret.caretEl.style.height,'2px');assert(Math.abs(parseFloat(caret.caretEl.style.width)-26.666667)<0.01);
   }
   for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const reopened=new M.HwpDocument(bytes);try{assert.equal(JSON.parse(reopened.getShapeProperties(0,f.para,f.ci)).tbTextDirection,mode);assert.equal(reopened.renderPageSvg(0),after);const cross=new M.HwpDocument(reopened.exportHwp());try{assert.equal(JSON.parse(cross.getShapeProperties(0,f.para,f.ci)).tbTextDirection,mode);assert.equal(cross.renderPageSvg(0),after);}finally{cross.free();}}finally{reopened.free();}}
   f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),before);f.history.redo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);
  }
  assert.equal(f.d.renderPageSvg(0),initial);f.controls();f.dialog.handleOk();assert.equal(f.history.undoStack.length,3);
 }finally{f.free();}
});
test('old SDK/live context and stale unsupported text do not enable direction authoring',candidateOnly,()=>{
 const f=fixture();try{
  for(const change of [()=>{delete f.dialog.shapeProps.tbVerticalWritingSupported;},()=>{f.context.isEditable=false;},()=>{f.context.editMode='form';},()=>{f.context.isFormMode=true;},()=>{f.context.inTable=true;},()=>{f.setMulti(true);},()=>{f.dialog.headerFooter={};},()=>{f.dialog.cellPath=[];},()=>{f.setSelected({...f.ref,noteRef:{}});},()=>{f.setSelected({...f.ref,ci:f.ci+1});}]){
   f.controls();Object.assign(f.context,{isEditable:true,editMode:'normal',isFormMode:false,inTable:false});f.setMulti(false);f.setSelected(f.ref);f.dialog.headerFooter=undefined;f.dialog.cellPath=undefined;change();assert.equal(f.dialog.textboxWritingEditable(),false);
  }
  f.controls();Object.assign(f.context,{isEditable:true,editMode:'normal',isFormMode:false,inTable:false});f.setSelected(f.ref);f.dialog.cellPath=undefined;f.dialog.headerFooter=undefined;
  f.d.insertTextInCellByPath(0,f.para,f.cellPath,4,'🙂');const before=f.d.renderPageSvg(0);assert.equal(f.wasm.getShapeProperties(0,f.para,f.ci).tbVerticalWritingSupported,false);assert.throws(()=>f.dialog.applyPropertyPatch({tbTextDirection:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}
});
test('incorrect direction application rolls back source snapshots',candidateOnly,()=>{
 const f=fixture();try{const before=f.d.renderPageSvg(0),set=f.wasm.setShapeProperties.bind(f.wasm);f.wasm.setShapeProperties=(...args)=>{set(...args);return {ok:false};};assert.throws(()=>f.dialog.applyPropertyPatch({tbTextDirection:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);f.wasm.setShapeProperties=(s,p,c,patch)=>set(s,p,c,{...patch,tbTextDirection:2});assert.throws(()=>f.dialog.applyPropertyPatch({tbTextDirection:1}));assert.equal(f.d.renderPageSvg(0),before);assert.equal(f.history.canUndo(),false);}finally{f.free();}
});
