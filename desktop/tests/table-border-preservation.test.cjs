const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const fixtures = process.env.GEULGYEOL_TABLE_BORDER_FIXTURES || path.resolve(root, '../.qa-artifacts/table-border-preservation/native-fixtures');
const enabled = !!process.env.GEULGYEOL_TABLE_BORDER_ENGINE;
const cache = new Map();
async function engine(directory) {
  directory = path.resolve(directory);
  if (!cache.has(directory)) cache.set(directory, (async () => {
    const sdk = await import(pathToFileURL(path.join(directory, 'rhwp.js')).href);
    sdk.initSync({module: fs.readFileSync(path.join(directory, 'rhwp_bg.wasm'))}); return sdk;
  })());
  return cache.get(directory);
}
const inspectHwpx = String.raw`
import sys,io,zipfile,xml.etree.ElementTree as E,json,hashlib
local=lambda e:e.tag.rsplit('}',1)[-1]
def tree(e,without_id=False):
 return {'tag':local(e),'attrs':{k:v for k,v in sorted(e.attrib.items()) if not(without_id and k=='id')},'text':(e.text or '').strip(),'children':[tree(c) for c in e if local(c)!='borderFills']}
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 header=E.fromstring(z.read('Contents/header.xml'));section=E.fromstring(z.read('Contents/section0.xml'))
 fills={e.attrib['id']:e for e in header.iter() if local(e)=='borderFill'}
 cells=[e for e in section.iter() if local(e)=='tc'];tables=[e for e in section.iter() if local(e)=='tbl']
 def brush(ref):
  e=fills.get(ref)
  if e is None:return {'unpaintedOwn':ref}
  return tree(e,True)
 print(json.dumps({'cellBrushes':[brush(e.attrib['borderFillIDRef']) for e in cells], 'tableBrush':brush(tables[0].attrib['borderFillIDRef']),
  'cellAttributes':[{k:v for k,v in e.attrib.items() if k!='borderFillIDRef'} for e in cells], 'headerExceptBorders':tree(header),
  'resources':{n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if n.startswith('BinData/')}}))
`;
function xmlState(doc) {return JSON.parse(execFileSync('python3', ['-c', inspectHwpx], {input: doc.exportHwpx(), maxBuffer: 16 * 1024 * 1024}));}
function address(doc) {return doc.fixtureAddress;}
function openBytes(HwpDocument, bytes, location) {const doc = new HwpDocument(bytes); doc.fixtureAddress = location; return doc;}
function openFixture(HwpDocument, filename) {
  const location=JSON.parse(fs.readFileSync(path.join(fixtures,filename.replace(/\.(hwp|hwpx)$/,'')+'.json'),'utf8'));
  let bytes=fs.readFileSync(path.join(fixtures,filename));
  if(filename==='mixed.hwp') {
    // The native synthetic BinData model's attr0 is not an HWP embedding
    // descriptor. Normalize this input through the public HWPX parser/exporter
    // so the HWP proof uses a real embedded PNG rather than a placeholder.
    const seed=new HwpDocument(fs.readFileSync(path.join(fixtures,'mixed.hwpx')));
    try {bytes=seed.exportHwp();} finally {seed.free();}
  }
  return openBytes(HwpDocument,bytes,[location.section,location.paragraph,location.control]);
}
const borderTags = new Set(['leftBorder','rightBorder','topBorder','bottomBorder']);
function rest(brush) {return {...brush, children: brush.children?.filter(child => !borderTags.has(child.tag))};}
function state(doc) {
  return {table: JSON.parse(doc.getTableProperties(...address(doc))), cells: [0,1,2,3].map(i => JSON.parse(doc.getCellOwnProperties(...address(doc),i))), xml: xmlState(doc)};
}
function unchangedProps(value) {const result = {...value}; for (const key of ['borderFillId','borderLeft','borderRight','borderTop','borderBottom']) delete result[key]; return result;}
const line = {type: 3, width: 4, color: '#aa1144'};

