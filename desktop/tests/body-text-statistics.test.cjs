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
  // Missing implementation is an assertion failure in the red phase.
  if (!fs.existsSync(file)) return {};
  const code = stripTypeScriptTypes(fs.readFileSync(file, 'utf8'), {mode: 'transform'})
    .replace(/import\s+\{([^}]+)\}\s+from\s+(['"])(.+?)\2;/g,
      (_, bindings, quote, target) => `const {${bindings}} = require(${JSON.stringify(target)});`)
    .replace(/\bexport\s+/g, '');
  const exported = names.map(name => `${name}: typeof ${name} === 'undefined' ? undefined : ${name}`).join(',');
  return vm.runInNewContext(code + `\n({${exported}})`, {
    require: target => {assert(target in imports, `unresolved runtime import: ${target}`); return imports[target];},
    ...globals,
  });
}
function counter() {
  const api = load('core/body-text-statistics.ts', ['countBodyText']);
  assert.equal(typeof api.countBodyText, 'function', 'body text statistics collector is implemented');
  return api.countBodyText;
}
function bodySource(sections) {
  return {
    getSectionCount: () => sections.length,
    getParagraphCount: section => sections[section].length,
    getParagraphLength: (section, paragraph) => Array.from(sections[section][paragraph]).length,
    getTextRange(section, paragraph, offset, length) {
      assert.equal(offset, 0);
      assert.equal(length, Array.from(sections[section][paragraph]).length);
      return sections[section][paragraph];
    },
  };
}

// Wrong UTF-16 length, trimming or grapheme segmentation changes these literal counts.
test('counts codepoints without normalizing Korean, supplementary emoji or combining marks', () => {
  const result = counter()(bodySource([['가😀e\u0301가']]));
  assert.equal(result.charactersWithSpaces, 6);
  assert.equal(result.charactersWithoutSpaces, 6);
  assert.equal(result.paragraphs, 1);
});
test('counts one LF between all body paragraphs including empty paragraphs and section boundaries', () => {
  const result = counter()(bodySource([['가 나', ''], [], ['A\tB\u00a0\u3000\nC']]));
  assert.equal(result.charactersWithSpaces, 12); // 3 + 0 + 7 + two paragraph boundaries.
  assert.equal(result.charactersWithoutSpaces, 5);
  assert.equal(result.paragraphs, 3);
});
test('empty document and one empty paragraph add no trailing paragraph boundary', () => {
  for (const sections of [[], [[]], [['']]]) {
    const result = counter()(bodySource(sections));
    assert.equal(result.charactersWithSpaces, 0);
    assert.equal(result.charactersWithoutSpaces, 0);
    assert.equal(result.paragraphs, sections[0]?.length ?? 0);
  }
});
test('a read failure propagates instead of returning plausible partial totals', () => {
  const source = bodySource([['본문', 'later']]);
  source.getTextRange = (_, paragraph) => {if (paragraph === 1) throw Error('read failed'); return '본문';};
  assert.throws(() => counter()(source), /read failed/);
});

