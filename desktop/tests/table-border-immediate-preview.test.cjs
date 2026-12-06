const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
const {pathToFileURL} = require('node:url');
const root = path.resolve(__dirname, '../..');

// These tests catch missing palette -> staged-edge wiring, accidentally touching
// absent/imported edges, or document calls before Confirm. DOM is only an event
// and SVG-attribute adapter; the actual dialog builders and handlers run below.
class Element {
  children = []; parentElement = null; value = ''; checked = false; disabled = false;
  attributes = {}; dataset = {}; handlers = {}; style = {setProperty() {}, removeProperty() {}}; textContent = '';
  constructor(tag) {this.tagName = tag; this.className = '';}
  classList = {
    add: (...names) => this.className = [...new Set([...this.className.split(' '), ...names])].join(' ').trim(),
    remove: (...names) => this.className = this.className.split(' ').filter(x => !names.includes(x)).join(' '),
    contains: name => this.className.split(' ').includes(name),
    toggle: (name, force) => {const active = force ?? !this.classList.contains(name); active ? this.classList.add(name) : this.classList.remove(name); return active;},
  };
  append(...children) {for (const child of children) this.appendChild(child);}
  appendChild(child) {this.children.push(child); child.parentElement = this; return child;}
  get firstChild() {return this.children[0] ?? null;}
  removeChild(child) {this.children.splice(this.children.indexOf(child), 1); child.parentElement = null;}
  setAttribute(key, value) {this.attributes[key] = String(value);}
  getAttribute(key) {return this.attributes[key] ?? null;}
  addEventListener(event, handler) {(this.handlers[event] ??= []).push(handler);}
  dispatch(event) {for (const handler of this.handlers[event] ?? []) handler({target: this});}
  focus() {}
  click() {this.dispatch('click');}
  remove() {this.parentElement?.removeChild(this);}
  replaceChildren(...children) {this.children = []; this.append(...children);}
  querySelectorAll(selector) {
    if (selector.includes(',')) return [...new Set(selector.split(',').flatMap(s => this.querySelectorAll(s.trim())))];
    const match = selector.startsWith('.') ? el => el.classList.contains(selector.slice(1)) : el => el.tagName === selector;
    return this.children.flatMap(child => [...(match(child) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) {return this.querySelectorAll(selector)[0] ?? null;}
}
const document = {createElement: tag => new Element(tag), createElementNS: (_, tag) => new Element(tag), createTextNode: text => Object.assign(new Element('#text'), {textContent: text})};
function subject(file, name) {
  const cache = new Map();
  const load = relative => {
    if (cache.has(relative)) return cache.get(relative);
    const source = stripTypeScriptTypes(fs.readFileSync(path.join(root, 'rhwp-studio/src/ui', relative + '.ts'), 'utf8'), {mode: 'transform'})
      .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g, (_, bindings, q, target) => `const {${bindings}} = require(${JSON.stringify(target)});`)
      .replace(/\bexport\s+/g, '');
    const stubs = {'./dialog': {ModalDialog: class {}}, './dom-utils': {}, './dialog-apply': {},
      './cell-gradient-background': {}, './toast': {}, '@/engine/command': {}};
    const result = vm.runInNewContext(source + `\n({${relative === file ? name : 'applyImmediateBorderStyle, syncBorderPreviewButtons'}})`, {
      document, require: target => target in stubs ? stubs[target] : load(target.replace('./', '')),
    });
    cache.set(relative, result); return result;
  };
  return load(file)[name];
}
const imported = [
  {type: 2, width: 4, color: '#112233'},
  {type: 0, width: 9, color: '#445566'},
  {type: 3, width: 2, color: '#778899'},
  {type: 0, width: 12, color: '#aabbcc'},
];
const plain = value => JSON.parse(JSON.stringify(value));
function fixture(file, name, edges = imported, options = {}) {
  const Class = subject(file, name);
  const state = {isEditable: true, isFormMode: false, inNestedTable: false, hasMultiCellSelection: false, ...options.context};
  const input = {canEditRootTableBackground: () => true, isInBodyTableCell: () => true};
  const services = {getContext: () => state, getInputHandler: () => input};
  const dialog = new Class(new Proxy({}, {get(_, key) {if (key === 'documentGeneration') return 1; throw Error('preview must not access document API');}}), {}, {sec: 0, ppi: 0, ci: 0}, 0, options.applyMode, options.range ?? null, services);
  dialog.gradientGeneration = 1;
  const panel = dialog.buildBorderTab();
  dialog.borderEdits = plain(edges); dialog.updateBorderPreview();
  const width = dialog.borderWidthSelect, color = dialog.borderColorInput;
  width.value = '1'; color.value = '#010203'; dialog.borderSelectedLineType = 1;
  const line = type => dialog.borderLineTypeGrid.children[[0, 1, 2, 3, 4, 5, 6, 8].indexOf(type)].dispatch('click');
  const edge = side => panel.querySelector('.tcp-dir-' + side).dispatch('click');
  return {dialog, panel, width, color, line, edge};
}
for (const [file, name] of [['cell-border-bg-dialog', 'CellBorderBgDialog']]) {
  test(`${name}: checked line/width/color changes only visible staged edges without document access`, () => {
    const f = fixture(file, name), before = plain(imported);
    f.dialog.borderApplyImmediateCheck.checked = true;
    f.line(8);
    assert.deepEqual(plain(f.dialog.borderEdits), [
      {type: 8, width: 1, color: '#010203'}, before[1], {type: 8, width: 1, color: '#010203'}, before[3],
    ]);
    f.width.value = '5'; f.width.dispatch('change');
    f.color.value = '#cc3300'; f.color.dispatch('input');
    assert.deepEqual(plain(f.dialog.borderEdits), [
      {type: 8, width: 5, color: '#cc3300'}, before[1], {type: 8, width: 5, color: '#cc3300'}, before[3],
    ]);
    f.color.value = '#123abc'; f.color.dispatch('change');
    assert.equal(f.dialog.borderEdits[0].color, '#123abc');
    assert.deepEqual(imported, before, 'source property objects stay untouched');
    assert(f.dialog.borderPreviewSvg.children.some(el => el.attributes.stroke === '#123abc'), 'SVG preview redraws new appearance');
  });
  test(`${name}: unchecked palette keeps staged values until the existing explicit direction click`, () => {
    const f = fixture(file, name);
    assert.equal(f.dialog.borderApplyImmediateCheck.checked, false, 'existing default remains opt-in');
    f.line(6); f.width.value = '3'; f.width.dispatch('change'); f.color.value = '#ab1234'; f.color.dispatch('input');
    assert.deepEqual(plain(f.dialog.borderEdits), imported);
    f.edge('right');
    assert.deepEqual(plain(f.dialog.borderEdits), [imported[0], {type: 6, width: 3, color: '#ab1234'}, imported[2], imported[3]]);
  });
  test(`${name}: checkbox alone does not apply a palette, and pressed buttons describe existing visible edges`, () => {
    const f = fixture(file, name);
    f.dialog.borderApplyImmediateCheck.checked = true; f.dialog.borderApplyImmediateCheck.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), imported);
    assert.equal(f.panel.querySelector('.tcp-dir-left').getAttribute('aria-pressed'), 'true');
    assert.equal(f.panel.querySelector('.tcp-dir-right').getAttribute('aria-pressed'), 'false');
    assert.equal(f.panel.querySelector('.tcp-dir-all').getAttribute('aria-pressed'), 'false');
  });
  test(`${name}: None clears active directions without resurrecting absent ones on the next palette change`, () => {
    const f = fixture(file, name); f.dialog.borderApplyImmediateCheck.checked = true; f.line(0);
    assert.deepEqual(plain(f.dialog.borderEdits), [
      {type: 0, width: 1, color: '#010203'}, imported[1], {type: 0, width: 1, color: '#010203'}, imported[3],
    ]);
    const none = plain(f.dialog.borderEdits); f.line(3);
    assert.deepEqual(plain(f.dialog.borderEdits), none);
    f.edge('bottom'); assert.equal(f.dialog.borderEdits[3].type, 3);
    f.width.value = '4'; f.width.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits).slice(0, 3), none.slice(0, 3));
    assert.deepEqual(plain(f.dialog.borderEdits[3]), {type: 3, width: 4, color: '#010203'});
  });
  test(`${name}: an unrepresentable imported width is retained on color change`, () => {
    const f = fixture(file, name); f.dialog.borderApplyImmediateCheck.checked = true;
    f.width.value = ''; f.color.value = '#6600ff'; f.color.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), [
      {type: 1, width: 4, color: '#6600ff'}, imported[1], {type: 1, width: 2, color: '#6600ff'}, imported[3],
    ]);
  });
  test(`${name}: all absent imported edges stay unchanged when no preview direction is active`, () => {
    const none = imported.map(edge => ({...edge, type: 0})); const f = fixture(file, name, none);
    f.dialog.borderApplyImmediateCheck.checked = true; f.line(2); f.width.dispatch('change'); f.color.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), none);
  });
}

