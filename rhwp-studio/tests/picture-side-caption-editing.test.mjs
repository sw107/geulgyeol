// Real current-source caption editor, geometry, history and WASM.
// Candidate-only: set GEULGYEOL_SIDE_CAPTION_ENGINE to the source-built SDK.
// Cursor painting/DOM and batch scheduling are adapters; no GUI is used.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {test} from 'node:test';import {stripTypeScriptTypes} from 'node:module';import {pathToFileURL} from 'node:url';
const repo=path.resolve(import.meta.dirname,'../..'),src=repo+'/rhwp-studio/src/';
const read=n=>fs.readFileSync(src+n,'utf8');
function load(source,imports={}){
 const s=stripTypeScriptTypes(source,{mode:'transform'}),names=[...s.matchAll(/\bexport (?:class|function|const|let) (\w+)/g)].map(m=>m[1]),bindings=[];
 for(const m of s.matchAll(/^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?/gm)){assert(m[2] in imports,m[2]);bindings.push(`const {${m[1].replace(/\bas\b/g,':')}}=imports[${JSON.stringify(m[2])}];`);}
 for(const m of s.matchAll(/^import\s+\*\s+as\s+(\w+)\s+from\s+['"]([^'"]+)['"];?/gm)){assert(m[2] in imports);bindings.push(`const ${m[1]}=imports[${JSON.stringify(m[2])}];`);}
 return new Function('imports',bindings.join('\n')+'\n'+s.replace(/^import[\s\S]*?;\s*$/gm,'').replace(/\bexport (?=class|function|const|let)/g,'')+`\nreturn {${names}};`)(imports);
}
function method(s,n){const a=s.indexOf(`  ${n}(`)>=0?s.indexOf(`  ${n}(`):s.indexOf(`  private ${n}(`),z=s.indexOf('\n  }\n',a);assert(a>=0&&z>a,n);return s.slice(a,z+4);}
const objects=load(read('engine/object-props.ts'),{'./equation-target':{}});
const commands=load(read('engine/command.ts'),{'./object-props':objects,'./input-edit-invalidation':{MAX_PAGE_LOCAL_TEXT_EDIT_CHARS:10000}});
const {CommandHistory}=load(read('engine/history.ts'),{'./command':commands});const toasts=[];
const caption=load(read('engine/input-handler-caption.ts'),{'./command':commands,'@/ui/toast':{showToast:x=>toasts.push(x)}});
const input=read('engine/input-handler.ts');
const {Handler}=load(`import * as commands from './command';import * as _captionText from './caption';import {showToast} from '@/ui/toast';
const {ApplyCharFormatCommand,SnapshotCommand,SubmodeSnapshotCommand,SubmodeSelectionSnapshotCommand,IMMEDIATE_TEXT_MUTATION_EFFECTS}=commands;
export class Handler {${['applyCharFormat','executeOperation','isOperationAllowedInEditMode','restoreSelectionAfterUndo','restoreSelectionAfterRedo','enterInlineEditing'].map(n=>method(input,n)).join('\n')}}`,{'./command':commands,'./caption':caption,'@/ui/toast':{showToast:x=>toasts.push(x)}});
const {Cursor}=load(`export class Cursor {${['selectPictureCaptionRange','moveToHit','moveToLineStart','moveToLineEnd','moveVertical','getLineInfoAtCursor','getLineInfoForOffset','getCursorRectOnVisualLine','isPreviousLineEnd','isInCell','isInTextBox'].map(n=>method(read('engine/cursor.ts'),n)).join('\n')}}`);
const bridge=read('core/wasm-bridge.ts');
const serializeStart=bridge.indexOf('function serializeParaMeta('),serializeEnd=bridge.indexOf('\n}',serializeStart)+2;
assert(serializeStart>=0&&serializeEnd>serializeStart);
const {Bridge}=load(`${bridge.slice(serializeStart,serializeEnd)}\nexport class Bridge {doc;documentGeneration=1;constructor(d){this.doc=d;}hasLoadedDocument(){return true;}assertDocumentWritable(){}runInBatch(fn){return fn();}
${['moveVertical','getLineInfoInCell','getCursorRectOnLine','hitTest','getCursorRectInCell','insertTextInCell','deleteRangeInCellByPath','splitParagraphInCell','setCharShapeIdInCell','getPictureProperties','getPictureCaptionEditInfo','getCellCharPropertiesAt','applyCharFormatInCell','saveSnapshot','restoreSnapshot','discardSnapshot','getParagraphLength','getCharPropertiesAt','getCharFormatRuns','applyCharFormat','setCharShapeId','getCellCharPropertiesAtByPath','getCellCharFormatRunsByPath','getCellParagraphLengthByPath','applyCharFormatInCellByPath','setCharShapeIdInCellByPath'].map(n=>method(bridge,n)).join('\n')}}`);
const pkg=process.env.GEULGYEOL_SIDE_CAPTION_ENGINE;const candidateOnly={skip:!pkg?'Set GEULGYEOL_SIDE_CAPTION_ENGINE':false};
const M=pkg?await import(pathToFileURL(fs.realpathSync(pkg+'/rhwp.js'))):null;if(M)M.initSync({module:fs.readFileSync(pkg+'/rhwp_bg.wasm')});
const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=','base64'));
const count=s=>[...s].length,compare=(a,b)=>(a.cellParaIndex??0)-(b.cellParaIndex??0)||a.charOffset-b.charOffset;
function fixture(direction='Left',alignment='Top'){
 const d=M.HwpDocument.createEmpty();d.createBlankDocument();d.insertText(0,0,0,'본문🙂 보존');d.splitParagraph(0,0,count('본문🙂 보존'));d.insertText(0,1,0,'이웃 본문');
 const r=JSON.parse(d.insertPicture(0,0,count('본문🙂 보존'),'[]',png,7200,3600,1,1,'png','서식 회귀 그림'));assert(r.ok);
 d.setPictureProperties(0,r.paraIdx,r.controlIdx,JSON.stringify({hasCaption:true,captionDirection:direction,captionVertAlign:alignment,captionWidth:2400,captionSpacing:300}));
 const text='기존😀\uF861 첫줄 repeated word repeated word';d.insertTextInCell(0,r.paraIdx,r.controlIdx,0,0,4,text);

 const w=new Bridge(d),history=new CommandHistory(),cursor=new Cursor(),h=new Handler(),snapshots=new Set(),events=[];
 const start={sectionIndex:0,paragraphIndex:0,charOffset:4,parentParaIndex:r.paraIdx,controlIndex:r.controlIdx,cellIndex:0,cellParaIndex:0,isTextBox:true},end={...start,charOffset:7};
 let pending={italic:false},dirty=false;const flags={header:false,note:false};
 Object.assign(cursor,{wasm:w,anchor:{...start},position:{...end},phase:null,
  isInHeaderFooter:()=>flags.header,isInFootnote:()=>flags.note,
  getPosition(){return {...this.position};},getRect:()=>null,resetPreferredX(){},updateRect(){},
  getSelection(){return this.anchor?{anchor:{...this.anchor},focus:{...this.position}}:null;},
  getSelectionOrdered(){if(!this.anchor)return null;return compare(this.anchor,this.position)<=0?{start:{...this.anchor},end:{...this.position}}:{start:{...this.position},end:{...this.anchor}};},
  blockSelectionPhase(){return this._blockSelectionMode?this._expandPhase:null;},
  moveTo(p){this.position={...p};this.anchor=null;},clearSelection(){this.anchor=null;this._blockSelectionMode=false;this._expandPhase=0;},
 });
 const save=w.saveSnapshot.bind(w),discard=w.discardSnapshot.bind(w);w.saveSnapshot=()=>{const id=save();snapshots.add(id);return id;};w.discardSnapshot=id=>{discard(id);assert(snapshots.delete(id));};
 Object.assign(h,{wasm:w,history,cursor,editMode:'normal',getSelectedCellBlock:()=>null,getPendingCharShape:()=>pending,
  getNonEmptySelection:()=>{const s=cursor.getSelectionOrdered();return s&&compare(s.start,s.end)!==0?s:null;},
  stagePendingCharShape:props=>{pending={...pending,...props};},
  prepareTextMutationBeforeCursor:()=>false,refreshAfterOperation(){dirty=true;events.push('refresh');},updateCaret(){},afterEdit(){dirty=true;events.push('preview');},focusTextarea(){events.push('focus');},
  eventBus:{emit(){}},caretLayoutReveal:{requestFor(){}},
  applyCharFormatInHeaderFooterSelection:()=>events.push('header'),getFootnoteCharFormatSelection:()=>null,stagePendingFootnoteCharShape:()=>events.push('note'),
 });
 const select=(a=start,b=end,phase=null)=>{assert(cursor.selectPictureCaptionRange(a,b,phase));};
 const data=()=>{d.exportHwp();const ps=JSON.parse(d.getPictureCaptionEditInfo(0,r.paraIdx,r.controlIdx)).paragraphs;
  // Compare document properties apart from the ephemeral source-state guard.
  const {pictureBorderTransparencyToken:_stateToken,...picture}=JSON.parse(d.getPictureProperties(0,r.paraIdx,r.controlIdx));return {
  hwp:Buffer.from(d.exportHwp()),hwpx:Buffer.from(d.exportHwpx()),body:d.getTextFileText(),picture,image:Buffer.from(d.getControlImageData(0,r.paraIdx,'[]',r.controlIdx)),
  caption:ps.map((p,i)=>({...p,chars:[...p.text].map((_,j)=>JSON.parse(d.getCellCharPropertiesAt(0,r.paraIdx,r.controlIdx,0,i,j)))}))};};
 return {d,w,h,history,cursor,r,start,end,select,data,snapshots,events,flags,pending:()=>structuredClone(pending),dirty:()=>dirty,
  undo(){const p=history.undo(w);cursor.moveTo(p);h.restoreSelectionAfterUndo(history.peekRedoTop());},
  redo(){const p=history.redo(w);cursor.moveTo(p);h.restoreSelectionAfterRedo(history.peekUndoTop());},
  close(){history.clear(w);assert.equal(snapshots.size,0);d.free();}};
}

