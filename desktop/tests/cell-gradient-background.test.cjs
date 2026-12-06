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
      (_, bindings, quote, target) => `const {${bindings}} = require(${JSON.stringify(target)});`)
    .replace(/\bexport\s+/g, '');
  return vm.runInNewContext(source + `\n({${names.join(',')}})`, {require: target => {
    assert(target in imports, target); return imports[target];
  }, ...globals});
}
const page = () => load('ui/page-background-model.ts', ['pageBackgroundForm', 'buildPageBackgroundPatch']);
function api(globals) {
  const result = load('ui/cell-gradient-background.ts', ['CellGradientControls', 'cellGradientAllowed', 'runCellGradientTransaction'], {
    './page-background-model': page(),
  }, globals);
  assert.equal(typeof result.cellGradientAllowed, 'function', 'cell gradient authoring model exists');
  return result;
}
const linear = {gradientType: 1, angle: 0, centerX: 0, centerY: 0, blur: 100, stepCenter: 50,
  colors: ['#ff0000', '#0000ff'], positions: [], alpha: 0};
const target = {sec: 0, ppi: 1, ci: 0};
function context() {
  const state = {isEditable: true, isFormMode: false, inNestedTable: false, hasMultiCellSelection: false, inTableObjectSelection: false};
  const input = {canEditRootTableBackground: () => true, isInBodyTableCell: () => true,
    getSelectedTableRef: () => ({...target})};
  return {state, input, services: {getContext: () => state, getInputHandler: () => input}};
}

test('new cell capability and live root context are both required for single-cell authoring', () => {
  const {cellGradientAllowed} = api(); const f = context();
  const settings = {supportsCellLinearGradient: true};
  const scope = {kind: 'cell', target, applyMode: 'each', hasSelectionRange: false, scope: 'selected'};
  assert.equal(cellGradientAllowed(f.services, settings, scope, true), true);
  assert.equal(cellGradientAllowed(f.services, {}, scope, true), false);
  assert.equal(cellGradientAllowed(f.services, settings, scope, false), false);
  for (const patch of [{isEditable: false}, {isFormMode: true}, {inNestedTable: true}, {hasMultiCellSelection: true}]) {
    Object.assign(f.state, patch); assert.equal(cellGradientAllowed(f.services, settings, scope, true), false);
    Object.assign(f.state, {isEditable: true, isFormMode: false, inNestedTable: false, hasMultiCellSelection: false});
  }
  for (const patch of [{applyMode: 'asOne'}, {hasSelectionRange: true}, {scope: 'all'}]) {
    assert.equal(cellGradientAllowed(f.services, settings, {...scope, ...patch}, true), false);
  }
  f.input.canEditRootTableBackground = () => false;
  assert.equal(cellGradientAllowed(f.services, settings, scope, true), false);
});
test('whole-table authoring requires a matching live root table object reference', () => {
  const {cellGradientAllowed} = api(), f = context(); f.state.inTableObjectSelection = true;
  const scope = {kind: 'table', target}; const settings = {supportsCellLinearGradient: true};
  assert.equal(cellGradientAllowed(f.services, settings, scope, true), true);
  f.input.getSelectedTableRef = () => ({...target, ci: 8});
  assert.equal(cellGradientAllowed(f.services, settings, scope, true), false);
  f.input.getSelectedTableRef = () => ({...target, cellPath: [{}, {}]});
  assert.equal(cellGradientAllowed(f.services, settings, scope, true), false);
});
test('input handler root-background guard rejects composing, nested, note, header, textbox, caption and form contexts', () => {
  const source = fs.readFileSync(path.join(root, 'rhwp-studio/src/engine/input-handler.ts'), 'utf8');
  const start = source.indexOf('  canEditRootTableBackground():');
  assert(start >= 0, 'root background context query exists');
  const end = source.indexOf('  /** 셀 선택 모드인가?', start);
  const Subject = vm.runInNewContext(stripTypeScriptTypes('class Subject {' + source.slice(start, end) + '}\nSubject', {mode: 'transform'}));
  const input = Object.assign(Object.create(Subject.prototype), {isComposing: false, editMode: 'normal', isPictureCaptionEditing: () => false,
    cursor: {isInHeaderFooter: () => false, isInFootnote: () => false, isInTextBox: () => false, nestingDepth: () => 1}});
  assert.equal(input.canEditRootTableBackground(), true);
  for (const name of ['isInHeaderFooter', 'isInFootnote', 'isInTextBox']) {
    input.cursor[name] = () => true; assert.equal(input.canEditRootTableBackground(), false); input.cursor[name] = () => false;
  }
  input.cursor.nestingDepth = () => 2; assert.equal(input.canEditRootTableBackground(), false);
  input.cursor.nestingDepth = () => 0; assert.equal(input.canEditRootTableBackground(), true);
  input.isComposing = true; assert.equal(input.canEditRootTableBackground(), false); input.isComposing = false;
  input.editMode = 'form'; assert.equal(input.canEditRootTableBackground(), false); input.editMode = 'normal';
  input.isPictureCaptionEditing = () => true; assert.equal(input.canEditRootTableBackground(), false);
});