test('actual border-only source-WASM preserves each mixed cell brush and other edges through SVG, formats and snapshots', {skip: !enabled}, async () => {
  const {HwpDocument} = await engine(process.env.GEULGYEOL_TABLE_BORDER_ENGINE);
  for (const input of ['mixed.hwp','mixed.hwpx']) {
    const doc = openFixture(HwpDocument,input);
    try {
      doc.insertTextInCell(...address(doc),0,0,0,'서식 보존🙂 A');
      const before = state(doc), text = doc.getTextFileText(), svg = doc.renderPageSvg(0), bytes = Buffer.from(doc.exportHwp());
      assert.equal(before.cells.length, 4); assert(Object.keys(before.xml.resources).length > 0, 'embedded image fixture is real');
      assert.notDeepEqual(rest(before.xml.cellBrushes[0]),rest(before.xml.cellBrushes[1]),'fixture has distinct pattern/gradient brushes');
      const beforeByFormat = {};
      for (const format of ['Hwp','Hwpx']) {
        const reopened = openBytes(HwpDocument,doc['export'+format](),address(doc));
        try {beforeByFormat[format] = state(reopened);} finally {reopened.free();}
      }
      const snapshot = doc.saveSnapshot();
      assert.equal(JSON.parse(doc.setTableProperties(...address(doc),JSON.stringify({borderLeft: line}))).ok,true);
      const after = state(doc), changed = doc.renderPageSvg(0);
      assert.notEqual(changed,svg); assert(changed.includes('#aa1144')); assert.equal(doc.getTextFileText(),text);
      assert.deepEqual(after.xml.resources,before.xml.resources); assert.deepEqual(after.xml.headerExceptBorders,before.xml.headerExceptBorders);
      assert.deepEqual(after.xml.cellAttributes,before.xml.cellAttributes);
      for (let i=0;i<4;i++) {
        assert.deepEqual(unchangedProps(after.cells[i]),unchangedProps(before.cells[i]),'unrequested public cell fields');
        assert.deepEqual(rest(after.xml.cellBrushes[i]),rest(before.xml.cellBrushes[i]),'full exported model brush remains owner-specific');
        assert.deepEqual(after.cells[i].borderLeft,line);
        for (const key of ['borderRight','borderTop','borderBottom']) assert.deepEqual(after.cells[i][key],before.cells[i][key]);
      }
      assert.deepEqual(rest(after.xml.tableBrush),rest(before.xml.tableBrush));
      const ids=after.cells.map(cell=>cell.borderFillId);
      doc.setTableProperties(...address(doc),JSON.stringify({borderLeft:line}));
      assert.deepEqual(state(doc),after,'repeated request dedupes exactly without new semantic state');
      for (const format of ['Hwp','Hwpx']) {
        const reopened = openBytes(HwpDocument,doc['export'+format](),address(doc));
        try {
          const actual=state(reopened),baseline=beforeByFormat[format];
          assert.equal(reopened.getTextFileText(),text);assert(reopened.renderPageSvg(0).includes('#aa1144'));
          assert.deepEqual(actual.xml.resources,baseline.xml.resources);
          for(let i=0;i<4;i++) {
            assert.deepEqual(rest(actual.xml.cellBrushes[i]),rest(baseline.xml.cellBrushes[i]),format+' retains baseline-normalized modeled brush');
            assert.deepEqual(actual.cells[i].borderLeft,line);
            for(const key of ['borderRight','borderTop','borderBottom']) assert.deepEqual(actual.cells[i][key],baseline.cells[i][key]);
          }
        } finally {reopened.free();}
      }
      const afterSnapshot=doc.saveSnapshot();doc.restoreSnapshot(snapshot);
      assert.equal(doc.renderPageSvg(0),svg);assert.deepEqual(Buffer.from(doc.exportHwp()),bytes);
      doc.restoreSnapshot(afterSnapshot);assert.equal(doc.renderPageSvg(0),changed);
      assert.deepEqual(state(doc).cells.map(cell=>cell.borderFillId),ids);
    } finally {doc.free();}
  }
});

test('actual own-zero underlay and explicit None retain their meaning for Right-only and None requests', {skip: !enabled}, async () => {
  const {HwpDocument}=await engine(process.env.GEULGYEOL_TABLE_BORDER_ENGINE);
  const doc=openFixture(HwpDocument,'zero.hwp');
  try {
    const before=state(doc),svg=doc.renderPageSvg(0);assert.equal(before.cells[0].borderFillId,0);assert.equal(before.cells[0].fillType,'none');
    assert.equal(before.table.fillType,'gradient');
    doc.setTableProperties(...address(doc),JSON.stringify({borderRight:{type:0,width:0,color:'#000000'}}));
    assert.equal(JSON.parse(doc.getCellOwnProperties(...address(doc),0)).borderFillId,0,'absent explicit None stays own0');
    doc.setTableProperties(...address(doc),JSON.stringify({borderRight:line}));const after=state(doc);
    assert.equal(after.cells[0].fillType,'none');assert.equal(after.cells[0].diagonalLine,0);
    assert.equal(after.table.fillType,'gradient');assert.deepEqual(after.table.gradient,before.table.gradient);
    assert.deepEqual(rest(after.xml.tableBrush),rest(before.xml.tableBrush));
    assert.deepEqual(rest(after.xml.cellBrushes[1]),rest(before.xml.cellBrushes[1]),'explicit None remains an authored brush');
    for(let i=0;i<4;i++) {
      assert.deepEqual(after.cells[i].borderRight,line);
      for(const key of ['borderLeft','borderTop','borderBottom']) assert.deepEqual(after.cells[i][key],before.cells[i][key]);
    }
    const changed=doc.renderPageSvg(0);assert.notEqual(changed,svg);
    assert.equal((changed.match(/<linearGradient/g)||[]).length,(svg.match(/<linearGradient/g)||[]).length,'underlay is not cloned into own0 cells');
  } finally {doc.free();}
});

test('actual missing-border requests and explicit fill/diagonal/reference requests keep their baseline contract', {
  skip: !enabled || !process.env.GEULGYEOL_TABLE_BORDER_BASE_ENGINE,
}, async () => {
  const candidate=await engine(process.env.GEULGYEOL_TABLE_BORDER_ENGINE),base=await engine(process.env.GEULGYEOL_TABLE_BORDER_BASE_ENGINE);
  for(const mode of ['none','diagonal','reference','reference-only','empty','geometry']) {
    const outputs=[];
    for(const {HwpDocument} of [base,candidate]) {
      const doc=openFixture(HwpDocument,'mixed.hwp');
      try {
        const before=state(doc),patch=mode==='reference-only'?{borderFillId:before.cells[0].borderFillId}:mode==='empty'?{}:mode==='geometry'?{paddingLeft:123}:
          {borderLeft:line,...(mode==='none'?{fillType:'none'}:{}),...(mode==='diagonal'?{diagonalLine:2}:{}),...(mode==='reference'?{borderFillId:before.cells[0].borderFillId}:{})};
        doc.setTableProperties(...address(doc),JSON.stringify(patch));outputs.push({state:state(doc),svg:doc.renderPageSvg(0),text:doc.getTextFileText()});
      } finally {doc.free();}
    }
    assert.deepEqual(outputs[1],outputs[0],mode+' is outside the new per-owner branch and matches preserved baseline');
  }
});
