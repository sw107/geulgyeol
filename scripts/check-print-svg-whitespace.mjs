// Actual candidate WASM + standard XML parsing only; no browser, app, or PDF.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const [sdkDirectory, outputDirectory] = process.argv.slice(2);
assert(sdkDirectory && outputDirectory, 'SDK_DIRECTORY FRESH_OUTPUT_DIRECTORY required');
assert(!fs.existsSync(outputDirectory), 'Fresh output directory required');
fs.mkdirSync(outputDirectory, { recursive: true });
const sdk = path.resolve(sdkDirectory), wasm = fs.readFileSync(path.join(sdk, 'rhwp_bg.wasm'));
const { initSync, HwpDocument } = await import(pathToFileURL(path.join(sdk, 'rhwp.js')));
initSync({ module: wasm });
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const cases = [];
for (const [name, text, format, controls] of [
  ['fiveSpaces', 'PRINT_00 한글 미리보기 ABC 123 é', null, false],
  ['edges', '  A  B  ', null, false],
  ['tabs', '\tA\t\tB\t', null, false],
  ['unicode', ' 가 가🙂e\u0301 \t ', null, false],
  ['blank', ' \t  ', null, false],
  ['expanded', ' A \tB ', { ratios: [125,125,125,125,125,125,125] }, false],
  ['condensed', ' A \tB ', { ratios: [75,75,75,75,75,75,75] }, false],
  ['shadow', ' A \tB ', { shadowType: 1, shadowColor: '#ff0000', shadowOffsetX: 3, shadowOffsetY: 4 }, false],
  ['controlCodes', 'A B\tC', null, true],
]) {
  const doc = HwpDocument.createEmpty();
  try {
    doc.createBlankDocument();
    assert.equal(JSON.parse(doc.insertText(0, 0, 0, text)).ok, true);
    if (format) assert.equal(JSON.parse(doc.applyCharFormat(0, 0, 0, [...text].length, JSON.stringify(format))).ok, true);
    doc.setShowControlCodes(controls); doc.setShowParagraphMarks(controls);
    const state = () => ({ bytes: sha(doc.exportHwp()), text: doc.getTextFileText(), events: doc.getEventLog(), pages: doc.pageCount() });
    const before = state(), profiles = {};
    for (const profile of ['screen', 'print', 'high-quality', 'fast-preview']) {
      const svg = doc.renderPageSvgWithProfile(0, profile);
      fs.writeFileSync(path.join(outputDirectory, `${name}-${profile}.svg`), svg, { flag: 'wx' });
      profiles[profile] = svg;
    }
    let printWithoutEditorMarks;
    if (controls) {
      doc.setShowControlCodes(false); doc.setShowParagraphMarks(false);
      printWithoutEditorMarks = doc.renderPageSvgWithProfile(0, 'print');
      doc.setShowControlCodes(true); doc.setShowParagraphMarks(true);
    }
    const layer = JSON.parse(doc.getPageLayerTreeWithProfile(0, 'print', true, true));
    assert.equal(layer.profile, 'print');
    assert.equal(layer.textSources.map(source => source.text).join(''), text);
    assert.equal(layer.outputOptions.showControlCodes, false);
    assert.equal(layer.outputOptions.showParagraphMarks, false);
    assert.deepEqual(state(), before);
    cases.push({ name, expectedText: text, shadow: name === 'shadow', controls, layer, profiles, printWithoutEditorMarks,
      documentBytesTextEventsAndPageCountUnchanged: true });
  } finally { doc.free(); }
}