function controlsFixture() {
  class Element {
    children = []; style = {}; attributes = {}; handlers = {}; disabled = false; checked = false; value = '';
    append(...children) {this.children.push(...children);}
    appendChild(child) {this.children.push(child); return child;}
    setAttribute(name, value) {this.attributes[name] = value;}
    addEventListener(name, handler) {this.handlers[name] = handler;}
  }
  const document = {createElement: () => new Element(), createTextNode: text => ({textContent: text})};
  const controls = Object.fromEntries(['none', 'solid', 'color', 'patternColor', 'patternType'].map(key => [key, new Element()]));
  controls.none.name = controls.solid.name = 'cellBg';
  const {CellGradientControls} = api({document});
  const editor = new CellGradientControls(controls, () => {});
  const choose = radio => {
    for (const option of [controls.none, controls.solid, editor.radio, editor.preserve]) option.checked = option === radio;
    radio.handlers.change?.();
  };
  return {editor, controls, choose};
}
test('two-color controls emit only the gradient patch and keep noneditable brushes on an unchanged form', () => {
  const f = controlsFixture();
  for (const props of [{fillType: 'image'}, {fillType: 'gradient', gradient: {...linear, gradientType: 2}}]) {
    f.editor.populate(props, false);
    assert.equal(f.editor.mode, 'preserve'); assert.equal(Object.keys(f.editor.patch(false)).length, 0);
    f.choose(f.controls.none); assert.equal(f.editor.patch(false).fillType, 'none');
  }
  f.editor.populate({fillType: 'none'}, true); f.choose(f.editor.radio);
  f.editor.start.value = '#ff0000'; f.editor.end.value = '#0000ff'; f.editor.direction.value = '0';
  const patch = f.editor.patch(true);
  assert.equal(patch.fillType, 'gradient'); assert.equal(JSON.stringify(patch.gradient), JSON.stringify(linear));
  assert(!('borderLeft' in patch));
  assert.equal(f.editor.preview, 'linear-gradient(to bottom, #ff0000, #0000ff)');
  f.editor.setAllowed(false); assert(f.editor.radio.disabled && f.editor.start.disabled);
  assert.throws(() => f.editor.patch(false));
});
test('temporary checkpoint restores a completed first step if the second step fails', () => {
  const {runCellGradientTransaction} = api();
  let value = 'original', saved; const discarded = [];
  const wasm = {saveSnapshot() {saved = value; return 7;}, restoreSnapshot(id) {assert.equal(id, 7); value = saved;}, discardSnapshot: id => discarded.push(id)};
  assert.throws(() => runCellGradientTransaction(wasm, () => {value = 'edited';}, () => {throw Error('second step failed');}), /second step failed/);
  assert.equal(value, 'original'); assert.deepEqual(discarded, [7]);
});

