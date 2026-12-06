const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {stripTypeScriptTypes} = require('node:module');
const root = path.resolve(__dirname, '../../rhwp-studio/src/ui');
const url = source => 'data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source, {mode: 'transform'})).toString('base64');
async function glowModel() {
  const file = path.join(root, 'picture-glow-model.ts');
  const m = fs.existsSync(file) ? await import(url(fs.readFileSync(file, 'utf8'))) : {};
  assert.equal(typeof m.buildPictureGlowPatch, 'function', 'production glow value model exists');
  return m;
}
const values = {editable: true, enabled: true, color: '#123456', transparency: '20', radiusPt: '6'};
const props = {pictureGlowSupported: true, glow: null};

test('glow authoring converts UI percent and points into the documented transparency/radius values', async () => {
  const m = await glowModel();
  assert.deepEqual(m.buildPictureGlowPatch(props, {...values, radiusPt: '6.5'}), {glow: {color: '#123456', transparency: 20, radius: 650}});
});
test('old engines and unsupported contexts emit no glow change', async () => {
  const m = await glowModel();
  for (const supported of [false, undefined]) assert.deepEqual(m.buildPictureGlowPatch({...props, pictureGlowSupported: supported}, values), {});
  assert.deepEqual(m.buildPictureGlowPatch(props, {...values, editable: false}), {});
});
test('unchanged enabled and removed glow values emit no patch', async () => {
  const m = await glowModel();
  assert.deepEqual(m.buildPictureGlowPatch({...props, glow: {color: '#123456', transparency: 20, radius: 600}}, values), {});
  assert.deepEqual(m.buildPictureGlowPatch(props, {...values, enabled: false}), {});
});
test('removal affects only glow and reopening uses real existing values', async () => {
  const m = await glowModel();
  const p = {...props, glow: {color: '#245678', transparency: 35, radius: 450}};
  assert.deepEqual(m.pictureGlowForm(p, true), {editable: true, enabled: true, color: '#245678', transparency: '35', radiusPt: '4.5'});
  assert.deepEqual(m.buildPictureGlowPatch(p, {...values, enabled: false}), {glow: null});
});
test('invalid authoring values fail before mutation instead of becoming a different effect', async () => {
  const m = await glowModel();
  for (const patch of [{color: 'yellow'}, {transparency: '-1'}, {transparency: '101'}, {transparency: 'NaN'}, {radiusPt: '0'}, {radiusPt: '31'}, {radiusPt: 'Infinity'}]) {
    assert.throws(() => m.buildPictureGlowPatch(props, {...values, ...patch}));
  }
});
async function propertyModel() {
  const glow = fs.existsSync(path.join(root, 'picture-glow-model.ts')) ? url(fs.readFileSync(path.join(root, 'picture-glow-model.ts'), 'utf8')) : url('export function buildPictureGlowPatch(){throw Error("not implemented");}');
  const color = url(fs.readFileSync(path.join(root, 'color-ref.ts'), 'utf8'));
  const source = fs.readFileSync(path.join(root, 'picture-props-apply-model.ts'), 'utf8')
    .replace(/from ['"]\.\/color-ref(?:\.ts)?['"]/g, `from '${color}'`)
    .replace(/from ['"]\.\/picture-glow-model(?:\.ts)?['"]/g, `from '${glow}'`);
  return import(url(source));
}
function propertyFixture(hasCaption = false) {
  const p = {...props, width: 7200, height: 3600, sizeProtect: false, treatAsChar: false,
    textWrap: 'Square', horzRelTo: 'Paper', horzAlign: 'Left', horzOffset: 0,
    vertRelTo: 'Paper', vertAlign: 'Top', vertOffset: 0, restrictInPage: true,
    allowOverlap: false, description: 'preserve', hasCaption, captionDirection: 'Bottom',
    captionVertAlign: 'Center', captionWidth: 9933, captionSpacing: 432, captionIncludeMargin: true};
  const mm = n => (n * 25.4 / 7200).toFixed(2);
  const f = {common: {...p, width: mm(p.width), height: mm(p.height), horzOffset: '0', vertOffset: '0'},
    transform: {}, outerMargin: {}, caption: {present: true, activeIndex: hasCaption ? 7 : 4,
      size: mm(p.captionWidth), gap: mm(p.captionSpacing), includeMargin: p.captionIncludeMargin},
    line: {}, shapeTextBox: {}, shapeCorner: {}, shapeFill: {}, shapeShadow: {}, image: {}, glow: {...values, enabled: false}};
  return {p, f};
}
for (const hasCaption of [false, true]) test(`unchanged real picture property form preserves caption attributes and history no-op (${hasCaption})`, async () => {
  const m = await propertyModel(), {p, f} = propertyFixture(hasCaption);
  assert.deepEqual(m.buildPicturePropsPatch('image', p, null, f), {});
});
test('glow-only real property patch does not restyle caption, round dimensions, or change image properties', async () => {
  const m = await propertyModel(), {p, f} = propertyFixture(true); f.glow = values;
  assert.deepEqual(m.buildPicturePropsPatch('image', p, null, f), {glow: {color: '#123456', transparency: 20, radius: 600}});
});
test('point values normalize floating point noise while retaining exact HU and no-op', async () => {
  const m=await glowModel();
  for (const [radiusPt,radius] of [['1.1',110],['1.13',113]]) {
    const form={...values,radiusPt};
    assert.deepEqual(m.buildPictureGlowPatch(props,form),{glow:{color:'#123456',transparency:20,radius}});
    assert.deepEqual(m.buildPictureGlowPatch({...props,glow:{color:'#123456',transparency:20,radius}},form),{});
  }
  assert.throws(()=>m.buildPictureGlowPatch(props,{...values,radiusPt:'1.131'}));
});