test('asOne mode disables new immediate authoring and forced checked events retain staged edges', () => {
  const f = fixture('cell-border-bg-dialog', 'CellBorderBgDialog', imported, {applyMode: 'asOne'});
  assert.equal(f.dialog.borderApplyImmediateCheck.disabled, true);
  f.dialog.borderApplyImmediateCheck.checked = true; f.line(8);
  f.width.value = '6'; f.width.dispatch('change'); f.color.value = '#ee3344'; f.color.dispatch('input');
  assert.deepEqual(plain(f.dialog.borderEdits), imported);
  f.edge('left');
  assert.deepEqual(plain(f.dialog.borderEdits[0]), {type: 8, width: 6, color: '#ee3344'}, 'legacy explicit path remains available');
});

function liveSubject(file, name, messages = []) {
  document.body = new Element('body');
  document.addEventListener = () => {};
  document.removeEventListener = () => {};
  document.dispatchEvent = () => {};
  document.querySelector = selector => document.body.querySelector(selector);
  const cache = new Map();
  const globals = {document, Event: class {}, HTMLInputElement: Element, HTMLTextAreaElement: Element};
  const commandSource = fs.readFileSync(path.join(root, 'rhwp-studio/src/engine/command.ts'), 'utf8');
  const start = commandSource.indexOf('export class SetCellBorderFillCommand ');
  const end = commandSource.indexOf('\n/**\n * [#5769 후속] SetZOrderCommand', start);
  assert(start >= 0 && end > start);
  const SetCellBorderFillCommand = vm.runInNewContext(stripTypeScriptTypes(commandSource.slice(start, end).replace('export ', '') + '\nSetCellBorderFillCommand', {mode: 'transform'}));
  const exports = {
    'cell-border-bg-dialog': 'CellBorderBgDialog', 'table-cell-props-dialog': 'TableCellPropsDialog',
    dialog: 'ModalDialog', 'dialog-apply': 'applyThroughRouter, applyCommandThroughRouter',
    'border-immediate-preview': 'applyImmediateBorderStyle, syncBorderPreviewButtons',
    'cell-gradient-background': 'CellGradientControls, cellGradientAllowed, runCellGradientTransaction',
    'page-background-model': 'pageBackgroundForm, buildPageBackgroundPatch',
  };
  function load(relative) {
    if (cache.has(relative)) return cache.get(relative);
    const text = stripTypeScriptTypes(fs.readFileSync(path.join(root, 'rhwp-studio/src/ui', relative + '.ts'), 'utf8'), {mode: 'transform'})
      .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g, (_, bindings, q, target) => `const {${bindings}} = require(${JSON.stringify(target)});`)
      .replace(/\bexport\s+/g, '');
    const stubs = {'./dialog-drag': {enableDialogDrag() {}}, './dom-utils': {appendSvgMarkup() {}},
      './toast': {showToast: ({message}) => messages.push(message)}, '@/engine/command': {SetCellBorderFillCommand}};
    const result = vm.runInNewContext(text + `\n({${exports[relative]}})`, {...globals,
      require: target => target in stubs ? stubs[target] : load(target.replace('./', ''))});
    cache.set(relative, result); return result;
  }
  return load(file)[name];
}

