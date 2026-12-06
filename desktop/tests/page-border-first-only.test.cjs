const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');const {stripTypeScriptTypes}=require('node:module');
const root=path.resolve(__dirname,'../..');
function load(relative,names,imports={},globals={}){const source=stripTypeScriptTypes(fs.readFileSync(path.join(root,'rhwp-studio/src',relative),'utf8'),{mode:'transform'})
 .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g,(_,names,q,target)=>`const {${names}}=require(${JSON.stringify(target)});`).replace(/\bexport\s+/g,'');
 return vm.runInNewContext(source+`\n({${names.join(',')}})`,{require:target=>{assert(target in imports,target);return imports[target];},...globals});}
const background=load('ui/page-background-model.ts',['pageBackgroundForm','buildPageBackgroundPatch']);
const router=load('ui/dialog-apply.ts',['applyThroughRouter']);
let activeRadios=[];
class Element{children=[];style={};dataset={};handlers={};_checked=false;get checked(){return this._checked;}set checked(v){this._checked=!!v;if(v&&this.type==='radio')for(const radio of activeRadios)if(radio!==this&&radio.name===this.name)radio._checked=false;}disabled=false;value='';append(...c){this.children.push(...c);}appendChild(c){this.children.push(c);return c;}addEventListener(n,f){this.handlers[n]=f;}setAttribute(){} }
const document={createElement:()=>new Element(),createTextNode:text=>({textContent:text}),querySelector:()=>null,dispatchEvent:()=>true,removeEventListener(){}};
const modal=load('ui/dialog.ts',['ModalDialog'],{'./dialog-drag':{enableDialogDrag(){}}},{document,Event});
const notices=[];
const {PageBorderDialog}=load('ui/page-border-dialog.ts',['PageBorderDialog'],{'./dialog':modal,'./dialog-apply':router,'./page-background-model':background,'./toast':{showToast:n=>notices.push(n)}},{document});
const border={type:0,width:0,color:'#000000'};
function settings(variant='both',patch={}){return{attr:0,basis:'paper',spacingLeft:300,spacingRight:300,spacingTop:300,spacingBottom:300,borderFillId:2,headerInside:false,footerInside:false,fillArea:'paper',hideBorder:false,hideFill:false,
 borderLeft:{...border},borderRight:{...border},borderTop:{...border},borderBottom:{...border},fillType:'solid',fillColor:variant==='odd'?'#aabbcc':'#112233',patternColor:'#000000',patternType:-1,pageVariant:variant,variantPresent:true,supportsPageParity:true,supportsLinearGradient:true,supportsFirstPageOnly:true,firstPageBorder:false,firstPageFill:false,applyPage:'all',...patch};}
