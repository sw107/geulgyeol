// Actual DOM handlers/router with in-memory controls; no filesystem mutation/cleanup.
const {test} = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {stripTypeScriptTypes} = require('node:module');
const repo = path.resolve(__dirname, '../..');
const plain = value => JSON.parse(JSON.stringify(value));
const keys = ['width', 'height', 'marginLeft', 'marginRight', 'marginTop', 'marginBottom', 'marginHeader', 'marginFooter', 'marginGutter', 'landscape', 'binding'];
function load(relative, names, imports = {}, globals = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(path.join(repo, 'rhwp-studio/src', relative), 'utf8'), {mode: 'transform'})
    .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g, (_, bindings, q, target) => `const {${bindings}}=require(${JSON.stringify(target)});`)
    .replace(/\bexport\s+/g, '');
  return vm.runInNewContext(source + `\n({${names.join(',')}})`, {require: name => {assert(name in imports, `Unexpected runtime import ${name}`); return imports[name];}, ...globals});
}
class Element {
  children = []; parentElement = null; style = {}; handlers = {}; attributes = {}; disabled = false; _value = ''; _checked = false;
  constructor(tag) {this.tagName = tag; this.className = '';}
  classList = {add: name => {this.className += ' ' + name;}, contains: name => this.className.split(' ').includes(name), toggle: (name, yes) => {this.className = this.className.split(' ').filter(n => n !== name).concat(yes ? [name] : []).join(' ');}};
  get value() {return this._value;} set value(v) {this._value = String(v);}
  get checked() {return this._checked;} set checked(v) {this._checked = !!v; if (v && this.type === 'radio') for (const el of document.body.querySelectorAll('input')) if (el !== this && el.name === this.name) el._checked = false;}
  appendChild(child) {this.children.push(child); child.parentElement = this; if (this.tagName === 'select' && this.children.length === 1) this.value = child.value; return child;}
  append(...children) {children.forEach(c => this.appendChild(c));}
  addEventListener(name, callback) {(this.handlers[name] ??= []).push(callback);}
  dispatch(name) {for (const fn of this.handlers[name] ?? []) fn({target: this});}
  click() {if (!this.disabled) this.dispatch('click');}
  focus() {} setAttribute(key, value) {this.attributes[key] = String(value);}
  remove() {if (this.parentElement) {const p = this.parentElement; p.children.splice(p.children.indexOf(this), 1); this.parentElement = null;}}
  closest(selector) {return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null;}
  matches(selector) {return selector.startsWith('.') ? this.className.split(' ').includes(selector.slice(1)) : this.tagName === selector;}
  querySelectorAll(selector) {return this.children.flatMap(child => [...(child.matches?.(selector) ? [child] : []), ...(child.querySelectorAll?.(selector) ?? [])]);}
  querySelector(selector) {return this.querySelectorAll(selector)[0] ?? null;}
}
const document = {body: new Element('body'), createElement: tag => new Element(tag), querySelector(selector) {return this.body.querySelector(selector);}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {return true;}};
const notices = [], warnings = [];
const globals = {document, Event, alert: msg => notices.push(msg), console: {warn: (...args) => warnings.push(args)}};
const modal = load('ui/dialog.ts', ['ModalDialog'], {'./dialog-drag': {enableDialogDrag() {}}}, globals);
const router = load('ui/dialog-apply.ts', ['applyThroughRouter'], {}, globals);
const bodyLimits = load('core/page-body-limits.ts', ['pageBodyViolation']);
const {PageSetupDialog} = load('ui/page-setup-dialog.ts', ['PageSetupDialog'], {'./dialog': modal, './dom-utils': {appendSvgMarkup() {}}, './dialog-apply': router, '@/core/page-body-limits': bodyLimits}, globals);
const original = () => ({width: 59530, height: 84187, marginLeft: 8507, marginRight: 8505, marginTop: 5671, marginBottom: 4253, marginHeader: 4251, marginFooter: 4250, marginGutter: 87, landscape: false, binding: 1});
function fixture(defs = [original(), {...original(), width: 62208}, {...original(), marginTop: 6000}], opened = 0) {
  const values = plain(defs), writes = [], events = [], operations = [], context = {hasDocument: true, isEditable: true, editMode: 'normal', isFormMode: false};
  const wasm = {documentGeneration: 1, getSectionCount: () => values.length, getPageDef: idx => plain(values[idx]), setPageDef(idx, def) {writes.push({idx, def: plain(def)}); values[idx] = {...values[idx], ...plain(def)}; return {ok: true, pageCount: values.length};}};
  const pos = {sectionIndex: opened, paragraphIndex: 0, charOffset: 0};
  const ih = {getCursorPosition: () => pos, executeOperation(op) {assert.equal(op.kind, 'snapshot'); const result = op.operation(); if (result !== null) operations.push(op);}};
  const services = {getInputHandler: () => ih, getContext: () => context};
  const dialog = new PageSetupDialog(wasm, {emit: name => events.push(name)}, opened, services); dialog.show();
  return {dialog, wasm, values, writes, events, operations, context, pos,
    confirm: () => dialog.dialog.querySelector('.dialog-btn-primary').click(),
    cancel: () => dialog.dialog.querySelector('.dialog-footer').children[1].click(),
    close: () => dialog.hide()};
}