function bridgeSubject() {
  const source = fs.readFileSync(path.join(root, 'rhwp-studio/src/core/wasm-bridge.ts'), 'utf8');
  const start = source.indexOf('  hasCellLinearGradientSupport():');
  assert(start >= 0, 'bridge checks callable dedicated API support');
  const end = source.indexOf('  getCellProperties(', start);
  return vm.runInNewContext(stripTypeScriptTypes('class Bridge {' + source.slice(start, end) + '}\nBridge', {mode: 'transform'}));
}
test('a claimed capability with missing dedicated SDK methods refuses authoring before any SDK call', () => {
  const Subject = bridgeSubject(), bridge = new Subject(); let mutations = 0;
  bridge.doc = {setCellLinearGradient: undefined, setTableLinearGradient: () => {mutations++; return '{"ok":true}';}};
  assert.equal(bridge.hasCellLinearGradientSupport(), false);
  assert.throws(() => bridge.setCellLinearGradient(0, 1, 0, 0, linear));
  assert.equal(mutations, 0);
});

test('single-cell gradient Confirm uses one snapshot and elides unchanged general border/fill setters', () => {
  const f = controlsFixture(), live = context(), calls = [], operations = [], legacy = [];
  const border = {type: 1, width: 0, color: '#000000'};
  const props = {fillType: 'none', fillColor: '#ffffff', patternColor: '#000000', patternType: 0,
    supportsCellLinearGradient: true, borderFillId: 1, borderLeft: border, borderRight: border, borderTop: border, borderBottom: border,
    diagonalLine: 0, diagonalSlash: 0, diagonalBackSlash: 0, diagonalWidth: 0, diagonalColor: '#000000', centerLine: 'NONE'};
  f.editor.populate(props, true); f.choose(f.editor.radio);
  f.editor.start.value = '#ff0000'; f.editor.end.value = '#0000ff'; f.editor.direction.value = '0';
  const routes = load('ui/dialog-apply.ts', ['applyThroughRouter', 'applyCommandThroughRouter']);
  const {CellBorderBgDialog} = load('ui/cell-border-bg-dialog.ts', ['CellBorderBgDialog'], {
    './border-immediate-preview': load('ui/border-immediate-preview.ts', ['applyImmediateBorderStyle', 'syncBorderPreviewButtons']),
    './dialog': {ModalDialog: class {}}, './dialog-apply': routes,
    '@/engine/command': {SetCellBorderFillCommand: class {constructor(sec, pi, ci, target, patch) {this.patch = patch;}}},
    './cell-gradient-background': api(), './toast': {showToast() {}},
  });
  const dialog = new CellBorderBgDialog({}, {}, target, 0);
  const wasm = {documentGeneration: 1, hasCellLinearGradientSupport: () => true,
    getCellOwnProperties: () => props, saveSnapshot: () => 7, restoreSnapshot() {}, discardSnapshot() {},
    setCellLinearGradient: (sec, pi, ci, cell, gradient) => calls.push({sec, pi, ci, cell, gradient}),
    setCellProperties: () => {throw Error('unchanged general setter must not run');}};
  Object.assign(live.input, {getCursorPosition: () => ({sectionIndex: 0, paragraphIndex: 1, charOffset: 0}),
    executeOperation: operation => {operations.push(operation.kind); if (operation.kind === 'snapshot') operation.operation(); else legacy.push(operation.command.patch);}});
  const scope = [{checked: true, value: 'selected'}];
  Object.assign(dialog, {wasm, services: live.services, cellProps: props, bgGradient: f.editor, gradientGeneration: 1,
    bgColorRadio: f.controls.solid, bgNoneRadio: f.controls.none, bgColorPicker: f.controls.color,
    bgPatternColorPicker: f.controls.patternColor, bgPatternTypeSelect: f.controls.patternType,
    borderEdits: [border, border, border, border], normalizeDiagonalExclusive() {}, diagLineTypeSelect: {value: '0'},
    diagWidthSelect: {value: '0'}, diagColorInput: {value: '#000000'}, diagSlashBits: 0, diagBackSlashBits: 0, diagCenterLine: 'NONE',
    activeTabId: 'background', bgScopeRadios: scope, borderScopeRadios: scope, diagScopeRadios: scope,
  });
  dialog.onConfirm();
  assert.equal(calls.length, 1); assert.equal(JSON.stringify(calls[0].gradient), JSON.stringify(linear));
  assert.deepEqual(operations, ['snapshot']);
  wasm.hasCellLinearGradientSupport = () => false;
  dialog.onConfirm(); assert.equal(calls.length, 1); assert.equal(operations.length, 1);
  // An imported brush may retain a diagonal width outside the select's list.
  // Its untouched empty display must not become an implicit native edit.
  props.fillType = 'gradient'; props.gradient = {...linear, gradientType: 2}; props.diagonalWidth = 31;
  f.editor.populate(props, false); dialog.diagWidthSelect.value = '';
  dialog.initialDiagonalForm = '["0","","#000000",0,0,"NONE"]';
  dialog.onConfirm(); assert.equal(operations.length, 1);
  for (const fillType of ['none', 'solid']) {
    props.fillType = fillType; delete props.gradient; props.diagonalWidth = 0; dialog.diagWidthSelect.value = '0';
    f.editor.populate(props, false); dialog.onConfirm();
    assert.equal(legacy.at(-1).fillType, fillType);
    assert.equal(operations.at(-1), 'command');
  }
  assert.equal(calls.length, 1);
});