function fixture({supported=true,firstSupported=true,disabled=false,readFails=false}={}){
 const calls=[],reads=[],all=[];const values={both:settings('both',{supportsPageParity:supported,supportsFirstPageOnly:firstSupported}),odd:settings('odd'),even:settings('even')};
 const dialog=new PageBorderDialog({}, {},0);
 Object.assign(dialog,{settings:values.both,borderEdits:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{...border}])),
  wasm:{getPageBorderFill:(sec,v='both')=>{reads.push(v);if(readFails)throw Error('read failed');return structuredClone(values[v]);},setPageBorderFill:(sec,patch)=>{calls.push(structuredClone(patch));return{ok:true,changed:true};}},
  services:{getInputHandler:()=>({executeOperation:op=>{assert.equal(op.kind,'snapshot');if(!disabled)op.operation();},getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0})})},
  updateBorderPreview(){},spacingInputs:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{value:'0'}])),
  basisPaper:new Element(),headerInside:new Element(),footerInside:new Element(),borderNoneCheck:new Element(),lineTypeSelect:new Element(),lineWidthSelect:new Element(),lineColorInput:new Element(),fillAreaPaper:new Element(),
  bgNoneRadio:new Element(),bgColorRadio:new Element(),bgGradientRadio:new Element(),bgPreserveRadio:new Element(),bgColorInput:new Element(),bgPatternColorInput:new Element(),bgPatternSelect:new Element(),bgGradientStart:new Element(),bgGradientEnd:new Element(),bgGradientAngle:new Element(),
 });
 function collect(n){if(n.type==='radio')all.push(n);for(const c of n.children??[])collect(c);}
 for(let i=0;i<2;i++)collect(dialog.kindGroup());const groups=[dialog.applyGroup(),dialog.applyGroup()];groups.forEach(collect);
 for(const[name,vs]of[['page-border-basis',['page']],['page-border-fill-area',['paper','page','border']]])for(const value of vs){const e=new Element();e.name=name;e.value=value;all.push(e);}
 all.push(...[dialog.bgNoneRadio,dialog.bgColorRadio,dialog.bgGradientRadio,dialog.bgPreserveRadio].map((e,i)=>Object.assign(e,{name:'page-border-bg',value:['none','solid','gradient','preserve'][i]})));
 dialog.dialog={querySelectorAll:selector=>{const name=selector.match(/name="([^"]+)"/)?.[1],value=selector.match(/value="([^"]+)"/)?.[1];return all.filter(e=>(!name||e.name===name)&&(!value||e.value===value)&&(!selector.includes(':checked')||e.checked));},querySelector(selector){return this.querySelectorAll(selector)[0]??null;}};
 activeRadios=all;dialog.populate();
 const choose=v=>{const input=all.find(e=>e.value===v&&e.dataset.label?.includes(v==='odd'?'홀수':v==='even'?'짝수':'양쪽'));input.checked=true;input.handlers.change?.();};
 return{dialog,calls,reads,all,values,choose,groups,apply:value=>{const radio=all.filter(e=>e.name.startsWith('page-border-apply')&&e.value===value).at(-1);radio.checked=true;radio.handlers.change?.();}};
}
test('first-only becomes usable only with engine support and sends the chosen visibility',()=>{
 const f=fixture();const first=f.all.find(e=>e.name.startsWith('page-border-apply')&&e.value==='firstOnly');assert.equal(first.disabled,false);f.apply('firstOnly');assert.equal(f.dialog.onConfirm(),true);assert.equal(f.calls[0].applyPage,'firstOnly');
 const old=fixture({firstSupported:false});assert(old.all.find(e=>e.name.startsWith('page-border-apply')&&e.value==='firstOnly').disabled);
});
test('reopened first-only selection and unrelated edit preserve first flags without rewriting visibility',()=>{
 const f=fixture();Object.assign(f.values.both,{firstPageBorder:true,firstPageFill:true,applyPage:'firstOnly'});f.dialog.settings=f.values.both;f.dialog.populate();assert(f.all.find(e=>e.value==='firstOnly').checked);f.dialog.onConfirm();assert.equal(f.calls.length,0);f.dialog.spacingInputs.Left.value='5';f.dialog.onConfirm();const patch=f.calls[0];assert(!('applyPage'in patch));assert(!('firstPageBorder'in patch));assert(!('firstPageFill'in patch));assert(!('hideBorder'in patch));assert(!('hideFill'in patch));
});
test('mixed imported visibility survives an unrelated edit and can be intentionally replaced',()=>{
 const f=fixture();Object.assign(f.values.both,{firstPageBorder:true,firstPageFill:false,applyPage:'mixed'});f.dialog.settings=f.values.both;f.dialog.populate();assert(f.all.find(e=>e.value==='mixed')?.checked);f.dialog.spacingInputs.Left.value='6';f.dialog.onConfirm();assert(!('applyPage'in f.calls[0]));f.dialog.populate();f.apply('firstOnly');f.dialog.onConfirm();assert.equal(f.calls[1].applyPage,'firstOnly');
});
test('cancel does not apply pending first-only settings',()=>{const f=fixture();f.apply('firstOnly');f.dialog.hide();assert.equal(f.calls.length,0);});
test('both tabs retain synchronized visibility and show mixed preservation under real radio grouping',()=>{
 const f=fixture();const first=f.all.filter(e=>e.value==='firstOnly');assert.equal(new Set(first.map(e=>e.name)).size,2);f.apply('firstOnly');assert(first.every(e=>e.checked));
 Object.assign(f.values.both,{firstPageBorder:true,firstPageFill:false,applyPage:'mixed'});f.dialog.settings=f.values.both;f.dialog.populate();assert(f.all.filter(e=>e.value==='mixed').every(e=>e.checked));
 function row(node){if(node.children?.some(c=>c.value==='mixed'))return node;for(const child of node.children??[]){const found=row(child);if(found)return found;}}
 assert(f.groups.every(group=>row(group).style.display!=='none'),'imported mixed state is visible in either active tab');
});