test('actual all selector+Confirm applies all11visible values to every existing section using exact current HU', () => {
  const f = fixture(); try {
    assert.equal(f.dialog.scopeSelect.value, 'all'); f.confirm();
    assert.deepEqual(f.writes.map(w => w.idx), [1, 2], 'current already exact, heterogeneous other sections must be updated');
    for (const def of f.values) assert.deepEqual(def, original());
    for (const write of f.writes) assert.deepEqual(Object.keys(write.def).sort(), [...keys].sort(), 'send visible fields only');
    assert.equal(f.operations.length, 1); assert.deepEqual(f.pos, {sectionIndex: 0, paragraphIndex: 0, charOffset: 0});
  } finally {f.close();}
});

test('same-display different-HU sections explicitly adopt current exact values while exact all-section equality is noop', () => {
  const f = fixture([original(), {...original(), width: 59529, marginGutter: 86}]); try {f.confirm(); assert.equal(f.writes.length, 1); assert.deepEqual(f.values[1], original()); assert.equal(f.operations.length, 1);} finally {f.close();}
  const n = fixture([original(), original()]); try {n.confirm(); assert.equal(n.writes.length, 0); assert.equal(n.operations.length, 0); assert.equal(n.events.length, 0);} finally {n.close();}
});

test('Cancel and disabled/forced new-section never alias document or current-section mutations', () => {
  const f = fixture(); try {f.dialog.marginInputs.marginTop.value = '25'; f.cancel(); assert.equal(f.writes.length, 0); assert.equal(f.operations.length, 0);} finally {f.close();}
  const g = fixture(); try {
    const option = g.dialog.scopeSelect.children.find(el => el.value === 'new-section'); assert(option.disabled, 'insertion path unavailable');
    assert(g.dialog.dialog.querySelector('.page-setup-scope-note')?.textContent.includes('새 구역'), 'visible unsupported explanation');
    for (const scope of ['new-section', 'unknown']) {g.dialog.scopeSelect.value = scope; g.confirm(); assert.equal(g.writes.length, 0); assert.equal(g.operations.length, 0); assert(g.dialog.overlay.parentElement, 'invalid scope keeps dialog open');}
  } finally {g.close();}
});

test('edited displayed field and orientation preserve all untouched raw HU and apply once from nonzero section', () => {
  const defs = [{...original(), marginTop: 5000}, original(), {...original(), width: 62208}], f = fixture(defs, 1);
  try {
    f.dialog.marginInputs.marginTop.value = '25.0'; f.dialog.landscapeRadios[0].checked = false; f.dialog.landscapeRadios[1].checked = true; f.dialog.landscapeRadios[1].dispatch('change');
    f.confirm(); for (const def of f.values) assert.deepEqual(def, {...original(), marginTop: 7087, landscape: true}); assert.equal(f.operations.length, 1); assert.equal(f.pos.sectionIndex, 1);
  } finally {f.close();}
});

test('stale generation/section count/PageDef and read-only/form contexts refuse before any writes', () => {
  for (const kind of ['generation', 'count', 'pageDef', 'readonly', 'form', 'no-document']) {
    const f = fixture(); try {
      if (kind === 'generation') f.wasm.documentGeneration++;
      if (kind === 'count') f.values.push(original());
      if (kind === 'pageDef') f.values[2].marginFooter++;
      if (kind === 'readonly') f.context.isEditable = false;
      if (kind === 'form') f.context.editMode = 'form';
      if (kind === 'no-document') f.context.hasDocument = false;
      f.confirm(); assert.equal(f.writes.length, 0, kind); assert.equal(f.operations.length, 0, kind); assert(f.dialog.overlay.parentElement, kind);
    } finally {f.close();}
  }
});