function uiFixture(sections = [['가 나', '😀']]) {
  const document = {activeElement: null, handlers: new Map(),
    createElement: tag => new Element(tag),
    addEventListener(type, handler) {
      if (!this.handlers.has(type)) this.handlers.set(type, new Set());
      this.handlers.get(type).add(handler);
    },
    removeEventListener(type, handler) {this.handlers.get(type)?.delete(handler);},
  };
  class Element {
    children = []; attributes = {}; handlers = new Map(); style = {}; textContent = ''; className = '';
    constructor(tag = 'div') {this.tagName = tag.toUpperCase();}
    appendChild(child) {this.children.push(child); child.parent = this; return child;}
    append(...children) {children.forEach(child => this.appendChild(child));}
    setAttribute(name, value) {this.attributes[name] = value;}
    addEventListener(type, handler) {this.handlers.set(type, handler);}
    contains(target) {return this === target || this.children.some(child => child.contains(target));}
    closest() {return null;}
    get isConnected() {return document.body.contains(this);}
    focus() {document.activeElement = this;}
    click() {this.handlers.get('click')?.();}
    remove() {this.parent.children = this.parent.children.filter(child => child !== this);}
  }
  document.body = new Element('body');
  const editor = document.body.appendChild(new Element('textarea')); editor.focus();
  const focusCalls = [];
  const services = {wasm: {...bodySource(sections), documentGeneration: 1, hasLoadedDocument: () => true},
    getInputHandler: () => ({focus() {focusCalls.push('editor'); editor.focus();}})};
  const api = load('ui/body-text-statistics-dialog.ts', ['showBodyTextStatistics', 'closeBodyTextStatistics'], {
    '../core/body-text-statistics': {countBodyText: counter()},
  }, {document, HTMLElement: Element, HTMLButtonElement: Element});
  assert.equal(typeof api.showBodyTextStatistics, 'function', 'body statistics dialog is implemented');
  const all = (element = document.body) => [element, ...element.children.flatMap(child => all(child))];
  const closeButton = () => all().find(element => element.tagName === 'BUTTON');
  const dialog = () => all().find(element => element.attributes.role === 'dialog');
  const text = () => all().map(element => element.textContent).join('\n');
  function key(key, extra = {}) {
    const event = {key, prevented: false, stopped: false, isComposing: false,
      preventDefault() {this.prevented = true;}, stopPropagation() {this.stopped = true;}, ...extra};
    for (const handler of document.handlers.get('keydown') ?? []) handler(event);
    return event;
  }
  return {api, services, document, editor, all, dialog, closeButton, text, key, focusCalls};
}

test('dialog presents totals with body-only scope and never renders body text as HTML', () => {
  const f = uiFixture([['<img onerror=alert(1)>']]);
  f.api.showBodyTextStatistics(f.services);
  assert.equal(f.dialog().attributes['aria-modal'], 'true');
  assert.equal(f.dialog().attributes['aria-label'], '본문 글자 수');
  const content = f.text();
  for (const label of ['공백 포함', '공백 제외', '본문 문단', '최상위', '표', '캡션', '글상자', '머리말', '꼬리말', '각주', '미주', '코드 포인트', '문단 사이']) assert(content.includes(label), label);
  assert(!content.includes('<img'));
  assert(f.all().some(element => element.tagName === 'DD' && element.textContent === '22'));
  assert.equal(f.document.activeElement, f.closeButton());
  f.closeButton().click();
  assert.equal(f.dialog(), undefined);
  assert.equal(f.document.activeElement, f.editor);
});
test('modal traps Tab, isolates editor keys, ignores composing Escape and closes on Escape', () => {
  const f = uiFixture(); f.api.showBodyTextStatistics(f.services);
  const close = f.closeButton();
  const content = f.all().find(element => element.attributes.role === 'region');
  assert.equal(content.tabIndex, 0);
  const tab = f.key('Tab');
  assert(tab.stopped && tab.prevented); assert.equal(f.document.activeElement, content);
  const scroll = f.key('PageDown'); assert(scroll.stopped && !scroll.prevented);
  f.key('Tab'); assert.equal(f.document.activeElement, close);
  f.key('Tab', {shiftKey: true}); assert.equal(f.document.activeElement, content);
  f.key('Tab', {shiftKey: true}); assert.equal(f.document.activeElement, close);
  const typing = f.key('x'); assert(typing.stopped && typing.prevented);
  f.key('Escape', {isComposing: true}); assert(f.dialog());
  f.key('Escape', {keyCode: 229}); assert(f.dialog());
  const escape = f.key('Escape'); assert(escape.stopped && escape.prevented);
  assert.equal(f.dialog(), undefined); assert.equal(f.document.activeElement, f.editor);
  assert.equal(f.document.handlers.get('keydown').size, 0);
  assert.equal(f.document.handlers.get('focusin').size, 0);
});
test('focus escape is contained and Enter/Space close only without command modifiers', () => {
  for (const key of ['Enter', ' ']) {
    const f = uiFixture(); f.api.showBodyTextStatistics(f.services);
    f.editor.focus();
    for (const handler of f.document.handlers.get('focusin')) handler();
    assert.equal(f.document.activeElement, f.closeButton());
    f.key(key, {ctrlKey: true}); assert(f.dialog());
    f.key(key); assert.equal(f.dialog(), undefined);
    assert.equal(f.document.activeElement, f.editor);
  }
});
test('duplicate open keeps one modal and reopening reads current document text', () => {
  const f = uiFixture(); f.api.showBodyTextStatistics(f.services); f.api.showBodyTextStatistics(f.services);
  assert.equal(f.all().filter(element => element.attributes.role === 'dialog').length, 1);
  f.closeButton().click();
  f.services.wasm.getTextRange = () => 'changed';
  f.api.showBodyTextStatistics(f.services);
  assert(f.all().some(element => element.tagName === 'DD' && element.textContent === '15'));
  f.closeButton().click();
});
test('failed reads show an error without partial numbers and no document creates no modal', () => {
  const f = uiFixture();
  f.services.wasm.hasLoadedDocument = () => false;
  f.api.showBodyTextStatistics(f.services); assert.equal(f.dialog(), undefined);
  f.services.wasm.hasLoadedDocument = () => true;
  f.services.wasm.getTextRange = () => {throw Error('read failed');};
  f.api.showBodyTextStatistics(f.services);
  assert(f.text().includes('집계하지 못했습니다'));
  assert.equal(f.all().filter(element => element.tagName === 'DD').length, 0);
  f.closeButton().click();
});
test('document replacement dismisses the stale snapshot on interaction without restoring old focus', () => {
  const f = uiFixture(); f.api.showBodyTextStatistics(f.services);
  f.services.wasm.documentGeneration++;
  f.key('Tab');
  assert.equal(f.dialog(), undefined);
  assert.notEqual(f.document.activeElement, f.editor);
  assert.deepEqual(f.focusCalls, []);
});
test('host document transition closes the modal and removes listeners without restoring old editor focus', () => {
  const f = uiFixture(); f.api.showBodyTextStatistics(f.services);
  assert.equal(typeof f.api.closeBodyTextStatistics, 'function');
  f.api.closeBodyTextStatistics();
  assert.equal(f.dialog(), undefined);
  assert.notEqual(f.document.activeElement, f.editor);
  assert.deepEqual(f.focusCalls, []);
  assert.equal(f.document.handlers.get('keydown').size, 0);
  assert.equal(f.document.handlers.get('focusin').size, 0);
  f.api.closeBodyTextStatistics(); // No open modal is a harmless host transition.
  f.api.showBodyTextStatistics(f.services); assert(f.dialog()); f.closeButton().click();
});

