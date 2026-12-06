import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const src = new URL('../src/command/', import.meta.url);
function load(name, dependencies = {}) {
  const source = stripTypeScriptTypes(fs.readFileSync(new URL(name, src), 'utf8'), { mode: 'transform' });
  const imports = [...source.matchAll(/^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?/gm)];
  const bindings = imports.map(([, names, from]) => {
    assert(from in dependencies, `Unexpected runtime dependency: ${from}`);
    return `const {${names.replace(/\bas\b/g, ':')}} = dependencies[${JSON.stringify(from)}];`;
  }).join('\n');
  const exports = [...source.matchAll(/\bexport (?:function|const) (\w+)/g)].map(match => match[1]);
  const code = source.replace(/^import[\s\S]*?;\s*$/gm, '').replace(/\bexport (?=function|const)/g, '');
  return new Function('dependencies', bindings + '\n' + code + `\nreturn {${exports.join(',')}};`)(dependencies);
}
const { buildPrintTextPlan } = load('print-text-plan.ts');
const pages = load('print-pages.ts');
const { preparePrintPage } = load('print-preparation.ts', {
  './print-pages': pages, './print-text-plan': { buildPrintTextPlan },
});

function run(id = 9, text = 'A🙂e\u0301 ') {
  assert.equal(text, 'A🙂e\u0301 ', 'fixture ranges are hand checked for this string');
  const source = { id, utf8Range: { start: 0, end: 9 }, utf16Range: { start: 0, end: 6 }, stableSourceKey: `section:0/para:${id}/char:0` };
  const clusters = [[0, 1, 0, 1, 0, 7], [1, 5, 1, 3, 7, 8], [5, 8, 3, 5, 15, 6], [8, 9, 5, 6, 21, 4]].map(([a,b,c,d,x,dx]) => ({
    sourceRangeUtf8: { start: a, end: b }, textRangeUtf8: { start: a, end: b }, textRangeUtf16: { start: c, end: d },
    projection: 'verbatim', origin: { x, y: 0 }, advance: { dx, dy: 0 },
  }));
  return { type: 'textRun', bbox: { x: 100, y: 200, width: 25, height: 15 }, text, baseline: 12, rotation: 0,
    isVertical: false, orientation: 'horizontal', projectionKind: 'verbatim', clusterBasis: 'legacyPosition', source,
    placement: { runToPage: { a: 1, b: 0, c: 0, d: 1, e: 100.123456, f: 212.987654 }, baselineY: 0 },
    clusters, positions: [0,7,15,21,21,25], style: { fontFamily: 'Fixture face', fontSize: 15, color: '#000000' },
    isParaEnd: true, isLineBreakEnd: false, charOverlap: null };
}
const bounds = { x: 0, y: 0, width: 600, height: 800 };
const leaf = ops => ({ kind: 'leaf', bounds: { ...bounds }, ops });
const group = (kind, children) => ({ kind: 'group', bounds: { ...bounds }, groupKind: { kind }, children });
function tree(runs = [run()]) {
  return { profile: 'print', pageWidth: 600, pageHeight: 800, root: group('body', runs.map(op => leaf([op]))),
    textSources: runs.map(op => ({ ...structuredClone(op.source), text: op.text,
      annotations: [{ kind: 'paragraphEnd', offsetUtf8: 9, offsetUtf16: 6 }] })) };
}
const ready = input => {
  const result = buildPrintTextPlan(input);
  assert.equal(result.status, 'supported', JSON.stringify(result));
  return result.plan;
};
function unsupported(input, code) {
  const before = structuredClone(input), result = buildPrintTextPlan(input);
  assert.equal(result.status, 'unsupported');
  assert(result.issues.some(issue => issue.code === code), JSON.stringify(result));
  assert.equal(result.plan, undefined, 'a rejected page must not expose a usable partial plan');
  assert.deepEqual(input, before, 'validation never mutates input');
}

test('a supported source contract makes no font, visual-fidelity or logical reading-order claim', () => {
  const plan = ready(tree());
  assert.equal(plan.fontPortability, 'unverified');
  assert.equal(plan.visualFidelity, 'unverified');
  assert.equal(plan.logicalReadingOrder, 'unverified');
});