function nativeBridge(doc) {
  const writes = [], parsed = new Set(['getCellProperties', 'getCellOwnProperties', 'getTableProperties', 'getTableDimensions', 'getTableCellBboxes']);
  const jsonLast = new Set(['setCellProperties', 'setTableProperties', 'applyCellBorderFillIds']);
  const wrapper = {documentGeneration: 1,
    hasCellLinearGradientSupport: () => typeof doc.setCellLinearGradient === 'function',
    hasCellBorderFillInverse: () => typeof doc.applyCellBorderFillIds === 'function',
    runInBatch(fn) {doc.beginBatch(); try {return fn();} finally {doc.endBatch();}},
    setCellZoneProperties(s, p, c, range, props) {writes.push({method: 'setCellZoneProperties', props: plain(props)}); return JSON.parse(doc.setCellZoneProperties(s, p, c, range.startRow, range.startCol, range.endRow, range.endCol, JSON.stringify(props)));},
    removeBorderFillTails(fromLen, dirtyWas) {return JSON.parse(doc.removeBorderFillTails(JSON.stringify({fromLen, dirtyWas})));},
  };
  const bridge = new Proxy(wrapper, {get(target, method) {
    if (method in target) return target[method];
    if (parsed.has(method)) return (...args) => JSON.parse(doc[method](...args));
    if (jsonLast.has(method)) return (...args) => {writes.push({method, props: plain(args.at(-1))}); args[args.length - 1] = JSON.stringify(args.at(-1)); return JSON.parse(doc[method](...args));};
    return typeof doc[method] === 'function' ? doc[method].bind(doc) : doc[method];
  }});
  return {bridge, writes};
}
function liveDialog(file, name, doc, target, options = {}) {
  const {bridge, writes} = nativeBridge(doc), history = [];
  const input = {canEditRootTableBackground: () => true, isInBodyTableCell: () => true, getSelectedTableRef: () => ({...target}), getCursorPosition: () => ({sectionIndex: 0, paragraphIndex: target.ppi, charOffset: 0}),
    executeOperation(operation) {
      if (operation.kind === 'command') {
        operation.command.execute(bridge);
        if (!operation.command.isNoOp()) history.push(operation.command);
      } else {
        const before = doc.saveSnapshot(); const result = operation.operation();
        if (result === null) {doc.discardSnapshot(before); return;}
        const after = doc.saveSnapshot();
        history.push({undo: () => doc.restoreSnapshot(before), redo: () => doc.restoreSnapshot(after)});
      }
    },
  };
  const services = {getInputHandler: () => input, getContext: () => ({isEditable: true, isFormMode: false, inNestedTable: false, hasMultiCellSelection: false})};
  const messages = []; const Class = liveSubject(file, name, messages);
  const dialog = name === 'CellBorderBgDialog'
    ? new Class(bridge, {emit() {}}, target, options.cellIdx ?? 0, options.applyMode ?? 'each', options.range ?? null, services)
    : new Class(bridge, {emit() {}}, target, options.cellIdx ?? 0, 'table', services);
  dialog.show();
  const choose = type => dialog.borderLineTypeGrid.children[[0, 1, 2, 3, 4, 5, 6, 8].indexOf(type)].dispatch('click');
  return {dialog, writes, history, choose, messages,
    confirm: () => dialog.dialog.querySelector('.dialog-btn-primary').click(),
    cancel: () => {const buttons = dialog.dialog.querySelector('.dialog-footer').children; buttons[1].click();},
  };
}
const sdkCache = new Map();
async function sdkFrom(directory) {
  if (!sdkCache.has(directory)) sdkCache.set(directory, (async () => {
    const sdk = await import(pathToFileURL(path.join(directory, 'rhwp.js')).href);
    sdk.initSync({module: fs.readFileSync(path.join(directory, 'rhwp_bg.wasm'))}); return sdk;
  })());
  return sdkCache.get(directory);
}
const keys = ['borderLeft', 'borderRight', 'borderTop', 'borderBottom'];
function borders(props) {return Object.fromEntries(keys.map(key => [key, props[key]]));}
function createDocument(HwpDocument) {
  const doc = HwpDocument.createEmpty(); doc.createBlankDocument();
  const t = JSON.parse(doc.createTable(0, 0, 0, 2, 2));
  doc.insertTextInCell(0, t.paraIdx, t.controlIdx, 0, 0, 0, '테두리 보존🙂');
  return {doc, target: {sec: 0, ppi: t.paraIdx, ci: t.controlIdx}};
}
function allOwn(doc, t) {return [0, 1, 2, 3].map(i => JSON.parse(doc.getCellOwnProperties(t.sec, t.ppi, t.ci, i)));}

