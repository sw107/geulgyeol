// All documents, commands and CPU surfaces stay in memory. No file cleanup.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {stripTypeScriptTypes} = require('node:module');
const repo = path.resolve(__dirname, '../..');
const pkg = process.env.GEULGYEOL_TABLE_ZONE_ENGINE;
const oldPkg = process.env.GEULGYEOL_TABLE_ZONE_BASE_ENGINE;
const onlyCandidate = {skip: !pkg ? 'Set GEULGYEOL_TABLE_ZONE_ENGINE to source-built candidate' : false};
const cache = new Map();
async function sdk(directory) {
  if (!cache.has(directory)) cache.set(directory, (async () => {
    const M = await import(pathToFileURL(fs.realpathSync(path.join(directory, 'rhwp.js'))));
    M.initSync({module: fs.readFileSync(path.join(directory, 'rhwp_bg.wasm'))}); return M;
  })());
  return cache.get(directory);
}
const keys = ['borderLeft', 'borderRight', 'borderTop', 'borderBottom'];
const colors = ['#123456', '#2468ac', '#7351a9', '#13579b'];
const none = () => ({type: 0, width: 0, color: '#000000'});
const patch = () => ({borderLeft: {type: 1, width: 0, color: colors[0]},
  borderRight: {type: 1, width: 3, color: colors[1]}, borderTop: {type: 1, width: 4, color: colors[2]},
  borderBottom: {type: 1, width: 6, color: colors[3]}, fillType: 'none'});
function fixture(M, options = {}) {
  const d = M.HwpDocument.createEmpty(); d.createBlankDocument();
  const t = JSON.parse(d.createTable(0, 0, 0, 2, 2)), args = [0, t.paraIdx, t.controlIdx];
  d.insertTextInCell(...args, 0, 0, 0, '보존 A🙂');
  // Explicitly remove competing outer ownership; the original bug fixture's
  // visible table BF is deliberately outside this bounded completion.
  d.setTableProperties(...args, JSON.stringify({...Object.fromEntries(keys.map(k => [k, none()])), fillType: 'none'}));
  for (let i = 0; i < 4; i++) d.setCellProperties(...args, i, '{"borderFillId":0}');
  if (options.merged) d.mergeTableCells(...args, 0, 0, 0, 1);
  const range = options.full ? [0, 0, 1, 1] : [0, 0, 0, 1];
  const set = p => JSON.parse(d.setCellZoneProperties(...args, ...range, JSON.stringify(p)));
  set(options.props ?? patch());
  return {d, args, set, range};
}
function ops(d, page = 0) {
  const out = [];
  const visit = n => {if (!n || typeof n !== 'object') return; if (Array.isArray(n.ops)) out.push(...n.ops); for (const [key, v] of Object.entries(n)) if (key !== 'ops' && v && typeof v === 'object') Array.isArray(v) ? v.forEach(visit) : visit(v);};
  visit(JSON.parse(d.getPageLayerTree(page))); return out;
}
const perimeter = d => ops(d).filter(op => op.type === 'line' && colors.includes(op.style?.color));
const own = (d, args, count) => Array.from({length: count}, (_, i) => JSON.parse(d.getCellOwnProperties(...args, i)));
function method(source, name) {
  const start = source.indexOf(`  ${name}(`) >= 0 ? source.indexOf(`  ${name}(`) : source.indexOf(`  private ${name}(`);
  const end = source.indexOf('\n  }\n', start); assert(start >= 0 && end > start, name); return source.slice(start, end + 4);
}
function commandClasses() {
  const source = fs.readFileSync(repo + '/rhwp-studio/src/engine/command.ts', 'utf8');
  const start = source.indexOf('export class SetCellBorderFillCommand '), end = source.indexOf('\n}\n', start);
  const constant = source.slice(source.indexOf('export const NO_TEXT_MUTATION_EFFECTS:'), source.indexOf('export const IMMEDIATE_TEXT_MUTATION_EFFECTS:'));
  const history = fs.readFileSync(repo + '/rhwp-studio/src/engine/history.ts', 'utf8');
  const stripped = stripTypeScriptTypes(constant + source.slice(start, end + 3) + '\n' + history, {mode: 'transform'})
    .replace(/^import[\s\S]*?;\s*$/gm, '').replace(/\bexport\s+/g, '');
  const classes = new Function(stripped + '\nreturn {SetCellBorderFillCommand,CommandHistory};')();
  const bridge = fs.readFileSync(repo + '/rhwp-studio/src/core/wasm-bridge.ts', 'utf8');
  const names = ['hasCellBorderFillInverse', 'setCellZoneProperties', 'captureSectionRaw', 'restoreSectionRaw', 'discardSectionRaw', 'applyCellBorderFillIds', 'removeBorderFillTails'];
  classes.Bridge = new Function(stripTypeScriptTypes('class Bridge {doc;constructor(doc){this.doc=doc;}' + names.map(n => method(bridge, n)).join('\n') + '}', {mode: 'transform'}) + '\nreturn Bridge;')();
  return classes;
}

