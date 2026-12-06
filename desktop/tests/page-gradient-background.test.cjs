const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {pathToFileURL} = require('node:url');
const {stripTypeScriptTypes} = require('node:module');
const root = path.resolve(__dirname, '../..');

function load(relative, names, imports = {}, globals = {}) {
  const file = path.join(root, 'rhwp-studio/src', relative);
  if (!fs.existsSync(file)) return {};
  const source = stripTypeScriptTypes(fs.readFileSync(file, 'utf8'), {mode: 'transform'})
    .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g,
      (_, names, quote, target) => `const {${names}} = require(${JSON.stringify(target)});`)
    .replace(/\bexport\s+/g, '');
  return vm.runInNewContext(source + `\n({${names.join(',')}})`, {require: target => {
    assert(target in imports, target); return imports[target];
  }, ...globals});
}
function model() {
  const api = load('ui/page-background-model.ts', ['pageBackgroundForm', 'buildPageBackgroundPatch']);
  assert.equal(typeof api.pageBackgroundForm, 'function', 'page background value model exists');
  return api;
}
const base = {fillType: 'solid', fillColor: '#123456', patternColor: '#789abc', patternType: -1,
  supportsLinearGradient: true};
const linear = {gradientType: 1, angle: 90, centerX: 0, centerY: 0, blur: 100, stepCenter: 50,
  colors: ['#ff0000', '#0000ff'], positions: [], alpha: 0};

test('unchanged source backgrounds emit no fill patch, including unsupported imported fills', () => {
  const api = model();
  for (const settings of [base, {...base, fillType: 'none'}, {...base, fillType: 'image'},
    {...base, fillType: 'gradient', gradient: {...linear, gradientType: 2}},
    {...base, fillType: 'gradient', gradient: {...linear, colors: ['#ff0000', '#00ff00', '#0000ff']}}]) {
    const form = api.pageBackgroundForm(settings);
    assert.equal(Object.keys(api.buildPageBackgroundPatch(form, {...form}, true)).length, 0);
  }
});
test('two-color linear form maps color endpoints and direction into an explicit supported fill patch', () => {
  const api = model(), initial = api.pageBackgroundForm(base);
  const patch = api.buildPageBackgroundPatch(initial, {...initial, mode: 'gradient',
    gradientStart: '#ff0000', gradientEnd: '#0000ff', gradientAngle: '90'}, true);
  assert.equal(patch.fillType, 'gradient');
  assert.equal(JSON.stringify(patch.gradient), JSON.stringify(linear));
  assert(!('patternColor' in patch));
});
test('older engines and malformed linear gradients are rejected before document mutation', () => {
  const api = model(), initial = api.pageBackgroundForm(base);
  const form = {...initial, mode: 'gradient', gradientStart: '#ff0000', gradientEnd: '#0000ff', gradientAngle: '90'};
  assert.throws(() => api.buildPageBackgroundPatch(initial, form, false));
  for (const patch of [{gradientStart: 'red'}, {gradientEnd: '#ffffff00'}, {gradientAngle: '91'}]) {
    assert.throws(() => api.buildPageBackgroundPatch(initial, {...form, ...patch}, true));
  }
});
test('supported existing linear values reopen in authoring controls while nonstandard values stay preserved', () => {
  const api = model();
  const form = api.pageBackgroundForm({...base, fillType: 'gradient', gradient: linear});
  assert.equal(form.mode, 'gradient');
  assert.equal(form.gradientStart, '#ff0000'); assert.equal(form.gradientEnd, '#0000ff');
  assert.equal(form.gradientAngle, '90');
  for (const patch of [{gradientType: 2}, {angle: 45}, {blur: 20}, {alpha: 100}, {positions: [10, 90]}]) {
    assert.equal(api.pageBackgroundForm({...base, fillType: 'gradient', gradient: {...linear, ...patch}}).mode, 'preserve');
  }
});
test('solid, none and existing pattern authoring keep their previous values and fill semantics', () => {
  const api = model(), initial = api.pageBackgroundForm({...base, fillType: 'none'});
  const solid = api.buildPageBackgroundPatch(initial, {...initial, mode: 'solid', color: '#abcdef',
    patternColor: '#010203', patternType: '4'}, false);
  assert.equal(JSON.stringify(solid), JSON.stringify({fillType: 'solid', fillColor: '#abcdef', patternColor: '#010203', patternType: 4}));
  assert.equal(api.buildPageBackgroundPatch({...initial, mode: 'solid'}, initial, false).fillType, 'none');
});