for (const [file, name] of [['cell-border-bg-dialog', 'CellBorderBgDialog']]) {
  test(`${name}: actual preserved engine populate/preview/Cancel/no-op, Confirm/history and both formats`, {
    skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
  }, async () => {
    const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
    const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
    try {
      const source = {borderLeft: {type: 2, width: 2, color: '#123456'}, borderRight: {type: 0, width: 0, color: '#000000'},
        borderTop: {type: 0, width: 0, color: '#000000'}, borderBottom: {type: 0, width: 0, color: '#000000'}};
      doc[name === 'CellBorderBgDialog' ? 'setCellProperties' : 'setTableProperties'](...args, ...(name === 'CellBorderBgDialog' ? [0] : []), JSON.stringify({...source, fillType: 'solid', fillColor: '#ffeecc', patternType: 0,
        ...(name === 'CellBorderBgDialog' ? {diagonalLine: 1, diagonalSlash: 2, diagonalColor: '#884422', diagonalWidth: 3} : {cellSpacing: 283})}));
      const text = doc.getTextFileText(), ownBefore = allOwn(doc, t);
      const svgBefore = doc.renderPageSvg(0), bytesBefore = Buffer.from(doc.exportHwp());
      const cancelled = liveDialog(file, name, doc, t);
      assert.deepEqual(borders(plain(cancelled.dialog.cellProps)), borders(ownBefore[0]));
      cancelled.dialog.borderApplyImmediateCheck.checked = true; cancelled.choose(3); cancelled.cancel();
      assert.deepEqual(Buffer.from(doc.exportHwp()), bytesBefore, 'Cancel and local preview preserve exact HWP bytes');
      assert.equal(cancelled.history.length, 0); assert.equal(cancelled.writes.length, 0);
      const noop = liveDialog(file, name, doc, t); noop.dialog.borderApplyImmediateCheck.checked = true; noop.confirm();
      assert.equal(noop.history.length, 0, 'checkbox-only Confirm has no undo entry');
      assert.deepEqual(Buffer.from(doc.exportHwp()), bytesBefore, 'checkbox-only Confirm is exact no-op');
      const edited = liveDialog(file, name, doc, t); edited.dialog.borderApplyImmediateCheck.checked = true;
      const originalPreview = plain(edited.dialog.borderEdits);
      edited.dialog.borderColorInput.value = '#aa2200'; edited.dialog.borderColorInput.dispatch('input');
      assert.equal(edited.writes.length, 0); assert.deepEqual(Buffer.from(doc.exportHwp()), bytesBefore);
      const staged = plain(edited.dialog.borderEdits);
      assert.equal(staged[0].color, '#aa2200'); assert.deepEqual(staged.slice(1), originalPreview.slice(1));
      edited.confirm(); assert.equal(edited.history.length, 1, 'one Confirm = one existing history route');
      const current = JSON.parse(doc[name === 'CellBorderBgDialog' ? 'getCellOwnProperties' : 'getTableProperties'](...args, ...(name === 'CellBorderBgDialog' ? [0] : [])));
      assert.deepEqual(Object.values(borders(current)), staged);
      const ownAfter = allOwn(doc, t), changedSvg = doc.renderPageSvg(0);
      assert.notEqual(changedSvg, svgBefore, 'real engine SVG changes after Confirm');
      for (let i = 0; i < 4; i++) {
        assert.equal(ownAfter[i].fillColor, ownBefore[i].fillColor);
        for (const key of ['diagonalLine', 'diagonalSlash', 'diagonalColor', 'diagonalWidth']) assert.deepEqual(ownAfter[i][key], ownBefore[i][key]);
      }
      // The selected cell's left exterior edge has no neighbor to propagate to.
      for (let i = 1; i < 4; i++) assert.deepEqual(ownAfter[i], ownBefore[i]);
      assert.equal(doc.getTextFileText(), text);
      for (const format of ['Hwp', 'Hwpx']) {
        const reopened = new HwpDocument(doc['export' + format]());
        try {
          const value = JSON.parse(reopened[name === 'CellBorderBgDialog' ? 'getCellOwnProperties' : 'getTableProperties'](...args, ...(name === 'CellBorderBgDialog' ? [0] : [])));
          assert.deepEqual(borders(value), borders(current)); assert.equal(reopened.getTextFileText(), text);
          assert(reopened.renderPageSvg(0).includes('#aa2200'));
        } finally {reopened.free();}
      }
      const entry = edited.history[0]; entry.undo(edited.dialog.wasm);
      assert.equal(doc.renderPageSvg(0), svgBefore);
      assert.deepEqual(Buffer.from(doc.exportHwp()), bytesBefore);
      if (entry.redo) entry.redo(); else entry.execute(edited.dialog.wasm);
      assert.equal(doc.renderPageSvg(0), changedSvg);
    } finally {doc.free();}
  });
}