const xmlCheck = String.raw`
import json,sys,xml.etree.ElementTree as ET,re,math
data=json.load(sys.stdin); results=[]
def ops(node):
 if node['kind']=='leaf': return node['ops']
 if node['kind']=='clipRect': return ops(node['child'])
 return [op for child in node['children'] for op in ops(child)]
def nodes(svg): return list(ET.fromstring(svg).iter('{http://www.w3.org/2000/svg}text'))
for case in data:
 printed=nodes(case['profiles']['print'])
 original=[node for node in printed if not case['shadow'] or node.get('fill')!='#ff0000']
 assert ''.join(''.join(node.itertext()) for node in original)==case['expectedText'],case['name']
 whites=[node for node in printed if node.text in [' ','\t']]
 expected=[]
 for run in [op for op in ops(case['layer']['root']) if op['type']=='textRun']:
  # UTF16 slicing is necessary for astral characters before a whitespace cluster.
  encoded=run['text'].encode('utf-16-le')
  for cluster in run['clusters']:
   span=cluster['textRangeUtf16']; text=encoded[2*span['start']:2*span['end']].decode('utf-16-le')
   if text in [' ','\t']:
    placement=run['placement']['runToPage']; ratio=run['style']['ratio']
    expected.append((text,placement['e']+cluster['origin']['x'],placement['f']+cluster['origin']['y'],cluster['advance']['dx'],math.sqrt(ratio) if ratio<1 else ratio))
 assert len(whites)==len(expected),(case['name'],len(whites),len(expected))
 for node,(text,x,y,advance,scale) in zip(whites,expected):
  assert node.text==text and node.get('{http://www.w3.org/XML/1998/namespace}space')=='preserve'
  if node.get('transform'):
   match=re.fullmatch(r'translate\(([^,]+),([^\)]+)\) scale\(([^,]+),1\)',node.get('transform')); assert match is not None
   actual_x,actual_y,actual_scale=map(float,match.groups())
   assert abs(actual_scale-scale)<0.0001
  else: actual_x=float(node.get('x'));actual_y=float(node.get('y'))
  assert abs(actual_x-x)<0.001 and abs(actual_y-y)<0.001,(case['name'],text,x,y,actual_x,actual_y)
  if advance>0: assert abs(float(node.get('textLength'))*scale-advance)<0.001,(case['name'],text,advance)
 # No new whitespace nodes/directives appear in the other explicit profiles.
 for profile in ['screen','high-quality','fast-preview']:
  assert not any(node.text in [' ','\t'] or node.get('{http://www.w3.org/XML/1998/namespace}space') for node in nodes(case['profiles'][profile])),(case['name'],profile)
 def signature(items): return [(node.text,sorted(node.attrib.items())) for node in items if node.text not in [' ','\t']]
 # Editor marks intentionally differ between Screen and Print. Compare Print
 # against itself with editor preferences off for that dedicated control case.
 if case['controls']:
  assert signature(printed)==signature(nodes(case['printWithoutEditorMarks'])),case['name']
 else:
  assert signature(printed)==signature(nodes(case['profiles']['screen'])),case['name']
 results.append({'name':case['name'],'exactOriginalDOMText':True,'whitespaceNodes':len(whites),'clusterCoordinatesAndAdvanceMatched':True,'printProfileConfirmed':True,'otherProfilesRetainWhitespaceOmission':True,'nonwhitespaceNodesUnchanged':True,'nonwhitespaceComparison':'print editor preferences on/off' if case['controls'] else 'print/screen','documentBytesTextEventsAndPageCountUnchanged':case['documentBytesTextEventsAndPageCountUnchanged']})
print(json.dumps(results,ensure_ascii=False,indent=2))
`;
const results = JSON.parse(execFileSync('python3', ['-B', '-c', xmlCheck], { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
const proof = { schema: 'print-svg-whitespace-v1', wasmSHA256: sha(wasm), jsSHA256: sha(fs.readFileSync(path.join(sdk, 'rhwp.js'))),
  actualCandidateWasmExecuted: true, xmlParser: 'Python standard xml.etree.ElementTree', browserDOMExecuted: false,
  pdfGenerated: false, guiLaunched: false, viewerPixelsVerified: false, results };
fs.writeFileSync(path.join(outputDirectory, 'proof.json'), JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ cases: results.length, wasmSHA256: proof.wasmSHA256, results }));