test('nonfinite/negative/u32 overflow/empty inputs and disappearing body reject before any section mutation', () => {
  for (const value of ['', 'NaN', 'Infinity', '-1', '1e20', '12garbage', '1000']) {
    const f = fixture(); try {f.dialog.marginInputs.marginTop.value = value; f.confirm(); assert.equal(f.writes.length, 0, value); assert.equal(f.operations.length, 0, value);} finally {f.close();}
  }
});

const pkg = process.env.GEULGYEOL_PAGE_SETUP_ENGINE;
const candidateOnly = {skip: !pkg ? 'Set GEULGYEOL_PAGE_SETUP_ENGINE to source-matched PR139 engine' : false};
let sdkPromise;
async function sdk() {
  sdkPromise ??= (async () => {const {pathToFileURL} = require('node:url'); const M = await import(pathToFileURL(fs.realpathSync(pkg + '/rhwp.js'))); M.initSync({module: fs.readFileSync(pkg + '/rhwp_bg.wasm')}); return M;})(); return sdkPromise;
}
async function multiDocument(M, defs) {
  // Reuse the installed ZIP library solely to assemble ordinary existing
  // sections in memory; no section-insertion API or product path is invented.
  const Zip = require('jszip'), seed = M.HwpDocument.createEmpty(); seed.createBlankDocument();
  try {
    for (const [i, variant] of ['both', 'even', 'odd'].entries()) seed.setPageBorderFill(0, JSON.stringify({pageVariant: variant, basis: 'page', fillArea: 'border', fillType: 'solid', fillColor: ['#c63412', '#badcfe', '#aabbcc'][i], borderTop: {type: 1, width: 1, color: '#775533'}}));
    const bytes = seed.exportHwpx(), archive = await Zip.loadAsync(bytes);
    for (let i = 0; i < defs.length; i++) {
      const d = new M.HwpDocument(bytes);
      try {
        d.setPageDef(0, JSON.stringify(defs[i])); d.insertText(0, 0, 0, `BODY${i} 가A🙂`);
        d.setSectionDef(0, JSON.stringify({pageNum: 7 + i, pictureNum: 11 + i, tableNum: 21 + i, equationNum: 31 + i, columnSpacing: 113 + i, defaultTabSpacing: 4007 + i, hideHeader: false, hideFooter: false}));
        d.setPageBorderFill(0, JSON.stringify({pageVariant: 'both', headerInside: i % 2 === 0, footerInside: i === 2, applyPage: i % 2 ? 'firstOnly' : 'all'}));
        for (const header of [true, false]) {d.createHeaderFooter(0, header, 0); d.insertTextInHeaderFooter(0, header, 0, 0, 0, `${header ? 'HEADER' : 'FOOTER'}${i}🙂`);}
        const part = await Zip.loadAsync(d.exportHwpx()); archive.file(`Contents/section${i}.xml`, await part.file('Contents/section0.xml').async('uint8array'));
      } finally {d.free();}
    }
    archive.file('Contents/header.xml', (await archive.file('Contents/header.xml').async('string')).replace('secCnt="1"', `secCnt="${defs.length}"`));
    let manifest = await archive.file('Contents/content.hpf').async('string');
    for (let i = 1; i < defs.length; i++) manifest = manifest.replace('</opf:manifest>', `<opf:item id="section${i}" href="Contents/section${i}.xml" media-type="application/xml"/></opf:manifest>`).replace('</opf:spine>', `<opf:itemref idref="section${i}" linear="yes"/></opf:spine>`);
    archive.file('Contents/content.hpf', manifest);
    const d = new M.HwpDocument(await archive.generateAsync({type: 'uint8array', compression: 'DEFLATE'}));
    assert.equal(d.getSectionCount(), defs.length, 'must really load every independent section');
    return d;
  } finally {seed.free();}
}
function productionClasses() {
  const command = load('engine/command.ts', ['SnapshotCommand', 'NO_TEXT_MUTATION_EFFECTS'], {'./object-props': {setObjectProps() {throw Error('unrelated object path');}}, './input-edit-invalidation': {MAX_PAGE_LOCAL_TEXT_EDIT_CHARS: 10000}});
  const {CommandHistory} = load('engine/history.ts', ['CommandHistory'], {'./command': command});
  const source = fs.readFileSync(repo + '/rhwp-studio/src/core/wasm-bridge.ts', 'utf8');
  const method = name => {const a = source.indexOf(`  ${name}(`), b = source.indexOf('\n  }\n', a); assert(a >= 0 && b > a, name); return source.slice(a, b + 4);};
  const methods = ['getSectionCount', 'getPageDef', 'setPageDef', 'saveSnapshot', 'restoreSnapshot', 'discardSnapshot'];
  const Bridge = vm.runInNewContext(stripTypeScriptTypes('class Bridge {doc;documentGeneration=1;constructor(d){this.doc=d;}' + methods.map(method).join('\n') + '}', {mode: 'transform'}) + '\nBridge');
  return {command, CommandHistory, Bridge};
}
function actualDialog(d, opened = 1) {
  const {command, CommandHistory, Bridge} = productionClasses(), bridge = new Bridge(d), history = new CommandHistory(), writes = [], events = [], pos = {sectionIndex: opened, paragraphIndex: 0, charOffset: 2};
  const set = bridge.setPageDef.bind(bridge); bridge.setPageDef = (section, def) => {writes.push({section, def: plain(def)}); return set(section, def);};
  const context = {hasDocument: true, isEditable: true, editMode: 'normal', isFormMode: false};
  const ih = {getCursorPosition: () => pos, executeOperation: op => history.execute(new command.SnapshotCommand(op.operationType, pos, pos, op.operation), bridge)};
  const dialog = new PageSetupDialog(bridge, {emit: name => events.push(name)}, opened, {getInputHandler: () => ih, getContext: () => context}); dialog.show();
  return {dialog, bridge, history, writes, events, pos, context,
    confirm: () => dialog.dialog.querySelector('.dialog-btn-primary').click(),
    cancel: () => dialog.dialog.querySelector('.dialog-footer').children[1].click(),
    free() {dialog.hide(); history.clear(bridge);}};
}
const pageDefs = d => Array.from({length: d.getSectionCount()}, (_, i) => JSON.parse(d.getPageDef(i)));
const retained = d => Array.from({length: d.getSectionCount()}, (_, i) => ({section: JSON.parse(d.getSectionDef(i)),
  borders: ['both', 'even', 'odd'].map(v => JSON.parse(d.getPageBorderFill(i, v))),
  header: JSON.parse(d.getHeaderFooter(i, true, 0)), footer: JSON.parse(d.getHeaderFooter(i, false, 0))}));