test('actual zero-ID cells: checkbox/palette with no active edges remains an exact no-op on Confirm', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  for (const [file, name] of [['cell-border-bg-dialog', 'CellBorderBgDialog']]) {
    const {doc, target: t} = createDocument(HwpDocument);
    try {
      for (let i = 0; i < 4; i++) doc.setCellProperties(t.sec, t.ppi, t.ci, i, '{"borderFillId":0}');
      const before = Buffer.from(doc.exportHwp()), own = allOwn(doc, t);
      assert(own.every(p => p.borderFillId === 0));
      const f = liveDialog(file, name, doc, t);
      assert(f.dialog.borderEdits.every(edge => edge.type === 0), 'target preview has no visible edge');
      f.dialog.borderApplyImmediateCheck.checked = true; f.choose(3); f.confirm();
      assert.equal(f.history.length, 0, name + ' absent-edge noop creates no history entry: ' + JSON.stringify(f.writes));
      assert.deepEqual(allOwn(doc, t), own); assert.deepEqual(Buffer.from(doc.exportHwp()), before);
    } finally {doc.free();}
  }
});

test('actual asOne is guarded; retained legacy zone data/ownership/history reopen but four-side paint stays unsupported', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
  const range = {startRow: 0, startCol: 0, endRow: 0, endCol: 1};
  try {
    const zone = {borderLeft: {type: 2, width: 3, color: '#224466'},
      borderRight: {type: 0, width: 0, color: '#000000'}, borderTop: {type: 0, width: 0, color: '#000000'}, borderBottom: {type: 0, width: 0, color: '#000000'},
      fillType: 'solid', fillColor: '#ddeeaa', patternColor: '#663300', patternType: 2,
      diagonalLine: 3, diagonalSlash: 2, diagonalWidth: 4, diagonalColor: '#773344'};
    doc.setCellZoneProperties(...args, 0, 0, 0, 1, JSON.stringify(zone));
    for (let i = 0; i < 4; i++) doc.setCellProperties(...args, i, '{"borderFillId":0}');
    const own = allOwn(doc, t), effective = [0, 1, 2, 3].map(i => JSON.parse(doc.getCellProperties(...args, i)));
    assert(own.every(p => p.borderFillId === 0)); assert.equal(own[0].borderLeft.type, 0);
    assert.equal(effective[0].borderLeft.type, 2, 'zone is effective while cell own ID remains zero');
    const before = Buffer.from(doc.exportHwp()), svg = doc.renderPageSvg(0), text = doc.getTextFileText();
    let f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t, {applyMode: 'asOne', range});
    assert.equal(f.dialog.cellProps.fillColor, '#ddeeaa');
    const original = plain(f.dialog.borderEdits);
    assert.equal(f.dialog.borderApplyImmediateCheck.disabled, true);
    f.dialog.borderApplyImmediateCheck.checked = true; f.dialog.borderColorInput.value = '#aa1144'; f.dialog.borderColorInput.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), original, 'even forced checked event cannot author asOne');
    assert.deepEqual(Buffer.from(doc.exportHwp()), before); assert.equal(f.writes.length, 0);
    f.confirm();
    assert.equal(f.history.length, 0); assert.equal(f.writes.length, 0);
    assert.deepEqual(Buffer.from(doc.exportHwp()), before); assert.deepEqual(allOwn(doc, t), own);
    f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t, {applyMode: 'asOne', range});
    f.dialog.borderColorInput.value = '#aa1144';
    // Preserve the existing explicit-edge path; this is data/history evidence,
    // explicitly not a claim that base engine paints zone four-side borders.
    f.dialog.dialog.querySelector('.tcp-dir-left').click();
    f.confirm(); assert.equal(f.history.length, 1);
    assert.equal(f.writes[0].method, 'setCellZoneProperties');
    assert.deepEqual(allOwn(doc, t), own, 'zone edit never reassigns any cell own BFID or other own data');
    const after = [0, 1, 2, 3].map(i => JSON.parse(doc.getCellProperties(...args, i)));
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(borders(after[i]), {...borders(effective[i]), borderLeft: {...effective[i].borderLeft, color: '#aa1144'}});
      for (const key of ['fillType', 'fillColor', 'patternColor', 'patternType', 'diagonalLine', 'diagonalSlash', 'diagonalWidth', 'diagonalColor']) assert.deepEqual(after[i][key], effective[i][key]);
    }
    assert.deepEqual(after.slice(2), effective.slice(2), 'outside selected zone remains exactly unchanged');
    const changedSvg = doc.renderPageSvg(0); assert.equal(changedSvg, svg, 'known base limitation: zone four-side borders do not paint');
    for (const format of ['Hwp', 'Hwpx']) {
      const reopened = new HwpDocument(doc['export' + format]());
      try {
        assert.equal(reopened.getTextFileText(), text);
        for (let i = 0; i < 4; i++) {
          const p = JSON.parse(reopened.getCellProperties(...args, i));
          assert.deepEqual(borders(p), borders(after[i]));
          for (const key of ['fillType', 'fillColor', 'patternColor', 'patternType', 'diagonalSlash']) assert.deepEqual(p[key], after[i][key]);
        }
        assert(!reopened.renderPageSvg(0).includes('#aa1144'), 'reopen does not imply zone border paint support');
      } finally {reopened.free();}
    }
    f.history[0].undo(f.dialog.wasm); assert.deepEqual(Buffer.from(doc.exportHwp()), before); assert.equal(doc.renderPageSvg(0), svg);
    f.history[0].execute(f.dialog.wasm); assert.equal(doc.renderPageSvg(0), changedSvg);
  } finally {doc.free();}
});