test('actual source WASM emits one exact zone perimeter; source/content/background/diagonal/inside paint survives', onlyCandidate, async () => {
  const M = await sdk(pkg), P = patch();
  Object.assign(P, {fillType: 'solid', fillColor: '#ddeeaa', patternColor: '#663300', patternType: 2,
    diagonalLine: 3, diagonalSlash: 2, diagonalWidth: 4, diagonalColor: '#773344'});
  const f = fixture(M, {props: P});
  try {
    const allOwn = own(f.d, f.args, 4), text = f.d.getTextFileText(), dims = f.d.getTableCellBboxes(...f.args), before = Buffer.from(f.d.exportHwp());
    assert(allOwn.every(p => p.borderFillId === 0));
    const edges = perimeter(f.d); assert.equal(edges.length, 4, 'four lines over one two-cell zone, no internal edge');
    assert.deepEqual(edges.map(e => e.style.color).sort(), [...colors].sort());
    const widths = Object.fromEntries(edges.map(e => [e.style.color, e.style.width]));
    assert.deepEqual(widths, {'#7351a9': 1, '#13579b': 1.5, '#123456': 0.4, '#2468ac': 0.75});
    const left = edges.find(e => e.style.color === colors[0]), right = edges.find(e => e.style.color === colors[1]);
    const top = edges.find(e => e.style.color === colors[2]), bottom = edges.find(e => e.style.color === colors[3]);
    assert.equal(left.x1, left.x2); assert.equal(right.x1, right.x2); assert.equal(top.y1, top.y2); assert.equal(bottom.y1, bottom.y2);
    assert.equal(left.x1, top.x1); assert.equal(right.x1, top.x2); assert.equal(bottom.x1, top.x1); assert.equal(bottom.x2, top.x2);
    assert(Math.abs(top.y1 - left.y1 - 0.55) < 0.002, 'existing Body-top stroke inset retained');
    assert.equal(left.y2, bottom.y1); assert.equal(right.y2, bottom.y1);
    const svg = f.d.renderPageSvg(0); for (const c of colors) assert(svg.includes(c));
    assert(svg.includes('#ddeeaa')); assert(svg.includes('#663300')); assert(svg.includes('#773344'));
    const nonEdges = ops(f.d).filter(op => !(op.type === 'line' && colors.includes(op.style?.color)));
    if (oldPkg) {
      const base = fixture(await sdk(oldPkg), {props: P});
      try {assert.deepEqual(nonEdges, ops(base.d), 'all preexisting content/background/diagonal paint is byte-equivalent to baseline ops');}
      finally {base.d.free();}
    }
    const changed = patch(); Object.assign(changed, P, {borderLeft: {...P.borderLeft, color: '#b2468a'}}); f.set(changed);
    assert(f.d.renderPageSvg(0).includes('#b2468a')); assert(!f.d.renderPageSvg(0).includes('#123456'));
    assert.deepEqual(ops(f.d).filter(op => !(op.type === 'line' && [...colors, '#b2468a'].includes(op.style?.color))), nonEdges);
    assert.deepEqual(own(f.d, f.args, 4), allOwn); assert.equal(f.d.getTextFileText(), text); assert.equal(f.d.getTableCellBboxes(...f.args), dims);
    assert.notDeepEqual(Buffer.from(f.d.exportHwp()), before, 'only explicit zone edit changes saved state');
  } finally {f.d.free();}
});

test('actual merged-inside zone preserves None sides and full-span endpoints without duplicate/internal strokes', onlyCandidate, async () => {
  const M = await sdk(pkg), P = patch(); P.borderRight = {type: 0, width: 15, color: colors[1]}; P.borderTop = {type: 0, width: 15, color: colors[2]};
  const f = fixture(M, {props: P, merged: true});
  try {
    const before = own(f.d, f.args, 3), geometry = f.d.getTableCellBboxes(...f.args);
    const edges = perimeter(f.d); assert.equal(edges.length, 2); assert.deepEqual(edges.map(e => e.style.color).sort(), [colors[0], colors[3]].sort());
    assert.equal(edges.find(e => e.style.color === colors[0]).x1, edges.find(e => e.style.color === colors[3]).x1);
    assert.deepEqual(own(f.d, f.args, 3), before); assert.equal(f.d.getTableCellBboxes(...f.args), geometry);
    for (const c of colors.slice(1, 3)) assert(!f.d.renderPageSvg(0).includes(c), 'None ignores retained width/color');
  } finally {f.d.free();}
});

