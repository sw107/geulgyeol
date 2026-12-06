const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..');
function load(relative,names,imports={},globals={}){const source=stripTypeScriptTypes(fs.readFileSync(path.join(root,'rhwp-studio/src',relative),'utf8'),{mode:'transform'})
 .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g,(_,names,q,target)=>`const {${names}}=require(${JSON.stringify(target)});`).replace(/\bexport\s+/g,'');
 return vm.runInNewContext(source+`\n({${names.join(',')}})`,{require:target=>{assert(target in imports,target);return imports[target];},...globals});}
const background=load('ui/page-background-model.ts',['pageBackgroundForm','buildPageBackgroundPatch']);
const router=load('ui/dialog-apply.ts',['applyThroughRouter']);
class Element{children=[];style={};dataset={};handlers={};checked=false;disabled=false;value='';append(...c){this.children.push(...c);}appendChild(c){this.children.push(c);return c;}addEventListener(n,f){this.handlers[n]=f;}setAttribute(){} }
const document={createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelector:()=>null,dispatchEvent:()=>true,removeEventListener(){}};
const modal=load('ui/dialog.ts',['ModalDialog'],{'./dialog-drag':{enableDialogDrag(){}}},{document,Event});
const notices=[];
const {PageBorderDialog}=load('ui/page-border-dialog.ts',['PageBorderDialog'],{'./dialog':modal,'./dialog-apply':router,'./page-background-model':background,'./toast':{showToast:n=>notices.push(n)}},{document});
const border={type:0,width:0,color:'#000000'};
function settings(variant='both',patch={}){return{attr:0,basis:'paper',spacingLeft:300,spacingRight:300,spacingTop:300,spacingBottom:300,borderFillId:2,headerInside:false,footerInside:false,fillArea:'paper',hideBorder:true,hideFill:false,
 borderLeft:{...border},borderRight:{...border},borderTop:{...border},borderBottom:{...border},fillType:'solid',fillColor:variant==='odd'?'#aabbcc':'#112233',patternColor:'#000000',patternType:-1,pageVariant:variant,variantPresent:true,supportsPageParity:true,supportsLinearGradient:true,...patch};}