test('background controls enable authoring only when the engine advertises the supported contract', () => {
  class Element {
    children = []; style = {}; dataset = {}; attributes = {}; handlers = {}; disabled = false;
    append(...children) {this.children.push(...children);}
    appendChild(child) {this.children.push(child); return child;}
    setAttribute(name, value) {this.attributes[name] = value;}
    addEventListener(name, callback) {this.handlers[name] = callback;}
  }
  const document = {createElement: () => new Element(), createTextNode: text => ({textContent: text})};
  const {PageBorderDialog} = load('ui/page-border-dialog.ts', ['PageBorderDialog'], {
    './dialog': {ModalDialog: class {}}, './dialog-apply': {}, './page-background-model': model(), './toast': {},
  }, {document});
  for (const supported of [true, false]) {
    const dialog = new PageBorderDialog({}, {}, 0);
    dialog.settings = {...base, supportsLinearGradient: supported}; dialog.buildBackgroundTab();
    assert.equal(dialog.bgGradientRadio.disabled, !supported);
    assert.equal(dialog.bgGradientAngle.children.find(option => option.value === '0').textContent, '세로');
    assert.equal(dialog.bgGradientAngle.children.find(option => option.value === '90').textContent, '가로');
    dialog.bgGradientRadio.checked = true;
    dialog.bgGradientRadio.handlers.change();
    for (const control of [dialog.bgGradientStart, dialog.bgGradientEnd, dialog.bgGradientAngle]) {
      assert.equal(control.disabled, !supported); assert(control.attributes['aria-label']);
    }
    dialog.bgGradientRadio.checked = false; dialog.bgNoneRadio.handlers.change();
    assert.equal(dialog.bgGradientStart.disabled, true);
  }
});

test('dialog confirms gradient through the existing single snapshot route and omits untouched source fill', () => {
  const api = model(), operations = [], applied = [];
  const {applyThroughRouter} = load('ui/dialog-apply.ts', ['applyThroughRouter']);
  const {PageBorderDialog} = load('ui/page-border-dialog.ts', ['PageBorderDialog'], {
    './dialog': {ModalDialog: class {}}, './dialog-apply': {applyThroughRouter},
    './page-background-model': api, './toast': {showToast() {}},
  });
  const dialog = new PageBorderDialog({}, {}, 0);
  const initial = api.pageBackgroundForm(base);
  const controls = {bgColorInput: {value: initial.color}, bgPatternColorInput: {value: initial.patternColor},
    bgPatternSelect: {value: initial.patternType}, bgGradientStart: {value: '#ff0000'}, bgGradientEnd: {value: '#0000ff'},
    bgGradientAngle: {value: '90'}};
  const settings = {...base, headerInside: false, footerInside: false, borderFillId: 2, borderLeft: {}, borderRight: {}, borderTop: {}, borderBottom: {}};
  let mode = 'gradient';
  Object.assign(dialog, controls, {settings, initialBackground: initial, basisPaper: {checked: true}, headerInside: {checked: false}, footerInside: {checked: false},
    spacingInputs: Object.fromEntries(['Left', 'Right', 'Top', 'Bottom'].map(side => [side, {value: '0'}])),
    borderEdits: {Left: {}, Right: {}, Top: {}, Bottom: {}}, borderNoneCheck: {checked: true}, fillAreaPaper: {checked: true},
    radioValue: (name, fallback) => name === 'page-border-bg' ? mode : fallback,
    wasm: {setPageBorderFill: (section, patch) => applied.push([section, patch])},
    services: {getInputHandler: () => ({executeOperation: operation => {operations.push(operation); operation.operation();}, getCursorPosition: () => ({sectionIndex: 0, paragraphIndex: 0, charOffset: 0})})},
  });
  assert.equal(dialog.onConfirm(), true);
  assert.equal(operations.length, 1); assert.equal(operations[0].kind, 'snapshot');
  assert.equal(operations[0].operationType, 'pageBorder');
  assert.equal(applied[0][1].fillType, 'gradient');
  assert.equal(JSON.stringify(applied[0][1].gradient), JSON.stringify(linear));
  mode = initial.mode;
  dialog.bgGradientStart.value = initial.gradientStart; dialog.bgGradientEnd.value = initial.gradientEnd;
  dialog.bgGradientAngle.value = initial.gradientAngle;
  dialog.onConfirm();
  assert(!('fillType' in applied[1][1]));
  assert.equal(applied[1][1].borderFillId, 2);
});