const pageSvgs = d => Array.from({length: d.pageCount()}, (_, i) => d.renderPageSvg(i));
function svgDelta(before, after) {
  assert.equal(after.length, before.length);
  return before.flatMap((svg, page) => {
    const a = svg.split('\n'), b = after[page].split('\n'); assert.equal(a.length, b.length);
    return a.flatMap((line, index) => line === b[index] ? [] : [{page, index, before: line, after: b[index]}]);
  });
}
async function existingSingleSetterHwpxDelta(M, defs, target) {
  const baseline = await multiDocument(M, defs);
  try {
    baseline.setPageDef(0, JSON.stringify(target));
    const current = pageSvgs(baseline), reopened = new M.HwpDocument(baseline.exportHwpx());
    try {
      const delta = svgDelta(current, pageSvgs(reopened));
      assert.equal(delta.length, 8, 'preserved PR139 single-setter limitation is exactly eight body glyph baselines');
      for (const change of delta) {
        assert.equal(change.page, 0);
        assert(change.before.includes('<text ') && change.after.includes('<text '));
        assert.equal(change.before.replace(/\by="[^"]*"/, 'y="baseline"'), change.after.replace(/\by="[^"]*"/, 'y="baseline"'), 'only the known baseline coordinate differs; source text/style/x/advance retained');
        const y = text => Number(text.match(/\by="([^"]*)"/)[1]);
        assert(Math.abs(y(change.before) - y(change.after) - 2 / 3) < 1e-8);
      }
      return delta;
    } finally {reopened.free();}
  } finally {baseline.free();}
}