function fixture({supported=true,disabled=false,readFails=false}={}){
 const calls=[],reads=[],all=[];const values={both:settings('both',{supportsPageParity:supported}),odd:settings('odd'),even:settings('even')};
 const dialog=new PageBorderDialog({}, {},0);
 Object.assign(dialog,{settings:values.both,borderEdits:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{...border}])),
  wasm:{getPageBorderFill:(sec,v='both')=>{reads.push(v);if(readFails)throw Error('read failed');return structuredClone(values[v]);},setPageBorderFill:(sec,patch)=>{calls.push(structuredClone(patch));return{ok:true,changed:true};}},
  services:{getInputHandler:()=>({executeOperation:op=>{assert.equal(op.kind,'snapshot');if(!disabled)op.operation();},getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0})})},
  updateBorderPreview(){},spacingInputs:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{value:'0'}])),
  basisPaper:new Element(),headerInside:new Element(),footerInside:new Element(),borderNoneCheck:new Element(),lineTypeSelect:new Element(),lineWidthSelect:new Element(),lineColorInput:new Element(),fillAreaPaper:new Element(),
  bgNoneRadio:new Element(),bgColorRadio:new Element(),bgGradientRadio:new Element(),bgPreserveRadio:new Element(),bgColorInput:new Element(),bgPatternColorInput:new Element(),bgPatternSelect:new Element(),bgGradientStart:new Element(),bgGradientEnd:new Element(),bgGradientAngle:new Element(),
 });
 function collect(n){if(n.type==='radio')all.push(n);for(const c of n.children??[])collect(c);}
 for(let i=0;i<2;i++)collect(dialog.kindGroup());
 for(const[name,vs]of[['page-border-basis',['page']],['page-border-apply',['all','exceptFirst']],['page-border-fill-area',['paper','page','border']]])for(const value of vs){const e=new Element();e.name=name;e.value=value;all.push(e);}
 all.push(...[dialog.bgNoneRadio,dialog.bgColorRadio,dialog.bgGradientRadio,dialog.bgPreserveRadio].map((e,i)=>Object.assign(e,{name:'page-border-bg',value:['none','solid','gradient','preserve'][i]})));
 dialog.dialog={querySelectorAll:selector=>{const name=selector.match(/name="([^"]+)"/)?.[1],value=selector.match(/value="([^"]+)"/)?.[1];return all.filter(e=>(!name||e.name===name)&&(!value||e.value===value)&&(!selector.includes(':checked')||e.checked));},querySelector(selector){return this.querySelectorAll(selector)[0]??null;}};
 dialog.populate();
 const choose=v=>{const input=all.find(e=>e.value===v&&e.dataset.label?.includes(v==='odd'?'홀수':v==='even'?'짝수':'양쪽'));input.checked=true;input.handlers.change?.();};
 return{dialog,calls,reads,all,values,choose};
}
test('both tab selectors enable parity with capability and stay synchronized after read-only target switch',()=>{
 const f=fixture();assert(f.all.filter(e=>e.value==='odd').every(e=>!e.disabled));
 assert.equal(new Set(f.all.filter(e=>e.value==='odd').map(e=>e.name)).size,2,'separate tab radio groups must not uncheck each other');
 f.choose('odd');assert.deepEqual(f.reads,['odd']);assert.equal(f.calls.length,0);assert.equal(f.dialog.settings.pageVariant,'odd');
 assert(f.all.filter(e=>e.dataset.label?.includes('홀수')).every(e=>e.checked));
 assert(!f.all.filter(e=>e.dataset.label?.includes('양쪽')).some(e=>e.checked));
});
test('unchanged confirmation and cancel do not create or apply a variant',()=>{
 const f=fixture();assert.equal(f.dialog.onConfirm(),true);assert.deepEqual(f.calls,[]);f.choose('odd');assert.equal(f.dialog.onConfirm(),true);assert.deepEqual(f.calls,[]);
 const cancelled=fixture();cancelled.choose('odd');cancelled.dialog.bgColorInput.value='#abcdef';cancelled.dialog.hide();assert.deepEqual(cancelled.calls,[]);
});
test('odd edits preserve asymmetric first-page flags and send only the selected variant',()=>{
 const f=fixture();f.choose('odd');f.dialog.spacingInputs.Left.value='5';assert.equal(f.dialog.onConfirm(),true);assert.equal(f.calls.length,1);
 assert.equal(f.calls[0].pageVariant,'odd');assert(!('hideBorder'in f.calls[0]));assert(!('hideFill'in f.calls[0]));assert(!('applyPage'in f.calls[0]));assert(!('fillType'in f.calls[0]));assert.equal(f.calls[0].borderFillId,2);
});
test('switching away from dirty inputs retains original target and edits',()=>{
 const f=fixture();f.dialog.bgColorInput.value='#abcdef';f.choose('even');assert.deepEqual(f.reads,[]);assert.equal(f.dialog.bgColorInput.value,'#abcdef');assert.equal(f.dialog.settings.pageVariant,'both');
 f.dialog.onConfirm();assert.equal(f.calls[0].pageVariant,'both');
});
test('old engines keep parity disabled and editing restrictions prevent mutation',()=>{
 const old=fixture({supported:false});assert(old.all.filter(e=>e.dataset.label?.includes('홀수')||e.dataset.label?.includes('짝수')).every(e=>e.disabled));old.choose('odd');assert.deepEqual(old.reads,[]);
 const blocked=fixture({disabled:true});blocked.choose('odd');blocked.dialog.spacingInputs.Left.value='5';blocked.dialog.onConfirm();assert.deepEqual(blocked.calls,[]);
});
test('failed target reads keep current settings and inputs',()=>{
 const f=fixture({readFails:true});f.choose('even');assert.equal(f.dialog.settings.pageVariant,'both');assert.deepEqual(f.calls,[]);assert.equal(f.dialog.bgColorInput.value,'#112233');
});