const pos=(f,at,pi=0)=>({...f.start,charOffset:at,cellParaIndex:pi});
const info=f=>JSON.parse(f.d.getPictureCaptionEditInfo(0,f.r.paraIdx,f.r.controlIdx));
const svg=f=>f.d.renderPageSvg(0);
function geometry(f,d=f.d){
 const rows=[];const paragraphs=JSON.parse(d.getPictureCaptionEditInfo(0,f.r.paraIdx,f.r.controlIdx)).paragraphs;
 for(let pi=0;pi<paragraphs.length;pi++){
  const ps=paragraphs[pi],ys=new Set();
  for(let at=0;at<=count(ps.text);at++){
   const rect=JSON.parse(d.getCursorRectInCell(0,f.r.paraIdx,f.r.controlIdx,0,pi,at));
   assert(Number.isFinite(rect.x)&&Number.isFinite(rect.y)&&rect.height>0);ys.add(rect.y);
   if(at>=ps.editFrom&&at<count(ps.text)&&[...ps.text][at]!==' '){const hit=JSON.parse(d.hitTest(rect.pageIndex,rect.x+.01,rect.y+rect.height/2));assert.equal(hit.controlIndex,f.r.controlIdx,JSON.stringify({at,char:[...ps.text][at],rect,hit}));assert.equal(hit.cellParaIndex,pi);assert.equal(hit.charOffset,at,'caret/hit scalar offset');assert.equal(hit.isTextBox,true);assert.equal(hit.cellPath,undefined);}
  }
  const line=JSON.parse(d.getLineInfoInCell(0,f.r.paraIdx,f.r.controlIdx,0,pi,count(ps.text)));
  assert.equal(line.lineCount,ys.size,'navigation rows match actual caret projection');rows.push([...ys]);
 }
 return rows;
}
function reopens(f,expectedSvg){for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const d=new M.HwpDocument(bytes);try{assert.equal(d.renderPageSvg(0),expectedSvg);assert.deepEqual(JSON.parse(d.getPictureCaptionEditInfo(0,f.r.paraIdx,f.r.controlIdx)),info(f));geometry(f,d);}finally{d.free();}}}
for(const direction of ['Left','Right'])for(const alignment of ['Top','Center','Bottom'])test(`${direction}/${alignment} edits Unicode text with real caption handler, geometry, history and two formats`,candidateOnly,()=>{
 const f=fixture(direction,alignment);try{
  assert.equal(info(f).sideTextEditingSupported,true);const before=f.data(),beforeSvg=svg(f),prefix=info(f).paragraphs[0].text.slice(0,4);
  f.select(pos(f,4),pos(f,7));assert(caption.tryEdit.call(f.h,'replace','한글🙂'));
  const after=f.data(),afterSvg=svg(f);assert.equal(after.caption[0].text,prefix+'한글🙂'+before.caption[0].text.slice([...before.caption[0].text].slice(0,7).join('').length));
  assert.equal(f.history.undoStack.length,1);assert.deepEqual(after.body,before.body);assert.deepEqual(after.image,before.image);assert.deepEqual(after.picture,before.picture);assert.deepEqual(after.caption[0].chars.slice(0,4),before.caption[0].chars.slice(0,4));
  geometry(f);reopens(f,afterSvg);
  f.undo();assert.deepEqual(f.data(),before);assert.equal(svg(f),beforeSvg);f.redo();assert.deepEqual(f.data(),after);assert.equal(svg(f),afterSvg);geometry(f);
 }finally{f.close();}
});
test('side caption split, formatting and join retain number ownership and side width',candidateOnly,()=>{
 const f=fixture();try{
  const before=f.data();f.cursor.moveTo(pos(f,8));caption.tryEdit.call(f.h,'split','');
  assert.equal(info(f).paragraphs.length,2);assert.equal(info(f).paragraphs[0].editFrom,3);assert.equal(info(f).paragraphs[1].editFrom,0);
  f.select(pos(f,0,1),pos(f,2,1));f.h.applyCharFormat({bold:true,textColor:'#245678'});
  assert(JSON.parse(f.d.getCellCharPropertiesAt(0,f.r.paraIdx,f.r.controlIdx,0,1,0)).bold);
  f.cursor.moveTo(pos(f,0,1));caption.tryEdit.call(f.h,'backspace','');assert.equal(info(f).paragraphs.length,1);geometry(f);reopens(f,svg(f));
  f.undo();f.undo();f.undo();assert.deepEqual(f.data(),before);
 }finally{f.close();}
});
test('side composition previews commit once and undo preserves caption/body/image',candidateOnly,()=>{
 const f=fixture('Right','Bottom');try{
  f.cursor.moveTo(pos(f,8));const before=f.data();caption.beginComposition.call(f.h);caption.updateComposition.call(f.h,'ㅎ');caption.updateComposition.call(f.h,'한😀');assert.equal(f.history.undoStack.length,0);caption.finishComposition.call(f.h);
  assert.equal(f.history.undoStack.length,1);assert.equal(f.snapshots.size,1);const after=f.data();assert(after.caption[0].text.includes('한😀'));geometry(f);reopens(f,svg(f));f.undo();assert.deepEqual(f.data(),before);f.redo();assert.deepEqual(f.data(),after);
 }finally{f.close();}
});
test('protected number and collapsed deletion are no-ops preserving redo and snapshots',candidateOnly,()=>{
 const f=fixture();try{
  f.cursor.moveTo(pos(f,8));caption.tryEdit.call(f.h,'replace','X');f.undo();const redo=f.history.peekRedoTop(),before=f.data(),n=f.snapshots.size;
  f.cursor.moveTo(pos(f,info(f).paragraphs[0].editFrom));caption.tryEdit.call(f.h,'backspace','');caption.tryEdit.call(f.h,'delete','');assert.deepEqual(f.data(),before);assert.equal(f.history.peekRedoTop(),redo);assert.equal(f.snapshots.size,n);
  f.cursor.moveTo(pos(f,0));caption.tryEdit.call(f.h,'replace','bad');assert.deepEqual(f.data(),before);assert.equal(f.history.peekRedoTop(),redo);
 }finally{f.close();}
});
test('unsupported side editor context and missing old-engine side capability fail closed before text changes',candidateOnly,()=>{
 const f=fixture();try{
  const before=f.data(),read=f.w.getPictureCaptionEditInfo.bind(f.w);f.w.getPictureCaptionEditInfo=(...a)=>{const x=read(...a);delete x.sideTextEditingSupported;return x;};
  f.cursor.moveTo(pos(f,8));caption.tryEdit.call(f.h,'replace','bad');assert.deepEqual(f.data(),before);assert.equal(f.history.canUndo(),false);
  const original=f.cursor.getPosition();f.h.enterInlineEditing(0,f.r.paraIdx,f.r.controlIdx,8);assert.deepEqual(f.cursor.getPosition(),original);assert(!f.events.includes('focus'));
 }finally{f.close();}
});