test('preserved older SDK needs no new API for checked preview and existing cell Confirm/undo', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_OLD_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_OLD_ENGINE));
  const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
  try {
    assert.equal(typeof doc.applyCellBorderFillIds, 'function', 'existing inverse route supported by preserved SDK');
    assert.equal(typeof doc.setCellLinearGradient, 'undefined', 'this really is the older SDK');
    const before = Buffer.from(doc.exportHwp());
    const f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t);
    f.dialog.borderApplyImmediateCheck.checked = true; f.dialog.borderColorInput.value = '#cc1144'; f.dialog.borderColorInput.dispatch('change');
    assert.equal(f.writes.length, 0); f.confirm(); assert.equal(f.history.length, 1);
    assert.equal(JSON.parse(doc.getCellOwnProperties(...args, 0)).borderLeft.color, '#cc1144');
    f.history[0].undo(f.dialog.wasm); assert.deepEqual(Buffer.from(doc.exportHwp()), before);
  } finally {doc.free();}
});

test('cell no-op guard still applies explicit background/diagonal/scope edits through the existing command', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  for (const change of ['background', 'diagonal', 'scope']) {
    const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
    try {
      const f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t);
      if (change === 'background') {
        f.dialog.bgNoneRadio.checked = false; f.dialog.bgColorRadio.checked = true;
        f.dialog.bgColorPicker.value = '#ccee11';
      } else if (change === 'diagonal') {
        f.dialog.diagSlashBits = 2; f.dialog.diagLineTypeSelect.value = '2';
      } else {
        // Same staged appearance, but an explicit scope change must still copy
        // the source cell's own border/fill to the requested target cells.
        f.dialog.borderScopeRadios[0].checked = false; f.dialog.borderScopeRadios[1].checked = true;
        doc.setCellProperties(...args, 3, '{"fillType":"solid","fillColor":"#ff0000"}');
      }
      f.confirm(); assert.equal(f.history.length, 1, change + ' must reach existing command');
      const current = JSON.parse(doc.getCellOwnProperties(...args, change === 'scope' ? 3 : 0));
      if (change === 'background') assert.equal(current.fillColor, '#ccee11');
      else if (change === 'diagonal') assert.equal(current.diagonalSlash, 2);
      else assert.equal(current.fillType, 'none');
    } finally {doc.free();}
  }
});