test('actual WASM linear page background supports query, SVG, snapshots, and HWP/HWPX reopen', {
  skip: !process.env.GEULGYEOL_PAGE_GRADIENT_ENGINE,
}, async () => {
  const engine = path.resolve(process.env.GEULGYEOL_PAGE_GRADIENT_ENGINE);
  const {initSync, HwpDocument} = await import(pathToFileURL(path.join(engine, 'rhwp.js')).href);
  initSync({module: fs.readFileSync(path.join(engine, 'rhwp_bg.wasm'))});
  const doc = HwpDocument.createEmpty();
  try {
    doc.createBlankDocument();
    assert.equal(JSON.parse(doc.getPageBorderFill(0)).supportsLinearGradient, true);
    const beforeSvg = doc.renderPageSvg(0), before = doc.saveSnapshot();
    doc.setPageBorderFill(0, JSON.stringify({fillType: 'gradient', gradient: linear, fillArea: 'paper'}));
    const queried = JSON.parse(doc.getPageBorderFill(0));
    assert.equal(queried.fillType, 'gradient'); assert.deepEqual(queried.gradient, linear);
    const afterSvg = doc.renderPageSvg(0), after = doc.saveSnapshot();
    assert.notEqual(afterSvg, beforeSvg); assert(afterSvg.includes('<linearGradient'));
    assert(afterSvg.includes('x1="0%" y1="0%" x2="100%" y2="0%"'), '90 degrees is horizontal in the existing renderer');
    const backgrounds = [];
    const visit = node => {
      if (node.type === 'pageBackground') backgrounds.push(node);
      for (const value of Object.values(node)) {
        if (value && typeof value === 'object') {
          if (Array.isArray(value)) value.forEach(visit); else visit(value);
        }
      }
    };
    visit(JSON.parse(doc.getPageLayerTree(0)));
    assert.deepEqual(backgrounds[0].gradient.colors, ['#ff0000', '#0000ff']);
    assert.equal(backgrounds[0].gradient.angle, 90);
    doc.restoreSnapshot(before); assert.equal(doc.renderPageSvg(0), beforeSvg);
    doc.restoreSnapshot(after); assert.equal(doc.renderPageSvg(0), afterSvg);
    for (const format of ['Hwp', 'Hwpx']) {
      const reopened = new HwpDocument(doc['export' + format]());
      try {
        const readback = JSON.parse(reopened.getPageBorderFill(0));
        assert.equal(readback.fillType, 'gradient'); assert.deepEqual(readback.gradient, linear);
        assert(reopened.renderPageSvg(0).includes('<linearGradient'));
        const {fillType, gradient, fillColor, patternColor, patternType, supportsLinearGradient, ...unchanged} = readback;
        const original = reopened.renderPageSvg(0);
        reopened.setPageBorderFill(0, JSON.stringify(unchanged));
        assert.deepEqual(JSON.parse(reopened.getPageBorderFill(0)).gradient, linear);
        assert.equal(reopened.renderPageSvg(0), original);
      } finally {reopened.free();}
    }
  } finally {doc.free();}
});
