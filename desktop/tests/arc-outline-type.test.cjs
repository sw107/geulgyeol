const {test}=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const model=import(pathToFileURL(path.resolve(__dirname,'../../rhwp-studio/src/ui/picture-props-apply-model.ts')));
const common={sizeProtect:true,treatAsChar:false,restrictInPage:true,allowOverlap:false};
function current(){return {...common,arcType:0,arcOutlineTypeSupported:true,shadowTransparencySupported:false,
 borderColor:0x80563412,borderWidth:33,lineType:1,lineEndShape:1,arrowStart:0,arrowEnd:0,arrowStartSize:4,arrowEndSize:4,
 fillType:'solid',fillBgColor:0xffffff,fillPatColor:0,fillPatType:-1,fillAlpha:1,
 shadowType:1,shadowColor:0x80563412,shadowOffsetX:87,shadowOffsetY:-631,shadowAlpha:1};}
function form(){return {common:{...common},transform:{},outerMargin:{},caption:{present:false},
 line:{color:'#123456',width:'0.12',type:'1',end:'1',arrowStart:'0',arrowEnd:'0',arrowStartSize:'4',arrowEndSize:'4'},
 shapeTextBox:{},shapeCorner:{customChecked:false,activeIndex:0},
 shapeFill:{solidChecked:true,gradientChecked:false,solidColors:{face:'#ffffff',pattern:'#000000'},patternType:'0',transparency:'0'},
 shapeShadow:{present:true,activeIndex:1,color:'#123456',offsetX:'0.3',offsetY:'-2.2',transparency:'0',transparencyEditable:false},
 arcOutline:{present:true,activeIndex:1,editable:true},image:{effectControlsPresent:false}};}
test('eligible Arc closure edit preserves all unchanged displayed style fields',async()=>{
 const {buildPicturePropsPatch}=await model;
 assert.deepEqual(buildPicturePropsPatch('shape',common,current(),form()),{arcType:1});
});
test('unchanged closure creates no patch and explicit closure values remain0/1/2',async()=>{
 const {buildPicturePropsPatch}=await model;
 for(const kind of [0,1,2]){const p=current();p.arcType=kind;const f=form();f.arcOutline.activeIndex=kind;assert.deepEqual(buildPicturePropsPatch('shape',common,p,f),{});}
});
test('old SDK and unsupported context cannot emit a closure edit',async()=>{
 const {buildPicturePropsPatch}=await model;
 for(const cap of [false,undefined]){const p=current();p.arcOutlineTypeSupported=cap;assert.equal('arcType' in buildPicturePropsPatch('shape',common,p,form()),false);}
 const f=form();f.arcOutline.editable=false;assert.equal('arcType' in buildPicturePropsPatch('shape',common,current(),f),false);
});
test('an invalid closure selection rejects before apply',async()=>{
 const {buildPicturePropsPatch}=await model;
 for(const kind of [-1,3,1.5,NaN,Infinity]){const f=form();f.arcOutline.activeIndex=kind;assert.throws(()=>buildPicturePropsPatch('shape',common,current(),f));}
});