test('production zone command/history restores exact HWP bytes, SVG/paint and both public format reopens', onlyCandidate, async () => {
  const M = await sdk(pkg), f = fixture(M), {SetCellBorderFillCommand, CommandHistory, Bridge} = commandClasses();
  const bridge = new Bridge(f.d), history = new CommandHistory();
  try {
    const ownBefore = own(f.d, f.args, 4), text = f.d.getTextFileText(), before = Buffer.from(f.d.exportHwp()), svg = f.d.renderPageSvg(0), paint = ops(f.d);
    const P = patch(); P.borderLeft.color = '#aa1144';
    const command = new SetCellBorderFillCommand(...f.args, {kind: 'zone', range: {startRow: 0, startCol: 0, endRow: 0, endCol: 1}}, P, {sectionIndex: 0, paragraphIndex: f.args[1], charOffset: 0});
    history.execute(command, bridge); assert(history.canUndo()); const after = f.d.renderPageSvg(0), afterPaint = ops(f.d);
    assert(after.includes('#aa1144')); assert.notEqual(after, svg); assert.deepEqual(own(f.d, f.args, 4), ownBefore);
    for (const format of ['Hwp', 'Hwpx']) {
      const reopened = new M.HwpDocument(f.d['export' + format]());
      try {
        assert.equal(reopened.getTextFileText(), text);
        assert.equal(JSON.parse(reopened.getCellProperties(...f.args, 0)).borderLeft.color, '#aa1144');
        assert(own(reopened, f.args, 4).every(p => p.borderFillId === 0));
        assert(reopened.renderPageSvg(0).includes('#aa1144'), `${format} actually paints retained perimeter`);
        const edges = ops(reopened).filter(op => op.type === 'line' && [...colors, '#aa1144'].includes(op.style?.color));
        assert.equal(edges.length, 4); assert.deepEqual(edges, afterPaint.filter(op => op.type === 'line'), `${format} exact paint geometry/style/bounds retained`);
      } finally {reopened.free();}
    }
    history.undo(bridge); assert.deepEqual(Buffer.from(f.d.exportHwp()), before); assert.equal(f.d.renderPageSvg(0), svg); assert.deepEqual(ops(f.d), paint);
    history.redo(bridge); assert.equal(f.d.renderPageSvg(0), after); assert.deepEqual(ops(f.d), afterPaint);
  } finally {history.clear(bridge); f.d.free();}
});

test('unsupported own/outer/multiple/cross-merge/spacing and page fragments retain exact baseline SVG and paint', {
  skip: !pkg || !oldPkg ? 'Set candidate and GEULGYEOL_TABLE_ZONE_BASE_ENGINE for independent baseline comparison' : false,
}, async () => {
  const M = await sdk(pkg), B = await sdk(oldPkg);
  for (const kind of ['own-none', 'own-visible', 'outer', 'multiple', 'overlap', 'merge-crossing', 'spacing', 'fragment']) {
    const make = engine => {
      const f = fixture(engine);
      if (kind === 'own-none') f.d.setCellProperties(...f.args, 3, JSON.stringify(Object.fromEntries(keys.map(k => [k, none()]))));
      if (kind === 'own-visible') f.d.setCellProperties(...f.args, 3, JSON.stringify({borderLeft: {type: 1, width: 3, color: '#ac2211'}}));
      if (kind === 'outer') {f.d.setTableProperties(...f.args, JSON.stringify({borderLeft: {type: 1, width: 3, color: '#ac2211'}})); for (let i = 0; i < 4; i++) f.d.setCellProperties(...f.args, i, '{"borderFillId":0}');}
      if (kind === 'multiple') f.d.setCellZoneProperties(...f.args, 1, 0, 1, 1, JSON.stringify(patch()));
      if (kind === 'overlap') f.d.setCellZoneProperties(...f.args, 0, 0, 1, 0, JSON.stringify(patch()));
      if (kind === 'merge-crossing') f.d.mergeTableCells(...f.args, 0, 0, 1, 0);
      if (kind === 'spacing') f.d.setTableProperties(...f.args, '{"cellSpacing":30}');
      if (kind === 'fragment') {
        f.d.setTableProperties(...f.args, '{"pageBreak":1}');
        for (let i = 0; i < 4; i++) f.d.setCellProperties(...f.args, i, '{"height":60000}');
      }
      return f;
    };
    const a = make(M), b = make(B);
    try {
      assert.equal(a.d.pageCount(), b.d.pageCount()); if (kind === 'fragment') assert(a.d.pageCount() > 1, 'actual multipage table required');
      for (let page = 0; page < a.d.pageCount(); page++) {
        assert.equal(a.d.renderPageSvg(page), b.d.renderPageSvg(page), `${kind} SVG page${page} unchanged`);
        assert.deepEqual(ops(a.d, page), ops(b.d, page), `${kind} paint page${page} unchanged`);
      }
    } finally {a.d.free(); b.d.free();}
  }
});



