const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..');
function load(file,requireFn){
 const exports={};let code=stripTypeScriptTypes(fs.readFileSync(path.join(root,file),'utf8'),{mode:'transform'});
 code=code.replace(/import\s+\{([\s\S]*?)\}\s+from\s+(['"])(.+?)\2;/g,(_,names,q,target)=>`const {${names}}=require(${JSON.stringify(target)});`)
  .replace(/export class (\w+)/g,'exports.$1 = class $1').replace(/export function (\w+)/g,'exports.$1 = function $1');
 vm.runInNewContext(code,{exports,require:requireFn,console:{warn(){}}});return exports;
}
const router=load('rhwp-studio/src/ui/dialog-apply.ts',()=>{throw Error('unexpected import');});
const {EndnoteShapeDialog}=load('rhwp-studio/src/ui/endnote-shape-dialog.ts',target=>{
 if(target==='./dialog')return {ModalDialog:class{}};
 if(target==='./dialog-apply')return router;
 if(target==='@/core/hwp-constants')return {HWPUNIT_PER_MM:7200/25.4};
 throw Error('unexpected import '+target);
});
function fixture({small=false,disabled=false,reject=false,fallback=false,supported=true}={}){
 let current={numberFormat:'digit',userChar:'',prefixChar:'',suffixChar:')',startNumber:1,separatorEnabled:true,separatorLength:0,
  separatorMarginTop:0,separatorMarginBottom:0,noteSpacing:0,separatorLineType:1,separatorLineWidth:1,separatorColor:'#000000',numbering:'continue',placement:'documentEnd',numberCodeSuperscript:small,printInlineAfterText:true,numberCodeSuperscriptRenderingSupported:supported};
 const original=structuredClone(current),calls=[],radios={};
 const dialog=Object.create(EndnoteShapeDialog.prototype);
 const value=x=>({value:String(x)}),check=x=>({checked:x});
 Object.assign(dialog,{settings:structuredClone(current),sectionIdx:2,radioNameSuffix:42,
  group:()=>({append(){}}),radio:(_name,name)=>(radios[name]={checked:false,defaultChecked:false,disabled:false}),radioRow:r=>r,
  numberFormatSelect:value('digit'),prefixInput:value(''),suffixInput:value(')'),separatorCheck:check(true),lineTypeSelect:value(1),lineWidthSelect:value(1),lineColorInput:value('#000000'),
  separatorLengthInput:value(0),marginTopInput:value(0),noteSpacingInput:value(0),marginBottomInput:value(0),separatorLengthModeSelect:value('custom'),
  numberingContinue:check(true),numberingRestart:check(false),placementDocument:check(true),placementSection:check(false),
  setLineTypeValue:v=>{dialog.lineTypeSelect.value=String(v);},setLineWidthValue:v=>{dialog.lineWidthSelect.value=String(v);},setSeparatorColor:v=>{dialog.lineColorInput.value=v;},
  updateLineTypePreview(){},updateLineWidthPreview(){},updateSeparatorEnabled(){},
  wasm:{applyEndnoteShape:(sec,next)=>{assert.equal(sec,2);calls.push(structuredClone(next));if(reject)throw Error('unsupported');current=structuredClone(next);return{ok:true};}},
  eventBus:{emit:()=>calls.push('event')},services:fallback?undefined:{getInputHandler:()=>({getCursorPosition:()=>({sectionIndex:2,paragraphIndex:0,charOffset:0}),
   executeOperation:op=>{assert.equal(op.kind,'snapshot');assert.equal(op.operationType,'endnoteShape');if(!disabled)op.operation();}})}
 });
 dialog.contentNumberGroup();
 return {dialog,radios,calls,state:()=>current,original};
}
test('small choice applies its value through the production snapshot dialog route',()=>{
 const f=fixture();assert.equal(f.radios.small.disabled,false);f.radios.small.checked=true;f.radios.normal.checked=false;
 assert.equal(f.dialog.onConfirm(),true);assert.equal(f.state().numberCodeSuperscript,true);assert.equal(f.calls.length,1);
 assert.equal(f.state().printInlineAfterText,true,'unrelated setting preserved');
});
test('populate reads both small and normal existing values instead of resetting to normal',()=>{
 for(const small of [true,false]){const f=fixture({small});f.dialog.populate();assert.equal(f.radios.small.checked,small);assert.equal(f.radios.normal.checked,!small);}
});
test('unchanged number choice does not mutate or record an apply',()=>{
 for(const small of [true,false]){const f=fixture({small});f.radios.small.checked=small;f.radios.normal.checked=!small;assert.equal(f.dialog.onConfirm(),true);assert.deepEqual(f.calls,[]);assert.deepEqual(f.state(),f.original);}
});
test('switching back to normal preserves the rest of the shape',()=>{
 const f=fixture({small:true});f.radios.small.checked=false;f.radios.normal.checked=true;
 assert.equal(f.dialog.onConfirm(),true);assert.equal(f.state().numberCodeSuperscript,false);assert.equal(f.state().printInlineAfterText,true);
});
test('editing restrictions and rejected applies preserve setting and keep failure visible to modal',()=>{
 const disabled=fixture({disabled:true});disabled.radios.small.checked=true;disabled.dialog.onConfirm();assert.deepEqual(disabled.state(),disabled.original);assert.deepEqual(disabled.calls,[]);
 const rejected=fixture({reject:true});rejected.radios.small.checked=true;assert.equal(rejected.dialog.onConfirm(),false);assert.deepEqual(rejected.state(),rejected.original);
});
test('direct fallback applies chosen number setting and announces the document change',()=>{
 const f=fixture({fallback:true});f.radios.small.checked=true;
 assert.equal(f.dialog.onConfirm(),true);assert.equal(f.state().numberCodeSuperscript,true);assert.equal(f.calls.at(-1),'event');
});
test('older engines keep number controls disabled and preserve stored flags',()=>{
 const f=fixture({small:true,supported:false});f.dialog.populate();assert.equal(f.radios.small.disabled,true);assert.equal(f.radios.normal.disabled,true);
 f.radios.small.checked=false;f.radios.normal.checked=true;f.dialog.onConfirm();assert.equal(f.state().numberCodeSuperscript,true);
});
