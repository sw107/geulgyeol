const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..');
let code=stripTypeScriptTypes(fs.readFileSync(path.join(root,'rhwp-studio/src/ui/equation-props-dialog.ts'),'utf8'),{mode:'transform'}).replace(/^import .*;\n/gm,'').replace('export class EquationPropertiesDialog','class EquationPropertiesDialog');
const Dialog=vm.runInNewContext(code+'\nEquationPropertiesDialog',{console,hexToColorRef:()=>0,colorRefToHex:()=> '#000000'});
function fixture(){
 const d=Object.create(Dialog.prototype),calls=[];
 const props={width:2107,height:1403,fontSize:1000,color:0,baseline:75,fontName:'HancomEQN',treatAsChar:true,outerMarginLeft:13,outerMarginRight:0,outerMarginTop:0,outerMarginBottom:0,canEditOuterMargins:true,instanceId:55};
 const ih={canEditEquationOuterMargins:()=>true,getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:1}),executeOperation:o=>{calls.push(o);o.operation();}};
 Object.assign(d,{props,sec:0,para:0,ci:0,services:{getInputHandler:()=>ih,getContext:()=>({isEditable:true})},wasm:{supportsEquationOuterMargins:()=>true,getEquationProperties:()=>props,setEquationOuterMargins:(...args)=>{calls.push(args);return {ok:true};},setEquationProperties:(...args)=>{calls.push(['legacy',...args]);return {ok:true};}},hide:()=>calls.push('hide'),fontSizeInput:{value:'10'},colorInput:{value:'#000000'},baselineInput:{value:'75'},fontNameInput:{value:'HancomEQN'}});
 for(const [side,value] of [['Left','0.05'],['Right','0.00'],['Top','0.00'],['Bottom','0.00']])d['outerMargin'+side+'Input']={value,setCustomValidity(m){this.error=m;},reportValidity(){}};
 d.initialPropertyDisplay={fontSize:'10',color:'#000000',baseline:'75',fontName:'HancomEQN'};
 d.initialMarginDisplay={outerMarginLeft:'0.05',outerMarginRight:'0.00',outerMarginTop:'0.00',outerMarginBottom:'0.00'};
 return {d,calls,props,ih};
}
test('a changed margin uses the dedicated API in one snapshot, preserving untouched rounded raw values',()=>{
 const {d,calls}=fixture();d.outerMarginRightInput.value='2.54';d.handleOk();
 const mutation=calls.find(Array.isArray);assert(mutation,'margin edit must invoke its dedicated setter');
 assert.equal(mutation[3].outerMarginRight,720);assert.equal(mutation[3].outerMarginLeft,undefined);
 assert.equal(calls.filter(x=>x&&x.kind==='snapshot').length,1);
 assert(!calls.some(x=>Array.isArray(x)&&x[0]==='legacy'));
});
test('unchanged rounded margins do not create a snapshot or normalize 13HU',()=>{
 const {d,calls}=fixture();d.handleOk();assert.deepEqual(calls,['hide']);
});
test('invalid or unsupported edits keep the dialog open without mutation',()=>{
 for(const value of ['','-1','Infinity','NaN','1e2','115.60','abc']){
  const {d,calls}=fixture();d.outerMarginTopInput.value=value;d.handleOk();assert.equal(calls.length,0,value);assert(d.outerMarginTopInput.error,value);
 }
 for(const patch of [{noteRef:{}},{cellTarget:{}},{cellIdx:0},{cellParaIdx:0},{marginGeneration:1}]){
  const {d,calls}=fixture();Object.assign(d,patch);d.outerMarginTopInput.value='1';d.handleOk();assert.equal(calls.length,0);
 }
 for(const field of ['capability','method','live','readonly']){
  const {d,calls,props,ih}=fixture();
  if(field==='capability')props.canEditOuterMargins=false;
  if(field==='method')d.wasm.supportsEquationOuterMargins=()=>false;
  if(field==='live')ih.canEditEquationOuterMargins=()=>false;
  if(field==='readonly')d.services.getContext=()=>({isEditable:false});
  d.outerMarginTopInput.value='1';d.handleOk();assert.equal(calls.length,0,field);
 }
});
const inputSource=fs.readFileSync(path.join(root,'rhwp-studio/src/engine/input-handler.ts'),'utf8');
const guard=inputSource.slice(inputSource.indexOf('  canEditEquationOuterMargins('),inputSource.indexOf('  /** Date insertion deliberately'));
const Input=vm.runInNewContext(stripTypeScriptTypes('class Subject {'+guard+'}\nSubject',{mode:'transform'}));
function inputFixture(){
 const position={sectionIndex:0,paragraphIndex:0,charOffset:1},ref={sec:0,ppi:0,ci:2,type:'equation'};
 const cursor={getPosition:()=>position,getSelectedPictureRef:()=>ref,getSelectedPictureRefs:()=>[ref],isInPictureObjectSelection:()=>true};
 for(const key of ['hasSelection','isInCell','isInTextBox','isInHeaderFooter','isInFootnote','isInCellSelectionMode','isInTableObjectSelection'])cursor[key]=()=>false;
 const input=Object.assign(Object.create(Input.prototype),{cursor,editMode:'normal',isComposing:false,isPictureCaptionEditing:()=>false,isInField:()=>false});
 return {input,cursor,ref,position};
}
test('live root-equation guard rejects every child, edit mode, selection and target mismatch',()=>{
 assert.equal(inputFixture().input.canEditEquationOuterMargins(0,0,2),true);
 for(const key of ['hasSelection','isInCell','isInTextBox','isInHeaderFooter','isInFootnote','isInCellSelectionMode','isInTableObjectSelection']){
  const {input,cursor}=inputFixture();cursor[key]=()=>true;assert.equal(input.canEditEquationOuterMargins(0,0,2),false,key);
 }
 for(const patch of [{editMode:'form'},{isComposing:true},{isPictureCaptionEditing:()=>true},{isInField:()=>true}]){
  const {input}=inputFixture();Object.assign(input,patch);assert.equal(input.canEditEquationOuterMargins(0,0,2),false);
 }
 for(const patch of [{cellIdx:0},{cellParaIdx:0},{cellPath:[{}]},{noteRef:{}},{headerFooter:{}},{type:'image'},{ci:3}]){
  const {input,ref}=inputFixture();Object.assign(ref,patch);assert.equal(input.canEditEquationOuterMargins(0,0,2),false);
 }
 const {input,cursor}=inputFixture();cursor.getSelectedPictureRefs=()=>[{},{}];assert.equal(input.canEditEquationOuterMargins(0,0,2),false);
});
test('margin-only and untouched Confirm preserve a fractional imported font size and whitespace font name',()=>{
 for(const edited of [false,true]){
  const {d,calls,props}=fixture();props.fontSize=1050;props.fontName=' HancomEQN ';
  d.fontSizeInput.value='11';d.fontNameInput.value=' HancomEQN ';
  d.initialPropertyDisplay={fontSize:'11',color:'#000000',baseline:'75',fontName:' HancomEQN '};
  if(edited)d.outerMarginRightInput.value='2.54';d.handleOk();
  assert(!calls.some(x=>Array.isArray(x)&&x[0]==='legacy'),'unchanged rounded styles must not invoke intrinsic recomputation');
  if(!edited)assert.deepEqual(calls,['hide']);
 }
});
test('an explicit style change still uses the established setter in the same margin snapshot',()=>{
 const {d,calls}=fixture();d.fontSizeInput.value='12';d.outerMarginRightInput.value='1';d.handleOk();
 assert.equal(calls.filter(x=>x&&x.kind==='snapshot').length,1);
 const legacy=calls.find(x=>Array.isArray(x)&&x[0]==='legacy');assert.equal(legacy.at(-1).fontSize,1200);
 assert(calls.some(x=>Array.isArray(x)&&x[3]?.outerMarginRight===283));
});
test('a removed or replaced equation is rejected before snapshot creation',()=>{
 for(const getter of [()=>{throw Error('removed');},()=>({canEditOuterMargins:true,instanceId:56})]){
  const {d,calls}=fixture();d.wasm.getEquationProperties=getter;d.outerMarginRightInput.value='1';d.handleOk();assert.equal(calls.length,0);
 }
});
