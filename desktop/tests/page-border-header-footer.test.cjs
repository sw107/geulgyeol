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
function fixture({supported=true,firstSupported=true,disabled=false,readFails=false,inclusionSupported=true,basis='page'}={}){
 const calls=[],reads=[],all=[];const values={both:settings('both',{supportsPageParity:supported,supportsFirstPageOnly:firstSupported,supportsHeaderFooterInclusion:inclusionSupported,basis}),odd:settings('odd'),even:settings('even')};
 const dialog=new PageBorderDialog({}, {},0);
 Object.assign(dialog,{settings:structuredClone(values.both),borderEdits:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{...border}])),
  wasm:{documentGeneration:1,getPageBorderFill:(sec,v='both')=>{reads.push(v);if(readFails)throw Error('read failed');return structuredClone(values[v]);},setPageBorderFill:(sec,patch)=>{calls.push(structuredClone(patch));return{ok:true,changed:true};}},
  services:{getInputHandler:()=>({executeOperation:op=>{assert.equal(op.kind,'snapshot');if(!disabled)op.operation();},getCursorPosition:()=>({sectionIndex:0,paragraphIndex:0,charOffset:0})})},
  updateBorderPreview(){},spacingInputs:Object.fromEntries(['Left','Right','Top','Bottom'].map(s=>[s,{value:'0'}])),
  basisPaper:new Element(),borderNoneCheck:new Element(),lineTypeSelect:new Element(),lineWidthSelect:new Element(),lineColorInput:new Element(),fillAreaPaper:new Element(),
  bgNoneRadio:new Element(),bgColorRadio:new Element(),bgGradientRadio:new Element(),bgPreserveRadio:new Element(),bgColorInput:new Element(),bgPatternColorInput:new Element(),bgPatternSelect:new Element(),bgGradientStart:new Element(),bgGradientEnd:new Element(),bgGradientAngle:new Element(),
 });
 function collect(n){if(n.type==='radio'||n.type==='checkbox')all.push(n);for(const c of n.children??[])collect(c);}
 for(let i=0;i<2;i++)collect(dialog.kindGroup());const groups=[dialog.applyGroup(),dialog.applyGroup()];groups.forEach(collect);collect(dialog.positionGroup());
 for(const[name,vs]of[['page-border-basis',['page']],['page-border-fill-area',['paper','page','border']]])for(const value of vs){const e=new Element();e.name=name;e.value=value;all.push(e);}
 all.push(...[dialog.bgNoneRadio,dialog.bgColorRadio,dialog.bgGradientRadio,dialog.bgPreserveRadio].map((e,i)=>Object.assign(e,{name:'page-border-bg',value:['none','solid','gradient','preserve'][i]})));
 dialog.dialog={querySelectorAll:selector=>{const name=selector.match(/name="([^"]+)"/)?.[1],value=selector.match(/value="([^"]+)"/)?.[1];return all.filter(e=>(!name||e.name===name)&&(!value||e.value===value)&&(!selector.includes(':checked')||e.checked));},querySelector(selector){return this.querySelectorAll(selector)[0]??null;}};
 activeRadios=all;dialog.headerInside??=all.find(e=>e.dataset.label==='머리말 포함');dialog.footerInside??=all.find(e=>e.dataset.label==='꼬리말 포함');dialog.populate();
 const choose=v=>{const input=all.find(e=>e.value===v&&e.dataset.label?.includes(v==='odd'?'홀수':v==='even'?'짝수':'양쪽'));input.checked=true;input.handlers.change?.();};
 return{dialog,calls,reads,all,values,choose,groups,apply:value=>{const radio=all.filter(e=>e.name.startsWith('page-border-apply')&&e.value===value).at(-1);radio.checked=true;radio.handlers.change?.();}};
}