test('whole-table gradient Confirm preserves untouched rounded offsets but includes an explicitly edited offset', () => {
  const f = controlsFixture(), live = context(), general = [], gradients = [];
  live.state.inTableObjectSelection = true;
  const routes = load('ui/dialog-apply.ts', ['applyThroughRouter']);
  const {TableCellPropsDialog} = load('ui/table-cell-props-dialog.ts', ['TableCellPropsDialog'], {
    './dialog': {ModalDialog: class {}}, './dom-utils': {}, './dialog-apply': routes,
    './cell-gradient-background': api(), './toast': {showToast() {}},
  });
  const dialog = new TableCellPropsDialog({}, {}, target, 0, 'table');
  const cell = {applyInnerMargin: false, paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0,
    verticalAlign: 0, textDirection: 0, isHeader: false, cellProtect: false, fieldName: '', editableInForm: false};
  const table = {fillType: 'none', fillColor: '#ffffff', patternColor: '#000000', patternType: 0, supportsCellLinearGradient: true,
    treatAsChar: true, textWrap: 'Square', vertRelTo: 'Para', vertAlign: 'Top', vertOffset: 13, horzRelTo: 'Para', horzAlign: 'Left', horzOffset: 0,
    restrictInPage: true, allowOverlap: false, keepWithAnchor: false, pageBreak: 0, repeatHeader: false,
    paddingLeft: 0, paddingRight: 0, paddingTop: 0, paddingBottom: 0, cellSpacing: 0,
    outerLeft: 0, outerRight: 0, outerTop: 0, outerBottom: 0, hasCaption: false};
  f.editor.populate(table, true); f.choose(f.editor.radio);
  f.editor.start.value = '#ff0000'; f.editor.end.value = '#0000ff'; f.editor.direction.value = '0';
  const check = checked => ({checked}), input = value => ({value});
  const active = [{classList: {contains: () => true}}];
  Object.assign(live.input, {getCursorPosition: () => ({sectionIndex: 0, paragraphIndex: 1, charOffset: 0}),
    executeOperation: operation => operation.operation()});
  Object.assign(dialog, {services: live.services, cellProps: cell, tableProps: table, bgGradient: f.editor,
    gradientGeneration: 1, ordinaryInitial: {cell: {}, table: {vertOffset: '"0.0"'}},
    bgTarget: 'table', borderTarget: 'table', bgColorRadio: f.controls.solid, readOuterMargin: (_, key) => table[key], readMargin: (_, original) => original,
    marginOuterInputs: Object.fromEntries(['left', 'right', 'top', 'bottom'].map(side => [side, input('0')])),
    cellPaddingCheck: check(false), cellApplySizeCheck: check(false), cellWidthInput: input('1'), cellHeightInput: input('1'),
    cellPaddingInputs: Object.fromEntries(['left', 'right', 'top', 'bottom'].map(side => [side, input('0')])),
    tablePaddingInputs: Object.fromEntries(['left', 'right', 'top', 'bottom'].map(side => [side, input('0')])),
    cellVAlignBtns: active, cellTextDirBtns: active, cellHeaderCheck: check(false), cellProtectCheck: check(false),
    cellFieldNameInput: input(''), cellEditableCheck: check(false), tablePageBreakSelect: input('0'), tableRepeatHeaderCheck: check(false),
    treatAsCharCheck: check(true), getSelectedWrap: () => 'Square', vertRelSelect: input('Para'), vertAlignSelect: input('Top'),
    vertOffsetInput: input('0.0'), horzRelSelect: input('Para'), horzAlignSelect: input('Left'), horzOffsetInput: input('0.0'),
    restrictInPageCheck: check(true), allowOverlapCheck: check(false), keepWithAnchorCheck: check(false), borderCellSpacingInput: input('0'),
    captionPosBtns: [], captionDirSelect: input('3'), captionSpacingInput: input('3.0'), captionWidthInput: input('30.0'),
    wasm: {documentGeneration: 1, hasCellLinearGradientSupport: () => true, getTableProperties: () => table,
      saveSnapshot: () => 7, restoreSnapshot() {}, discardSnapshot() {},
      setCellProperties: () => {throw Error('unchanged cell properties');}, setTableProperties: (_, __, ___, patch) => general.push(patch),
      setTableLinearGradient: (_, __, ___, gradient) => gradients.push(gradient)},
  });
  dialog.onConfirm(); assert.equal(general.length, 0); assert.equal(gradients.length, 1);
  dialog.vertOffsetInput.value = '1.0'; dialog.onConfirm();
  assert.equal(general.length, 1); assert.equal(general[0].vertOffset, 283);
  assert.equal(gradients.length, 2);
  for (const fillType of ['gradient', 'image']) {
    table.fillType = fillType; table.gradient = fillType === 'gradient' ? linear : undefined;
    dialog.vertOffsetInput.value = '0.0'; f.editor.populate(table, true);
    dialog.onConfirm(); assert.equal(general.length, 1, `unchanged ${fillType} offset stays native`);
  }
  dialog.vertOffsetInput.value = '1.0'; dialog.onConfirm();
  assert.equal(general.length, 2); assert.equal(general[1].vertOffset, 283);
});

