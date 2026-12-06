const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const model = import(pathToFileURL(path.resolve(__dirname, '../../rhwp-studio/src/ui/picture-props-apply-model.ts')));
const props = {sizeProtect: true, treatAsChar: false, restrictInPage: true, allowOverlap: false};
function shape(alpha = 1) { return {...props, shadowTransparencySupported: true,
  shadowType: 1, shadowColor: 0x80563412, shadowOffsetX: 87, shadowOffsetY: -631, shadowAlpha: alpha}; }
function form() { return {
  common: {...props}, transform: {}, outerMargin: {}, caption: {present: false}, line: {},
  shapeTextBox: {}, shapeCorner: {customChecked: false, activeIndex: 0}, shapeFill: {},
  shapeShadow: {present: true, activeIndex: 1, color: '#123456', offsetX: '0.3', offsetY: '-2.2', transparency: '0', transparencyEditable: true},
  image: {effectControlsPresent: false},
}; }

test('unchanged displayed percent preserves the original alpha byte, color flags and exact HU offsets', async () => {
  const {buildPicturePropsPatch} = await model;
  for (const [alpha, shown] of [[0, '0'], [1, '0'], [127, '50'], [128, '50'], [254, '100'], [255, '100']]) {
    const input = form(); input.shapeShadow.transparency = shown;
    assert.deepEqual(buildPicturePropsPatch('shape', props, shape(alpha), input), {});
  }
});

test('an explicit transparency edit changes only alpha', async () => {
  const {buildPicturePropsPatch} = await model;
  for (const [shown, want] of [['1', 3], ['50', 128], ['100', 255]]) {
    const input = form(); input.shapeShadow.transparency = shown;
    assert.deepEqual(buildPicturePropsPatch('shape', props, shape(), input), {shadowAlpha: want});
  }
});

test('the real unopened fill transparency control does not create history or normalize a retained byte during a shadow edit', async () => {
  const {buildPicturePropsPatch} = await model;
  const current = {...shape(), fillType: 'solid', fillAlpha: 1};
  const input = form(); input.shapeFill = {solidChecked: true, transparency: '0'};
  assert.deepEqual(buildPicturePropsPatch('shape', props, current, input), {});
  input.shapeShadow.transparency = '50';
  assert.deepEqual(buildPicturePropsPatch('shape', props, current, input), {shadowAlpha:128});
});

test('complete shape controls preserve an unchanged flagged border while editing only shadow alpha', async () => {
  const {buildPicturePropsPatch} = await model;
  const current = {...shape(), borderColor: 0x80563412, borderWidth: 33, lineType: 1, lineEndShape: 1,
    arrowStart: 0, arrowEnd: 0, arrowStartSize: 4, arrowEndSize: 4, roundRate: 0,
    fillType: 'solid', fillBgColor: 0xffffff, fillPatColor: 0, fillPatType: -1, fillAlpha: 1};
  const input = form();
  input.line = {color:'#123456',width:'0.12',type:'1',end:'1',arrowStart:'0',arrowEnd:'0',arrowStartSize:'4',arrowEndSize:'4'};
  input.shapeFill = {solidChecked:true,gradientChecked:false,solidColors:{face:'#ffffff',pattern:'#000000'},patternType:'0',transparency:'0'};
  assert.deepEqual(buildPicturePropsPatch('shape',props,current,input),{});
  input.shapeShadow.transparency='50';
  assert.deepEqual(buildPicturePropsPatch('shape',props,current,input),{shadowAlpha:128});
});

test('old SDK and unsupported live contexts emit no alpha change', async () => {
  const {buildPicturePropsPatch} = await model;
  for (const supported of [false, undefined]) {
    const input = form(); input.shapeShadow.transparency = '50';
    const current = shape(); current.shadowTransparencySupported = supported;
    assert.deepEqual(buildPicturePropsPatch('shape', props, current, input), {});
  }
  const input = form(); input.shapeShadow.transparency = '50'; input.shapeShadow.transparencyEditable = false;
  assert.deepEqual(buildPicturePropsPatch('shape', props, shape(), input), {});
});

test('invalid percent values are rejected before a patch can be applied', async () => {
  const {buildPicturePropsPatch} = await model;
  for (const raw of ['', ' ', '-1', '101', '1.5', 'Infinity', 'NaN', '50junk']) {
    const input = form(); input.shapeShadow.transparency = raw;
    assert.throws(() => buildPicturePropsPatch('shape', props, shape(), input));
  }
});