test('actual side text mouse hit enters the existing caption edit route',candidateOnly,()=>{
 const f=fixture();try{
  const rect=f.w.getCursorRectInCell(0,f.r.paraIdx,f.r.controlIdx,0,0,6),hit=f.w.hitTest(rect.pageIndex,rect.x+.01,rect.y+rect.height/2);
  assert.equal(hit.isTextBox,true);assert.equal(hit.cellPath,undefined);assert.equal(hit.charOffset,6);
  f.cursor.moveToHit(hit);const before=f.data();caption.tryEdit.call(f.h,'replace','입력🙂');
  assert.equal(f.history.undoStack.length,1);assert.notEqual(f.data().caption[0].text,before.caption[0].text);f.undo();assert.deepEqual(f.data(),before);
 }finally{f.close();}
});

function navigationCursor(doc,f,at,pi=0){
 const c=new Cursor(),w=new Bridge(doc);Object.assign(c,{wasm:w,position:pos(f,at,pi),atLineEnd:false,preferredX:null,
  rect:w.getCursorRectInCell(0,f.r.paraIdx,f.r.controlIdx,0,pi,at),
  updateRect(){const p=this.position;this.rect=w.getCursorRectInCell(p.sectionIndex,p.parentParaIndex,p.controlIndex,p.cellIndex,p.cellParaIndex,p.charOffset);}});return c;
}
function visual(doc,f,line,end,pi=0){return JSON.parse(doc.getCursorRectOnLine(0,0,line,end,f.r.paraIdx,f.r.controlIdx,0,pi));}
test('actual Home End Up Down retain side caption row geometry and editing context after both formats',candidateOnly,()=>{
 const f=fixture();try{
  const text=info(f).paragraphs[0].text;
  let at,line;for(let i=5;i<count(text)-2;i++){const l=JSON.parse(f.d.getLineInfoInCell(0,f.r.paraIdx,f.r.controlIdx,0,0,i));if(l.lineIndex>=2&&l.lineIndex<l.lineCount-1&&i>l.charStart&&i<l.charEnd){at=i;line=l;break;}}
  assert(Number.isInteger(at));const start=visual(f.d,f,line.lineIndex,false),end=visual(f.d,f,line.lineIndex,true);assert(start.y>0&&end.y>0);
  for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const d=new M.HwpDocument(bytes);try{
   const c=navigationCursor(d,f,at);c.moveToLineStart();assert.equal(c.position.charOffset,line.charStart);assert.deepEqual(c.rect,start,'reopened Home uses rendered side row');
   c.moveToLineEnd();assert.equal(c.position.charOffset,line.charEnd);assert.deepEqual(c.rect,end);c.moveToLineEnd();assert.deepEqual(c.rect,end,'repeated End keeps affinity');
   for(const delta of [-1,1]){const c=navigationCursor(d,f,at);c.moveVertical(delta);const target=visual(f.d,f,line.lineIndex+delta,false);assert(Math.abs(c.rect.y-target.y)<1,'vertical movement stays on expected rendered row');assert.equal(c.position.controlIndex,f.r.controlIdx);assert.equal(c.position.isTextBox,true);assert.equal(c.position.cellPath,undefined);}
  }finally{d.free();}}
 }finally{f.close();}
});
test('actual vertical navigation crosses split side caption paragraphs after both formats',candidateOnly,()=>{
 const f=fixture('Right','Center');try{
  f.d.splitParagraphInCell(0,f.r.paraIdx,f.r.controlIdx,0,0,8);const first=info(f).paragraphs[0];assert.equal(info(f).paragraphs.length,2);
  for(const bytes of [f.d.exportHwp(),f.d.exportHwpx()]){const d=new M.HwpDocument(bytes);try{
   const down=navigationCursor(d,f,count(first.text));down.moveToLineEnd();down.moveVertical(1);assert.equal(down.position.controlIndex,f.r.controlIdx);assert.equal(down.position.cellParaIndex,1);assert.equal(down.position.isTextBox,true);
   const up=navigationCursor(d,f,0,1);up.moveVertical(-1);assert.equal(up.position.controlIndex,f.r.controlIdx);assert.equal(up.position.cellParaIndex,0);assert.equal(up.position.isTextBox,true);
  }finally{d.free();}}
 }finally{f.close();}
});