test('actual candidate supports normal/merged cells and whole-table backgrounds with snapshots and both formats', {
  skip: !process.env.GEULGYEOL_CELL_GRADIENT_ENGINE,
}, async () => {
  const dir = path.resolve(process.env.GEULGYEOL_CELL_GRADIENT_ENGINE);
  const {initSync, HwpDocument} = await import(pathToFileURL(path.join(dir, 'rhwp.js')).href);
  initSync({module: fs.readFileSync(path.join(dir, 'rhwp_bg.wasm'))});
  const {runCellGradientTransaction} = api();
  for (const kind of ['cell', 'merged', 'table']) {
    const doc = HwpDocument.createEmpty();
    try {
      doc.createBlankDocument(); const table = JSON.parse(doc.createTable(0, 0, 0, 2, 2));
      const {paraIdx: pi, controlIdx: ci} = table;
      if (kind === 'merged') doc.mergeTableCells(0, pi, ci, 0, 0, 1, 0);
      if (kind !== 'merged') for (let cell = 0; cell < 4; cell++) {
        doc.setCellProperties(0, pi, ci, cell, '{"borderFillId":0}');
      }
      const originalBorders = JSON.parse(doc.getCellOwnProperties(0, pi, ci, 0));
      doc.insertTextInCell(0, pi, ci, 0, 0, 0, '배경 보존🙂');
      const text = doc.getTextFileText();
      if (kind === 'cell') {
        const Subject = bridgeSubject(), bridge = new Subject(); bridge.doc = doc;
        assert.equal(bridge.hasCellLinearGradientSupport(), true);
        const method = doc.setCellLinearGradient;
        doc.setCellLinearGradient = undefined;
        assert.equal(JSON.parse(doc.getCellOwnProperties(0, pi, ci, 0)).supportsCellLinearGradient, true);
        const original = Buffer.from(doc.exportHwp());
        assert.equal(bridge.hasCellLinearGradientSupport(), false);
        assert.throws(() => bridge.setCellLinearGradient(0, pi, ci, 0, linear));
        assert.deepEqual(Buffer.from(doc.exportHwp()), original);
        doc.setCellLinearGradient = method;
      }
      const before = doc.saveSnapshot(), originalSvg = doc.renderPageSvg(0);
      const payload = JSON.stringify({fillType: 'gradient', gradient: linear});
      if (kind === 'table') doc.setTableLinearGradient(0, pi, ci, payload);
      else doc.setCellLinearGradient(0, pi, ci, 0, payload);
      const read = JSON.parse(doc.getCellOwnProperties(0, pi, ci, 0));
      assert.equal(read.supportsCellLinearGradient, true); assert.deepEqual(read.gradient, linear);
      for (const key of ['borderLeft', 'borderRight', 'borderTop', 'borderBottom']) {
        assert.deepEqual(read[key], originalBorders[key], `${kind} retains ${key}`);
      }
      const after = doc.saveSnapshot(), changedSvg = doc.renderPageSvg(0);
      assert.notEqual(changedSvg, originalSvg); assert(changedSvg.includes('<linearGradient'));
      const gradients = [];
      const visit = node => {
        if (!node || typeof node !== 'object') return;
        if (node.type === 'rectangle' && node.gradient) gradients.push(node.gradient);
        for (const value of Object.values(node)) if (value && typeof value === 'object') {
          if (Array.isArray(value)) value.forEach(visit); else visit(value);
        }
      };
      visit(JSON.parse(doc.getPageLayerTree(0)));
      assert(gradients.length >= (kind === 'table' ? 4 : 1));
      assert.deepEqual(gradients[0].colors, linear.colors);
      assert.equal(doc.getTextFileText(), text);
      doc.restoreSnapshot(before); assert.equal(doc.renderPageSvg(0), originalSvg);
      doc.restoreSnapshot(after); assert.equal(doc.renderPageSvg(0), changedSvg);
      for (const format of ['Hwp', 'Hwpx']) {
        const reopened = new HwpDocument(doc['export' + format]());
        try {assert.deepEqual(JSON.parse(reopened.getCellOwnProperties(0, pi, ci, 0)).gradient, linear);
          assert.equal(reopened.getTextFileText(), text);
          assert(reopened.renderPageSvg(0).includes('<linearGradient'));} finally {reopened.free();}
      }
      // Real first-stage table mutation followed by a rejected gradient: both restore.
      const originalBytes = Buffer.from(doc.exportHwp());
      assert.throws(() => runCellGradientTransaction(doc,
        () => doc.setTableProperties(0, pi, ci, '{"paddingLeft":123}'),
        () => doc.setCellLinearGradient(0, pi, ci, 0, '{"fillType":"gradient"}')));
      assert.deepEqual(Buffer.from(doc.exportHwp()), originalBytes);
      assert.equal(doc.renderPageSvg(0), changedSvg);
    } finally {doc.free();}
  }
});