test('actual three-section DOM Confirm applies one normal history operation preserving HF/borders/section data through both formats', candidateOnly, async () => {
  const M = await sdk(), defs = [{...original(), width: 62208}, original(), {...original(), marginTop: 6000, binding: 2}], d = await multiDocument(M, defs), f = actualDialog(d);
  try {
    const beforeDefs = pageDefs(d), beforeRetained = retained(d), body = d.getTextFileText(), beforeSvg = pageSvgs(d), beforeHwp = Buffer.from(d.exportHwp());
    assert.deepEqual(beforeDefs, defs); assert.equal(beforeRetained[1].borders[0].firstPageBorder, true); assert.equal(beforeRetained[0].borders[0].firstPageBorder, false);
    f.dialog.marginInputs.marginTop.value = '25'; f.confirm();
    const expected = {...original(), marginTop: 7087}; assert.deepEqual(pageDefs(d), [expected, expected, expected]); assert.equal(f.history.undoStack.length, 1);
    assert.deepEqual(f.writes.map(w => w.section), [0, 1, 2]); assert.deepEqual(retained(d), beforeRetained); assert.equal(d.getTextFileText(), body); assert.equal(f.pos.sectionIndex, 1);
    const afterSvg = pageSvgs(d); assert.notDeepEqual(afterSvg, beforeSvg); const afterHwp = Buffer.from(d.exportHwp());
    const legacyHwpxDelta = await existingSingleSetterHwpxDelta(M, defs, expected);
    for (const format of ['Hwp', 'Hwpx']) {
      const reopened = new M.HwpDocument(d['export' + format]());
      try {
        assert.equal(reopened.getSectionCount(), 3); assert.deepEqual(pageDefs(reopened), [expected, expected, expected]);
        assert.deepEqual(retained(reopened), beforeRetained, `${format} unique section/HF/border data retained`);
        assert.equal(reopened.getTextFileText(), body);
        if (format === 'Hwp') assert.deepEqual(pageSvgs(reopened), afterSvg, 'HWP exact changed paper rendering retained');
        else assert.deepEqual(svgDelta(afterSvg, pageSvgs(reopened)), legacyHwpxDelta, 'HWPX has exactly the existing single-setter eight-glyph baseline delta; every other SVG line remains exact');
      } finally {reopened.free();}
    }
    f.history.undo(f.bridge); assert.deepEqual(pageDefs(d), beforeDefs); assert.deepEqual(retained(d), beforeRetained); assert.deepEqual(pageSvgs(d), beforeSvg); assert.deepEqual(Buffer.from(d.exportHwp()), beforeHwp);
    f.history.redo(f.bridge); assert.deepEqual(pageDefs(d), [expected, expected, expected]); assert.deepEqual(retained(d), beforeRetained); assert.deepEqual(pageSvgs(d), afterSvg); assert.deepEqual(Buffer.from(d.exportHwp()), afterHwp);
  } finally {f.free(); d.free();}
});

test('actual untouched form intentionally unifies differing sections; exact all-equal Confirm and Cancel produce no history or bytes', candidateOnly, async () => {
  const M = await sdk(), d = await multiDocument(M, [original(), original(), {...original(), width: 59529, marginGutter: 86}]);
  let f = actualDialog(d);
  try {
    const retainedBefore = retained(d); f.confirm(); assert.equal(f.history.undoStack.length, 1); assert.deepEqual(f.writes.map(w => w.section), [2]); assert.deepEqual(pageDefs(d), [original(), original(), original()]); assert.deepEqual(retained(d), retainedBefore);
    f.free(); f = actualDialog(d); const before = Buffer.from(d.exportHwp()), svg = pageSvgs(d); f.confirm(); assert.equal(f.history.undoStack.length, 0); assert.equal(f.writes.length, 0); assert.deepEqual(Buffer.from(d.exportHwp()), before); assert.deepEqual(pageSvgs(d), svg);
    f.free(); f = actualDialog(d); f.dialog.marginInputs.marginLeft.value = '35'; f.cancel(); assert.equal(f.history.undoStack.length, 0); assert.equal(f.writes.length, 0); assert.deepEqual(Buffer.from(d.exportHwp()), before);
  } finally {f.free(); d.free();}
});

test('actual stale document configuration and forced unsupported scope leave all sections and normal history untouched', candidateOnly, async () => {
  const M = await sdk(), d = await multiDocument(M, [original(), original(), {...original(), width: 62208}]);
  try {
    for (const kind of ['generation', 'pageDef', 'new-section', 'readonly']) {
      const f = actualDialog(d); try {
        if (kind === 'generation') f.bridge.documentGeneration++;
        if (kind === 'pageDef') d.setPageDef(2, JSON.stringify({...pageDefs(d)[2], marginFooter: pageDefs(d)[2].marginFooter + 1}));
        if (kind === 'new-section') f.dialog.scopeSelect.value = 'new-section';
        if (kind === 'readonly') f.context.isEditable = false;
        const before = Buffer.from(d.exportHwp()), retainedBefore = retained(d); f.confirm();
        assert.equal(f.writes.length, 0, kind); assert.equal(f.history.undoStack.length, 0, kind); assert.deepEqual(Buffer.from(d.exportHwp()), before, kind); assert.deepEqual(retained(d), retainedBefore);
      } finally {f.free();}
    }
  } finally {d.free();}
});