// Sorting by coordinates or stable key would reverse these deliberately supplied sources.
test('source-table order and painter index survive reversed coordinates and lexical keys', () => {
  const a = run(10), b = run(2); b.bbox.y = 10; b.placement.runToPage.f = 22;
  const input = tree([b, a]); input.textSources.reverse();
  const plan = ready(input);
  assert.deepEqual(plan.runs.map(r => [r.source.id, r.paintIndex]), [[10, 1], [2, 0]]);
  assert.deepEqual(plan.sourceOrder, [10, 2]);
  assert.equal(plan.order, 'sourceTable');
  assert.equal(plan.logicalReadingOrder, 'unverified');
});
test('whitespace, style splits and paragraph annotations survive without normalization', () => {
  const input = tree([run(0), run(1)]); input.root.children[1].ops[0].style.bold = true;
  const plan = ready(input);
  assert.equal(plan.runs.map(r => r.text).join(''), 'A🙂e\u0301 A🙂e\u0301 ');
  assert.equal(plan.runs[1].style.bold, true);
  assert.deepEqual(plan.runs[0].annotations, [{ kind: 'paragraphEnd', offsetUtf8: 9, offsetUtf16: 6 }]);
});
test('Unicode cluster byte and UTF16 boundaries preserve emoji and a combining cluster', () => {
  const plan = ready(tree()), r = plan.runs[0];
  assert.deepEqual(r.clusters[1].textRangeUtf16, { start: 1, end: 3 });
  assert.deepEqual(r.clusters[2].textRangeUtf8, { start: 5, end: 8 });
  assert.equal(r.text.slice(3, 5), 'e\u0301');
  assert.deepEqual(r.clusters.map(c => c.origin.x), [0, 7, 15, 21]);
});
test('fractional placement, nested clips and container context are copied without rounding', () => {
  const input = tree(), bodyClip = { x: 10, y: 20, width: 580, height: 760 }, cellClip = { x: 100, y: 200, width: 30, height: 20 };
  input.root = group('column', [{ kind: 'clipRect', bounds, clip: bodyClip, clipKind: 'body', child:
    group('tableCell', [{ kind: 'clipRect', bounds, clip: cellClip, clipKind: 'tableCell', child: input.root }]) }]);
  const plan = ready(input), r = plan.runs[0];
  assert.deepEqual(r.context.map(c => c.kind), ['column', 'tableCell', 'body']);
  assert.deepEqual(r.clips, [{ kind: 'body', bounds: bodyClip }, { kind: 'tableCell', bounds: cellClip }]);
  assert.equal(r.placement.runToPage.e, 100.123456);
  r.placement.runToPage.e = 0; r.clusters[0].origin.x = 99; r.clips[0].bounds.x = 99;
  assert.equal(input.root.children[0].clip.x, 10);
  assert.equal(input.root.children[0].child.children[0].child.children[0].ops[0].placement.runToPage.e, 100.123456);
});
test('shadow styles and visual glyph variants do not duplicate semantic source', () => {
  const input = tree(), op = input.root.children[0].ops[0];
  op.style.shadowType = 1; op.style.shadowOffsetX = 2; op.style.shadowOffsetY = 3;
  op.variant = { equivalenceGroup: 'v', variantKind: 'textRun', isDefaultFallback: true };
  input.root.children[0].ops.push({ type: 'glyphRun', source: structuredClone(op.source), variant: { equivalenceGroup: 'v', variantKind: 'glyphRun' } });
  const plan = ready(input);
  assert.equal(plan.runs.length, 1); assert.equal(plan.runs[0].text, 'A🙂e\u0301 ');
  assert.equal(plan.runs[0].style.shadowOffsetX, 2);
});
for (const [label, mutate, code] of [
  ['wrong profile', t => { t.profile = 'screen'; }, 'profile'],
  ['absent source table', t => { delete t.textSources; }, 'sourceTable'],
  ['different source text', t => { t.textSources[0].text = 'different'; }, 'sourceMismatch'],
  ['missing source UTF8 range', t => { delete t.textSources[0].utf8Range; }, 'sourceTable'],
  ['missing source UTF16 range', t => { delete t.textSources[0].utf16Range; }, 'sourceTable'],
  ['duplicate source run', t => { t.root.children.push(structuredClone(t.root.children[0])); }, 'duplicateSource'],
  ['missing source run', t => { t.root.children = []; }, 'missingSource'],
  ['display projection', t => { t.root.children[0].ops[0].displayText = 'different'; }, 'projection'],
  ['nonverbatim cluster', t => { t.root.children[0].ops[0].clusters[0].projection = 'expanded'; }, 'projection'],
  ['split UTF8 sequence', t => { t.root.children[0].ops[0].clusters[1].textRangeUtf8.end = 3; }, 'clusters'],
  ['split UTF16 surrogate', t => { t.root.children[0].ops[0].clusters[1].textRangeUtf16.end = 2; }, 'clusters'],
  ['missing cluster', t => { t.root.children[0].ops[0].clusters.splice(1, 1); }, 'clusters'],
  ['malformed cluster array', t => { t.root.children[0].ops[0].clusters = {}; }, 'clusters'],
  ['null cluster', t => { t.root.children[0].ops[0].clusters[0] = null; }, 'clusters'],
  ['orphan glyph variant', t => { t.root.children[0].ops.push({ type: 'glyphRun', source: { id: 98 } }); }, 'sourceMismatch'],
  ['glyph variant outside source range', t => {
    const source = structuredClone(t.textSources[0]); source.utf8Range = { start: 100, end: 101 };
    t.root.children[0].ops.push({ type: 'glyphRun', source });
  }, 'sourceMismatch'],
  ['outline variant with mismatched UTF16 range', t => {
    const source = structuredClone(t.textSources[0]); source.utf16Range = { start: 0, end: 2 };
    t.root.children[0].ops.push({ type: 'glyphOutline', source });
  }, 'sourceMismatch'],
  ['unmapped visible text', t => { t.root.children[0].ops.push({ type: 'footnoteMarker', text: '1', bbox: bounds }); }, 'textOp'],
  ['nonfinite placement', t => { t.root.children[0].ops[0].placement.runToPage.e = Infinity; }, 'placement'],
  ['invalid clip', t => { t.root = { kind: 'clipRect', bounds, clip: { ...bounds, width: -1 }, clipKind: 'body', child: t.root }; }, 'clip'],
]) test(`unsupported ${label} returns explicit issues without a partial plan`, () => { const input = tree(); mutate(input); unsupported(input, code); });