test('actual preserved SDK lacks the new cell capability and callable gradient methods', {
  skip: !process.env.GEULGYEOL_CELL_GRADIENT_OLD_ENGINE,
}, async () => {
  const dir = path.resolve(process.env.GEULGYEOL_CELL_GRADIENT_OLD_ENGINE);
  const {initSync, HwpDocument} = await import(pathToFileURL(path.join(dir, 'rhwp.js')).href);
  initSync({module: fs.readFileSync(path.join(dir, 'rhwp_bg.wasm'))});
  const doc = HwpDocument.createEmpty();
  try {
    doc.createBlankDocument(); const t = JSON.parse(doc.createTable(0, 0, 0, 1, 1));
    assert.notEqual(JSON.parse(doc.getCellOwnProperties(0, t.paraIdx, t.controlIdx, 0)).supportsCellLinearGradient, true);
    const Subject = bridgeSubject(), bridge = new Subject(); bridge.doc = doc;
    const before = Buffer.from(doc.exportHwp());
    assert.equal(bridge.hasCellLinearGradientSupport(), false);
    assert.throws(() => bridge.setCellLinearGradient(0, t.paraIdx, t.controlIdx, 0, linear));
    assert.deepEqual(Buffer.from(doc.exportHwp()), before);
  } finally {doc.free();}
});