test('page basis enables independent header/footer flags and minimal patches while old engines stay disabled',()=>{
 const f=fixture();assert.equal(f.dialog.headerInside.disabled,false);assert.equal(f.dialog.footerInside.disabled,false);f.dialog.headerInside.checked=true;assert.equal(f.dialog.onConfirm(),true);assert.equal(f.calls[0].headerInside,true);assert(!('footerInside'in f.calls[0]));assert(!('fillType'in f.calls[0]));assert(!('basis'in f.calls[0]));
 const old=fixture({inclusionSupported:false});assert.equal(old.dialog.headerInside.disabled,true);old.dialog.headerInside.checked=true;assert.equal(old.dialog.onConfirm(),false);assert.equal(old.calls.length,0);
});
test('paper basis preserves imported flags and changing to page permits inclusion',()=>{
 const f=fixture({basis:'paper'});Object.assign(f.values.both,{headerInside:true,footerInside:true});f.dialog.settings=structuredClone(f.values.both);f.dialog.populate();assert(f.dialog.headerInside.checked&&f.dialog.footerInside.checked);assert(f.dialog.headerInside.disabled&&f.dialog.footerInside.disabled);assert.equal(f.dialog.onConfirm(),true);assert.equal(f.calls.length,0);f.dialog.spacingInputs.Left.value='5';f.dialog.onConfirm();assert(!('headerInside'in f.calls[0]));assert(!('footerInside'in f.calls[0]));
 f.dialog.populate();const page=f.all.find(e=>e.name==='page-border-basis'&&e.value==='page');page.checked=true;f.dialog.basisPaper.checked=false;page.handlers.change();assert(!f.dialog.headerInside.disabled);f.dialog.headerInside.checked=false;f.dialog.onConfirm();assert.equal(f.calls[1].basis,'page');assert.equal(f.calls[1].headerInside,false);
});
test('unchanged confirm, cancel and variant selection preserve flags and avoid writes',()=>{
 const f=fixture();f.dialog.onConfirm();assert.equal(f.calls.length,0);f.dialog.headerInside.checked=true;f.dialog.hide();assert.equal(f.calls.length,0);f.dialog.populate();Object.assign(f.values.odd,{basis:'page',headerInside:true,footerInside:false,supportsHeaderFooterInclusion:true});f.choose('odd');assert(f.dialog.headerInside.checked);assert(!f.dialog.footerInside.checked);f.dialog.onConfirm();assert.equal(f.calls.length,0);
});
test('inclusion edits refuse live missing capability, changed document and changed source flags',()=>{
 for(const kind of ['capability','generation','flags']){const f=fixture();f.dialog.headerInside.checked=true;if(kind==='capability')f.values.both.supportsHeaderFooterInclusion=false;if(kind==='generation')f.dialog.wasm.documentGeneration=2;if(kind==='flags')f.values.both.footerInside=true;assert.equal(f.dialog.onConfirm(),false,kind);assert.equal(f.calls.length,0,kind);}
 const readonly=fixture({disabled:true});readonly.dialog.headerInside.checked=true;readonly.dialog.onConfirm();assert.equal(readonly.calls.length,0);
});
test('actual WASM dialog uses real snapshots and preserves body, geometry and both formats',{
 skip: !process.env.GEULGYEOL_PAGE_BORDER_HF_ENGINE,
},async()=>{
 const engine=path.resolve(process.env.GEULGYEOL_PAGE_BORDER_HF_ENGINE),{pathToFileURL}=require('node:url');
 const M=await import(pathToFileURL(path.join(engine,'rhwp.js')).href);M.initSync({module:fs.readFileSync(path.join(engine,'rhwp_bg.wasm'))});
 const command=load('engine/command.ts',['SnapshotCommand','NO_TEXT_MUTATION_EFFECTS'],{'./object-props':{setObjectProps(){throw Error('unrelated object path');}},'./input-edit-invalidation':{MAX_PAGE_LOCAL_TEXT_EDIT_CHARS:10000}});
 const {CommandHistory}=load('engine/history.ts',['CommandHistory'],{'./command':command});const history=new CommandHistory();
 const source=fs.readFileSync(path.join(root,'rhwp-studio/src/core/wasm-bridge.ts'),'utf8');
 function method(name){const at=source.indexOf(`  ${name}(`),end=source.indexOf('\n  }',at)+4;assert(at>=0&&end>at);return source.slice(at,end);}
 const bridgeSource=stripTypeScriptTypes(`class Bridge {doc;documentGeneration=1;constructor(d){this.doc=d;} ${['getPageBorderFill','setPageBorderFill','saveSnapshot','restoreSnapshot','discardSnapshot'].map(method).join('\n')}}`,{mode:'transform'});
 const Bridge=vm.runInNewContext(bridgeSource+';Bridge');const d=M.HwpDocument.createEmpty();let bridge;
 try{
  d.createBlankDocument();d.insertText(0,0,0,'Body🙂 unchanged');d.setPageBorderFill(0,JSON.stringify({pageVariant:'both',basis:'page',fillArea:'border',fillType:'solid',fillColor:'#c63412',borderTop:{type:1,width:1,color:'#775533'},borderBottom:{type:1,width:1,color:'#775533'}}));bridge=new Bridge(d);
  const f=fixture();f.dialog.wasm=bridge;f.dialog.settings=bridge.getPageBorderFill(0);assert.equal(f.dialog.settings.supportsHeaderFooterInclusion,true);f.dialog.populate();
  const position={sectionIndex:0,paragraphIndex:0,charOffset:0};f.dialog.services={getInputHandler:()=>({executeOperation:op=>history.execute(new command.SnapshotCommand(op.operationType,position,position,op.operation),bridge),getCursorPosition:()=>position})};
  const before=d.renderPageSvg(0),text=d.getPageTextLayout(0),caret=d.getCursorRect(0,0,2),count=d.pageCount(),info=JSON.parse(d.getPageInfo(0));
  f.dialog.headerInside.checked=true;f.dialog.footerInside.checked=true;assert.equal(f.dialog.onConfirm(),true);assert.equal(history.undoStack.length,1);const after=d.renderPageSvg(0);assert.notEqual(after,before);assert.equal(d.getPageTextLayout(0),text);assert.equal(d.getCursorRect(0,0,2),caret);assert.equal(d.pageCount(),count);
  const afterInfo=JSON.parse(d.getPageInfo(0));assert(Math.abs(info.pageBorderTop-afterInfo.pageBorderTop-info.headerArea.height)<0.2);assert(Math.abs(info.pageBorderBottom-afterInfo.pageBorderBottom-info.footerArea.height)<0.2);
  for(const bytes of [d.exportHwp(),d.exportHwpx()]){const reopened=new M.HwpDocument(bytes);try{assert.equal(reopened.renderPageSvg(0),after);const q=JSON.parse(reopened.getPageBorderFill(0));assert(q.headerInside&&q.footerInside);}finally{reopened.free();}}
  history.undo(bridge);assert.equal(d.renderPageSvg(0),before);history.redo(bridge);assert.equal(d.renderPageSvg(0),after);
  f.dialog.settings=bridge.getPageBorderFill(0);f.dialog.populate();f.dialog.onConfirm();assert.equal(history.undoStack.length,1,'untouched confirm adds no history');
 }finally{if(bridge)history.clear(bridge);d.free();}
});