test('actual source perimeter paint replays thin/RGB/None/corners through production CPU CanvasKit', onlyCandidate, async () => {
  const M = await sdk(pkg), f = fixture(M);
  const entry = require.resolve('canvaskit-wasm', {paths: [repo + '/rhwp-studio']});
  const CK = await require(entry)({locateFile: file => path.join(path.dirname(entry), file)});
  const source = fs.readFileSync(repo + '/rhwp-studio/src/view/canvaskit-renderer.ts', 'utf8');
  const parse = source.slice(source.indexOf('function parseCssColor('), source.indexOf('function clampUnit('));
  const Probe = new Function(stripTypeScriptTypes(parse + '\nclass Probe {' + ['renderLine', 'resolvedShadow', 'drawCompoundLine', 'compoundLineSegments', 'drawLineArrows', 'drawStrokeWithDash', 'makeStrokePaint', 'color'].map(n => method(source, n)).join('\n') + '}', {mode: 'transform'}) + '\nreturn Probe;')();
  const p = Object.create(Probe.prototype); Object.assign(p, {canvasKit: CK, unsupportedOps: new Set(), currentReplayFeatureCounts: {dashedStrokes: 0}});
  const surface = CK.MakeSurface(650, 100); assert(surface); const canvas = surface.getCanvas();
  const initial = perimeter(f.d); assert.equal(initial.length, 4);
  const left = initial.find(e => e.style.color === colors[0]), bottom = initial.find(e => e.style.color === colors[3]);
  const origin = {x: left.x1, y: left.y1};
  const draw = () => {
    canvas.clear(CK.TRANSPARENT); canvas.save(); canvas.translate(20 - origin.x, 20 - origin.y);
    for (const op of perimeter(f.d)) p.renderLine(canvas, op); canvas.restore(); surface.flush();
    const shot = surface.makeImageSnapshot();
    try {return shot.readPixels(0, 0, {width: 650, height: 100, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB});}
    finally {shot.delete();}
  };
  const pixel = (image, x, y) => Array.from(image.slice((y * 650 + x) * 4, (y * 650 + x) * 4 + 4));
  try {
    const painted = draw();
    const leftInk = pixel(painted, 20, 28); assert(leftInk[3] > 0 && leftInk[3] < 255, 'thin 0.4px retained border has antialiased ink');
    for (const [index, want] of [0x12, 0x34, 0x56].entries()) assert(Math.abs(leftInk[index] - want) <= 2, 'BGR/RGB source byte order is correct');
    assert(pixel(painted, 200, 20)[3] > 0, 'top perimeter painted');
    assert(pixel(painted, Math.floor(20 + initial.find(e => e.style.color === colors[1]).x1 - origin.x), 28)[3] > 0, 'right perimeter painted');
    assert(pixel(painted, 200, Math.floor(20 + bottom.y1 - origin.y))[3] > 0, 'bottom perimeter painted');
    assert.equal(pixel(painted, 300, 28)[3], 0, 'zone interior never gains per-cell/internal strokes');
    assert(pixel(painted, 20, 20)[3] > 0, 'established top-clip corner retains ink');
    const P = patch(); P.borderLeft = {...P.borderLeft, type: 0}; f.set(P);
    const absent = draw(); assert.equal(pixel(absent, 20, 28)[3], 0, 'None removes only that perimeter side');
    assert.deepEqual(pixel(absent, 200, 20), pixel(painted, 200, 20));
    f.set(patch()); assert.deepEqual(draw(), painted, 'same source geometry/style restores exact pixels');
    assert.deepEqual(p.unsupportedOps, new Set());
  } finally {surface.delete(); f.d.free();}
});