test('actual populate with Left absent preserves a visible Right style on a checked color-only edit', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  for (const [file, name] of [['cell-border-bg-dialog', 'CellBorderBgDialog']]) {
    const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
    try {
      const none = {type: 0, width: 0, color: '#000000'};
      const source = {borderLeft: none, borderRight: {type: 2, width: 3, color: '#223344'}, borderTop: none, borderBottom: none};
      doc[name === 'CellBorderBgDialog' ? 'setCellProperties' : 'setTableProperties'](...args, ...(name === 'CellBorderBgDialog' ? [0] : []), JSON.stringify(source));
      const f = liveDialog(file, name, doc, t);
      f.dialog.borderApplyImmediateCheck.checked = true;
      f.dialog.borderColorInput.value = '#aa3344'; f.dialog.borderColorInput.dispatch('input');
      assert.deepEqual(plain(f.dialog.borderEdits), [none, {type: 2, width: 3, color: '#aa3344'}, none, none]);
      assert.equal(f.writes.length, 0); f.confirm(); assert.equal(f.history.length, 1);
      const current = JSON.parse(doc[name === 'CellBorderBgDialog' ? 'getCellOwnProperties' : 'getTableProperties'](...args, ...(name === 'CellBorderBgDialog' ? [0] : [])));
      assert.deepEqual(current.borderRight, {type: 2, width: 3, color: '#aa3344'});
      assert.equal(current.borderLeft.type, 0);
    } finally {doc.free();}
  }
});

test('new immediate mode refuses fixed multi-cell range and noneditable/nested/form contexts', () => {
  for (const options of [{range: {startRow: 0, startCol: 0, endRow: 0, endCol: 1}},
    {context: {isEditable: false}}, {context: {inNestedTable: true}}, {context: {isFormMode: true}}]) {
    const f = fixture('cell-border-bg-dialog', 'CellBorderBgDialog', imported, options);
    assert.equal(f.dialog.borderApplyImmediateCheck.disabled, true);
    f.dialog.borderApplyImmediateCheck.checked = true; f.line(8);
    assert.deepEqual(plain(f.dialog.borderEdits), imported);
  }
});

test('whole-table new option stays disabled and forced checked cannot flatten mixed cells on Confirm', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
  try {
    doc.setCellProperties(...args, 1, '{"fillType":"solid","fillColor":"#ddbbff","patternType":2,"diagonalLine":3,"diagonalBackSlash":2}');
    const before = Buffer.from(doc.exportHwp()), own = allOwn(doc, t);
    const f = liveDialog('table-cell-props-dialog', 'TableCellPropsDialog', doc, t);
    assert.equal(f.dialog.borderApplyImmediateCheck.disabled, true);
    const initial = plain(f.dialog.borderEdits);
    f.dialog.borderApplyImmediateCheck.checked = true; f.choose(3);
    f.dialog.borderColorInput.value = '#aa3344'; f.dialog.borderColorInput.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), initial);
    f.confirm(); assert.equal(f.history.length, 0); assert.equal(f.writes.length, 0);
    assert.deepEqual(allOwn(doc, t), own); assert.deepEqual(Buffer.from(doc.exportHwp()), before);
    const explicit = liveDialog('table-cell-props-dialog', 'TableCellPropsDialog', doc, t);
    explicit.choose(3); explicit.dialog.dialog.querySelector('.tcp-dir-left').click();
    assert.equal(explicit.dialog.borderEdits[0].type, 3, 'legacy explicit edge staging remains available');
    explicit.cancel(); assert.deepEqual(Buffer.from(doc.exportHwp()), before);
  } finally {doc.free();}
});