test('an empty source table produces a supported empty text plan without inventing source text', () => {
  const plan = ready(tree([]));
  assert.deepEqual(plan.sourceOrder, []); assert.deepEqual(plan.runs, []);
});

test('normal production page preparation makes no extra layer query', () => {
  const calls = [], wasm = {
    renderPageSvgWithProfile: (...args) => { calls.push(['svg', ...args]); return '<svg/>'; },
    getPageInfo: i => { calls.push(['info', i]); return { width: 600, height: 800 }; },
    getPageLayerTreeObject: () => { throw Error('normal printing must not request an extra layer tree'); },
  };
  const page = preparePrintPage(wasm, 2);
  assert.equal(page.svg, '<svg/>'); assert.equal(page.textPlan, undefined);
  assert.deepEqual(calls, [['svg', 2, 'print'], ['info', 2]]);
});
test('opt-in production preflight retains exact SVG and page geometry with the semantic result', () => {
  const input = tree(), calls = [], wasm = {
    renderPageSvgWithProfile: () => '<svg>unchanged</svg>', getPageInfo: () => ({ width: 600, height: 800 }),
    getPageLayerTreeObject: (...args) => { calls.push(args); return input; },
  };
  const plain = preparePrintPage(wasm, 0), checked = preparePrintPage(wasm, 0, { preflightText: true });
  const { textPlan, ...rest } = checked;
  assert.deepEqual(rest, plain); assert.equal(textPlan.status, 'supported');
  assert.equal(textPlan.plan.runs[0].text, 'A🙂e\u0301 ');
  assert.deepEqual(calls, [[0, 'print']]);
});
test('unavailable opt-in layer query is explicit and does not prevent existing SVG printing', () => {
  const wasm = { renderPageSvgWithProfile: () => '<svg/>', getPageInfo: () => ({ width: 600, height: 800 }),
    getPageLayerTreeObject: () => { throw Error('private source details must not leak'); } };
  const page = preparePrintPage(wasm, 0, { preflightText: true });
  assert.equal(page.svg, '<svg/>'); assert.equal(page.textPlan.status, 'unsupported');
  assert.deepEqual(page.textPlan.issues, [{ code: 'layerQuery' }]);
  assert(!JSON.stringify(page.textPlan).includes('private'));
});

test('the real multi-page production loop uses default preparation without extra layer queries', async () => {
  const source = fs.readFileSync(new URL('commands/file.ts', src), 'utf8');
  const start = source.indexOf('async function preparePrintPages(');
  const end = source.indexOf('\n}\n', start) + 2;
  assert(start >= 0 && end > start);
  const code = stripTypeScriptTypes(source.slice(start, end), { mode: 'transform' });
  const prepare = new Function('preparePrintPage', code + '; return preparePrintPages;')(preparePrintPage);
  const calls = [], progress = [], wasm = {
    pageCount: 2,
    renderPageSvgWithProfile: (i, profile) => { calls.push(['svg', i, profile]); return `<svg data-page="${i}"/>`; },
    getPageInfo: i => { calls.push(['info', i]); return { width: 600, height: 800 }; },
    getPageLayerTreeObject: () => { throw Error('unexpected extra query'); },
  };
  const result = await prepare({ wasm }, 'print', (...value) => progress.push(value));
  assert.deepEqual(result.map(page => page.svg), ['<svg data-page="0"/>', '<svg data-page="1"/>']);
  assert(result.every(page => page.textPlan === undefined));
  assert.deepEqual(progress, [[1,2], [2,2]]);
  assert.deepEqual(calls, [['svg',0,'print'], ['info',0], ['svg',1,'print'], ['info',1]]);
});
