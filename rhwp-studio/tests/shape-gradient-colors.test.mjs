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
const {Bridge}=load(`export class Bridge {doc;documentGeneration=1;constructor(d){this.doc=d;}assertDocumentWritable(){}
${['getShapeProperties','setShapeProperties','supportsShapeGradientColors','getShapeGradientState','setShapeGradientColors','saveSnapshot','restoreSnapshot','discardSnapshot'].map(n=>method(read('core/wasm-bridge.ts'),n)).join('\n')}}`);
const pkg=process.env.GEULGYEOL_SHAPE_GRADIENT_ENGINE,seed=process.env.GEULGYEOL_SHAPE_GRADIENT_SOURCE;
const M=pkg?await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js'))):null;if(M)M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});const candidateOnly={skip:!pkg?'Set GEULGYEOL_SHAPE_GRADIENT_ENGINE to source-built candidate':false};
function fixture(){assert(seed,'Set GEULGYEOL_SHAPE_GRADIENT_SOURCE to the focused native source.hwp');const d=new M.HwpDocument(fs.readFileSync(seed));const ci=2,para=0,wasm=new Bridge(d),history=new CommandHistory(),ref={sec:0,ppi:para,ci,type:'shape'};assert.equal(wasm.getShapeProperties(0,para,ci).shapeGradientColorsSupported,true);const context={hasDocument:true,isEditable:true,editMode:'normal',isFormMode:false,inPictureObjectSelection:true};let selected=ref;
 const pos={sectionIndex:0,paragraphIndex:para,charOffset:0},ih={getSelectedPictureRef:()=>selected,isMultiPictureSelection:()=>false,getCursorPosition:()=>pos,executeOperation(spec){return history.execute(new commands.SnapshotCommand(spec.operationType,pos,pos,()=>spec.operation()),wasm);}};
 const dialog=Object.create(PicturePropsDialog.prototype);Object.assign(dialog,{wasm,services:{getContext:()=>context,getInputHandler:()=>ih},eventBus:{emit(){}},sec:0,para,ci,objectType:'shape',hide(){this.hidden=true;},getSelectedWrap(){return this.props.textWrap;}});
 function controls(){const p=wasm.getShapeProperties(0,para,ci);dialog.props=p;dialog.shapeProps=p;dialog.gradientGeneration=wasm.documentGeneration;dialog.gradientState=wasm.getShapeGradientState(0,para,ci);
 for(const[field,key]of[['widthInput','width'],['heightInput','height'],['horzOffsetInput','horzOffset'],['vertOffsetInput','vertOffset'],['outerMarginLeftInput','outerMarginLeft'],['outerMarginRightInput','outerMarginRight'],['outerMarginTopInput','outerMarginTop'],['outerMarginBottomInput','outerMarginBottom'],['tbMarginLeftInput','tbMarginLeft'],['tbMarginRightInput','tbMarginRight'],['tbMarginTopInput','tbMarginTop'],['tbMarginBottomInput','tbMarginBottom']])dialog[field]={value:((p[key]??0)*25.4/7200).toFixed(2)};
 for(const[field,key]of[['sizeFixedCheck','sizeProtect'],['treatAsCharCheck','treatAsChar'],['pageAreaLimitCheck','restrictInPage'],['overlapAllowCheck','allowOverlap'],['horzFlipCheck','horzFlip'],['vertFlipCheck','vertFlip']])dialog[field]={checked:Boolean(p[key]),disabled:false};
 for(const[field,key]of[['horzRelSelect','horzRelTo'],['horzAlignSelect','horzAlign'],['vertRelSelect','vertRelTo'],['vertAlignSelect','vertAlign'],['descInput','description'],['lineTypeSelect','lineType'],['lineEndSelect','lineEndShape'],['arrowStartSelect','arrowStart'],['arrowEndSelect','arrowEnd'],['arrowStartSizeSelect','arrowStartSize'],['arrowEndSizeSelect','arrowEndSize']])dialog[field]={value:String(p[key]??'')};
 dialog.rotationInput={value:String(p.rotationAngle),disabled:false};dialog.captionBtns=Array.from({length:9},(_,i)=>({classList:{contains:()=>i===1}}));dialog.captionSizeInput={value:'0.05'};dialog.captionGapInput={value:'0.05'};dialog.captionExpandCheck={checked:p.captionIncludeMargin};dialog.tbVertAlignBtns=[{classList:{contains:()=>true},dataset:{value:p.tbVerticalAlign??'Top'}}];dialog.cornerBtns=Array.from({length:3},(_,i)=>({classList:{contains:()=>i===0}}));dialog.cornerCustomRadio={checked:false};dialog.cornerCustomInput={value:'20'};
 dialog.lineColorInput={value:colors.colorRefToHex(p.borderColor)};dialog.lineWidthInput={value:(p.borderWidth*25.4/7200).toFixed(2)};dialog.fillNoneRadio={checked:p.fillType==='none'};dialog.fillSolidRadio={checked:p.fillType==='solid'};dialog.fillGradientRadio={checked:p.fillType==='gradient'};dialog.solidFaceColor={value:colors.colorRefToHex(p.fillBgColor??0xffffff)};dialog.solidPatColor={value:colors.colorRefToHex(p.fillPatColor??0)};dialog.solidPatternSelect={value:'0'};
 dialog.gradStartColor={value:colors.colorRefToHex(p.gradientColors?.[0]??0xffffff)};dialog.gradEndColor={value:colors.colorRefToHex(p.gradientColors?.at(-1)??0)};dialog.gradTiltInput={value:String(p.gradientAngle??90)};dialog.gradTypeSelect={value:'linear'};dialog.gradCenterXInput={value:String(p.gradientCenterX??0)};dialog.gradCenterYInput={value:String(p.gradientCenterY??0)};dialog.gradBlurInput={value:String(p.gradientBlur??50)};dialog.gradReverseCenterInput={value:String(p.gradientStepCenter??50)};dialog.gradDirBtns=[];dialog.fillTransInput={value:String(Math.round((p.fillAlpha??0)*100/255))};
 dialog.shadowTypeBtns=Array.from({length:10},(_,i)=>({classList:{contains:()=>i===p.shadowType}}));dialog.shadowColorInput={value:colors.colorRefToHex(p.shadowColor)};dialog.shadowHInput={value:(p.shadowOffsetX*25.4/7200).toFixed(1)};dialog.shadowVInput={value:(p.shadowOffsetY*25.4/7200).toFixed(1)};dialog.shadowTransInput={value:String(Math.round(p.shadowAlpha*100/255))};dialog.arcBtns=[];dialog.picEffectRadios=[];
 }controls();return{d,wasm,history,dialog,context,controls,ci,para,setSelected(v){selected=v;},free(){history.clear(wasm);d.free();}};
}
const props=f=>f.wasm.getShapeProperties(0,f.para,f.ci);
function reopens(f,svg){for(const bytes of[f.d.exportHwp(),f.d.exportHwpx()]){const r=new M.HwpDocument(bytes);try{assert.equal(r.renderPageSvg(0),svg);assert.deepEqual(JSON.parse(r.getShapeProperties(0,f.para,f.ci)),props(f));}finally{r.free();}}}
test('actual complete dialog preserves no-op/cancel and changes only endpoints/angle with real history and formats',candidateOnly,()=>{const f=fixture();try{const before=props(f),svg=f.d.renderPageSvg(0),body=f.d.getPageTextLayout(0);assert.deepEqual(model.buildPicturePropsPatch('shape',before,before,f.dialog.captureApplyForm()),{});f.dialog.hide();assert.equal(f.history.canUndo(),false);assert.equal(f.d.renderPageSvg(0),svg);f.dialog.handleOk();assert.equal(f.history.canUndo(),false);f.dialog.gradEndColor.value='#abcdef';f.dialog.handleOk();const p=props(f);assert.equal(f.history.undoStack.length,1);assert.deepEqual(p,{...before,gradientColors:[before.gradientColors[0],0xefcdab]});assert.equal(f.d.getPageTextLayout(0),body);const after=f.d.renderPageSvg(0);reopens(f,after);f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),svg);f.history.redo(f.wasm);assert.equal(f.d.renderPageSvg(0),after);f.controls();f.dialog.gradTiltInput.value='135';f.dialog.handleOk();assert.equal(props(f).gradientAngle,135);assert.deepEqual(props(f).gradientColors,p.gradientColors);reopens(f,f.d.renderPageSvg(0));}finally{f.free();}});
test('clean none and solid activate explicit canonical two-color gradients through the full dialog',candidateOnly,()=>{for(const type of['none','solid']){const f=fixture();try{f.d.setShapeProperties(0,f.para,f.ci,JSON.stringify({fillType:'none'}));if(type==='solid')f.d.setShapeProperties(0,f.para,f.ci,JSON.stringify({fillType:'solid',fillBgColor:0x563412,fillPatType:-1,fillAlpha:1}));f.controls();const before=props(f),svg=f.d.renderPageSvg(0);f.dialog.fillNoneRadio.checked=false;f.dialog.fillSolidRadio.checked=false;f.dialog.fillGradientRadio.checked=true;f.dialog.handleOk();const p=props(f);assert.equal(f.history.undoStack.length,1);assert.equal(p.fillType,'gradient');assert.deepEqual(p.gradientColors,[0xffffff,0]);assert.deepEqual([p.gradientType,p.gradientAngle,p.gradientCenterX,p.gradientCenterY,p.gradientBlur,p.gradientStepCenter],[1,90,0,0,50,50]);assert.equal(p.fillAlpha,before.fillAlpha);reopens(f,f.d.renderPageSvg(0));f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),svg);}finally{f.free();}}});
test('live guards and co-edit/readback rejection preserve actual snapshots and source state',candidateOnly,async()=>{for(const mode of['readonly','generation','ref','source','method','generic-false','readback','unsupported']){const f=fixture();try{if(mode==='readonly')f.context.isEditable=false;if(mode==='generation')f.wasm.documentGeneration++;if(mode==='ref')f.setSelected({sec:0,ppi:0,ci:f.ci+1,type:'shape'});if(mode==='source')f.d.setShapeProperties(0,f.para,f.ci,JSON.stringify({description:'external'}));if(mode==='method')f.wasm.doc.setShapeGradientColors=undefined;const before=props(f),svg=f.d.renderPageSvg(0);let patch={shapeGradient:{endColor:0xefcdab}};
 if(mode==='generic-false'){const set=f.wasm.setShapeProperties.bind(f.wasm);f.wasm.setShapeProperties=(...a)=>{set(...a);return{ok:false};};patch.description='legitimate co-edit';}
 if(mode==='readback'){const set=f.wasm.setShapeGradientColors.bind(f.wasm);f.wasm.setShapeGradientColors=(s,p,c,q)=>set(s,p,c,{...q,endColor:0});}
 if(mode==='unsupported')patch.rotationAngle=30;
 assert.throws(()=>f.dialog.applyPropertyPatch(patch));assert.deepEqual(props(f),before);assert.equal(f.d.renderPageSvg(0),svg);assert.equal(f.history.canUndo(),false);
 }finally{f.free();}}
 const oldPkg=path.resolve(repo,'../plain-paste/pkg');const Old=await import(pathToFileURL(oldPkg+'/rhwp.js'));Old.initSync({module:fs.readFileSync(oldPkg+'/rhwp_bg.wasm')});const old=new Old.HwpDocument(fs.readFileSync(seed));try{assert.equal(new Bridge(old).supportsShapeGradientColors(),false);assert.equal(JSON.parse(old.getShapeProperties(0,0,2)).shapeGradientColorsSupported,undefined);}finally{old.free();}
 const f=fixture();try{const before=f.d.renderPageSvg(0);f.dialog.applyPropertyPatch({description:'co-edit works',shapeGradient:{endColor:0xefcdab}});assert.equal(props(f).description,'co-edit works');assert.equal(props(f).gradientColors[1],0xefcdab);assert.equal(f.history.undoStack.length,1);f.history.undo(f.wasm);assert.equal(f.d.renderPageSvg(0),before);}finally{f.free();}});