test('tool command opens a dialog for any loaded document including read-only and form contexts', () => {
  const f = uiFixture();
  const {toolCommands} = load('command/commands/tool.ts', ['toolCommands'], {
    '../../ui/options-dialog': {OptionsDialog: class {}},
    '../../ui/document-diagnostics-dialog': {},
    '../../ui/toast': {},
    '../../ui/body-text-statistics-dialog': f.api,
  });
  const command = toolCommands.find(command => command.id === 'tool:body-text-statistics');
  assert(command, 'body text statistics command is registered');
  assert.equal(command.opensDialog, true);
  for (const patch of [{}, {isEditable: false}, {isFormMode: true}, {hasSelection: true}]) {
    assert.equal(command.canExecute({hasDocument: true, ...patch}), true);
  }
  assert.equal(command.canExecute({hasDocument: false}), false);
  command.execute(f.services); assert(f.dialog()); f.closeButton().click();
});

test('existing WASM excludes table cell text and statistics preserve exported document bytes', async () => {
  const count = counter();
  const engine = process.env.GEULGYEOL_QA_ENGINE_DIR || path.join(root, 'pkg');
  const {initSync, HwpDocument} = await import(pathToFileURL(path.join(engine, 'rhwp.js')).href);
  initSync({module: fs.readFileSync(path.join(engine, 'rhwp_bg.wasm'))});
  const doc = HwpDocument.createEmpty();
  try {
    doc.insertText(0, 0, 0, '본문😀');
    const table = JSON.parse(doc.createTable(0, 0, 3, 1, 1));
    assert.equal(table.ok, true);
    doc.insertTextInCell(0, table.paraIdx, table.controlIdx, 0, 0, 0, '집계에서 제외되는 표 안 텍스트'.repeat(20));
    const before = Buffer.from(doc.exportHwp());
    const result = count(doc);
    assert.equal(result.charactersWithSpaces, 6);
    assert.equal(result.charactersWithoutSpaces, 3);
    assert.equal(result.paragraphs, 4);
    assert.deepEqual(Buffer.from(doc.exportHwp()), before);
  } finally {doc.free();}
});