test('actual automatic single-cell staging cannot enter all-scope mixed-brush Confirm', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
  try {
    doc.setCellProperties(...args, 1, '{"fillType":"solid","fillColor":"#ddbbff","patternType":2,"diagonalLine":3,"diagonalBackSlash":2}');
    const before = Buffer.from(doc.exportHwp()), own = allOwn(doc, t);
    const f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t);
    f.dialog.borderApplyImmediateCheck.checked = true; f.dialog.borderColorInput.value = '#aa1144'; f.dialog.borderColorInput.dispatch('input');
    assert.equal(f.dialog.borderEdits[0].color, '#aa1144');
    const staged = plain(f.dialog.borderEdits);
    f.dialog.borderScopeRadios[0].checked = false; f.dialog.borderScopeRadios[1].checked = true;
    f.dialog.borderScopeRadios[1].dispatch('change');
    assert.equal(f.dialog.borderApplyImmediateCheck.disabled, true, 'scope change updates availability immediately');
    f.dialog.borderWidthSelect.value = '5'; f.dialog.borderWidthSelect.dispatch('change');
    assert.deepEqual(plain(f.dialog.borderEdits), staged, 'disabled automatic staging is guarded too');
    f.confirm(); assert.equal(f.history.length, 0); assert.equal(f.writes.length, 0);
    assert.equal(document.body.querySelector('.modal-overlay'), f.dialog.overlay, 'refused Confirm keeps modal open');
    assert(f.messages.length > 0, 'refusal explains unsupported destination');
    assert.deepEqual(allOwn(doc, t), own); assert.deepEqual(Buffer.from(doc.exportHwp()), before);
    f.dialog.borderScopeRadios[0].checked = true; f.dialog.borderScopeRadios[1].checked = false;
    f.dialog.borderScopeRadios[0].dispatch('change');
    assert.equal(f.dialog.borderApplyImmediateCheck.disabled, false);
    f.confirm(); assert.equal(f.history.length, 1);
    assert.equal(JSON.parse(doc.getCellOwnProperties(...args, 0)).borderLeft.color, '#aa1144');
    const neighbor = JSON.parse(doc.getCellOwnProperties(...args, 1));
    for (const key of ['fillType', 'fillColor', 'patternType', 'diagonalLine', 'diagonalBackSlash']) assert.deepEqual(neighbor[key], own[1][key]);
    assert.equal(neighbor.borderLeft.color, '#aa1144', 'existing single-cell shared-edge propagation keeps neighbor brush/diagonal');
  } finally {doc.free();}
});

test('defensive constructor-state changes after automatic staging refuse asOne/multi Confirm without native writes', {
  skip: !process.env.GEULGYEOL_TABLE_BORDER_ENGINE,
}, async () => {
  const {HwpDocument} = await sdkFrom(path.resolve(process.env.GEULGYEOL_TABLE_BORDER_ENGINE));
  // applyMode/range are constructor-fixed in the UI. These are defensive state
  // mutations proving Confirm's guard, not claims of additional UI transitions.
  for (const transition of ['asOne', 'multi']) {
    const {doc, target: t} = createDocument(HwpDocument), args = [t.sec, t.ppi, t.ci];
    try {
      doc.setCellProperties(...args, 1, '{"fillType":"solid","fillColor":"#ddbbff","patternType":2,"diagonalBackSlash":2}');
      const before = Buffer.from(doc.exportHwp()), own = allOwn(doc, t);
      const f = liveDialog('cell-border-bg-dialog', 'CellBorderBgDialog', doc, t);
      f.dialog.borderApplyImmediateCheck.checked = true; f.dialog.borderColorInput.value = '#aa1144'; f.dialog.borderColorInput.dispatch('input');
      assert.equal(f.dialog.borderEdits[0].color, '#aa1144');
      if (transition === 'asOne') f.dialog.applyMode = 'asOne';
      else f.dialog.selectionRange = {startRow: 0, startCol: 0, endRow: 0, endCol: 1};
      f.confirm(); assert.equal(f.history.length, 0); assert.equal(f.writes.length, 0);
      assert(f.messages.length > 0); assert.deepEqual(allOwn(doc, t), own);
      assert.deepEqual(Buffer.from(doc.exportHwp()), before); f.cancel();
    } finally {doc.free();}
  }
});
