const {test}=require('node:test'),assert=require('node:assert/strict');const fs=require('node:fs'),path=require('node:path');const {pathToFileURL}=require('node:url'),{stripTypeScriptTypes}=require('node:module');
const repo=path.resolve(__dirname,'../..'),model=import(pathToFileURL(repo+'/rhwp-studio/src/ui/picture-props-apply-model.ts'));
const common={sizeProtect:true,treatAsChar:false,restrictInPage:true,allowOverlap:false};
function props(){return {...common,tbTextDirection:0,tbVerticalWritingSupported:true,shadowTransparencySupported:false,arcOutlineTypeSupported:false,
 tbMarginLeft:87,tbMarginTop:87,tbMarginRight:87,tbMarginBottom:87,tbVerticalAlign:'Top',
 borderColor:0x80563412,borderWidth:33,lineType:1,lineEndShape:1,arrowStart:0,arrowEnd:0,arrowStartSize:4,arrowEndSize:4,
 fillType:'solid',fillBgColor:0xffffff,fillPatColor:0,fillPatType:-1,fillAlpha:1,
 shadowType:1,shadowColor:0x80563412,shadowOffsetX:87,shadowOffsetY:-631,shadowAlpha:1};}
function form(){return {common:{...common},transform:{},outerMargin:{},caption:{present:false},
 line:{color:'#123456',width:'0.12',type:'1',end:'1',arrowStart:'0',arrowEnd:'0',arrowStartSize:'4',arrowEndSize:'4'},
 shapeTextBox:{marginLeft:'0.31',marginTop:'0.31',marginRight:'0.31',marginBottom:'0.31',verticalAlign:'Top',writingDirection:2,writingDirectionEditable:true},shapeCorner:{customChecked:false,activeIndex:0},
 shapeFill:{solidChecked:true,gradientChecked:false,solidColors:{face:'#ffffff',pattern:'#000000'},patternType:'0',transparency:'0'},
 shapeShadow:{present:true,activeIndex:1,color:'#123456',offsetX:'0.3',offsetY:'-2.2',transparency:'0',transparencyEditable:false},arcOutline:{present:true,activeIndex:-1,editable:false},image:{effectControlsPresent:false}};}
test('textbox direction-only complete form preserves retained raw margins/colorflags/alpha',async()=>{
 const {buildPicturePropsPatch}=await model;assert.deepEqual(buildPicturePropsPatch('shape',common,props(),form()),{tbTextDirection:2});
});
test('production caret geometry shows a horizontal bar only for explicit vertical textbox metadata',()=>{
 let source=stripTypeScriptTypes(fs.readFileSync(repo+'/rhwp-studio/src/engine/caret-renderer.ts','utf8'),{mode:'transform'}).replace(/^import.*;$/gm,'').replace('export class','class');
 const CaretRenderer=new Function(source+'\nreturn CaretRenderer;')(),p=Object.create(CaretRenderer.prototype);
 p.caretEl={style:{width:'2px'}};p.container={querySelector:()=>null};p.virtualScroll={getPageLeft:()=>20,getPageOffset:()=>30};p.currentRect={pageIndex:0,x:100,y:120,height:13,width:13,writingMode:'vertical-rl'};
 p.updatePosition(2);assert.equal(p.caretEl.style.width,'26px');assert.equal(p.caretEl.style.height,'2px');assert.equal(p.caretEl.style.left,'220px');assert.equal(p.caretEl.style.top,'270px');
 p.currentRect={pageIndex:0,x:100,y:120,height:20};p.updatePosition(2);assert.equal(p.caretEl.style.width,'2px');assert.equal(p.caretEl.style.height,'40px');
});
test('unchanged effective direction preserves displayed precision and old SDK/live-disabled forms cannot emit a direction edit',async()=>{const {buildPicturePropsPatch}=await model;const p=props();p.tbTextDirection=2;assert.deepEqual(buildPicturePropsPatch('shape',common,p,form()),{});for(const marker of [false,undefined]){const q=props();q.tbVerticalWritingSupported=marker;assert.equal('tbTextDirection' in buildPicturePropsPatch('shape',common,q,form()),false);}const f=form();f.shapeTextBox.writingDirectionEditable=false;assert.equal('tbTextDirection' in buildPicturePropsPatch('shape',common,props(),f),false);});
test('invalid direction values reject before any native operation',async()=>{const {buildPicturePropsPatch}=await model;for(const direction of [-1,3,1.5,NaN,Infinity]){const f=form();f.shapeTextBox.writingDirection=direction;assert.throws(()=>buildPicturePropsPatch('shape',common,props(),f));}});
