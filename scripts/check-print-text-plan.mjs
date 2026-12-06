// Source/in-memory SDK check only. Never launches a browser, app, or PDF backend.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [sdkDirectory, outputFile] = process.argv.slice(2);
assert(sdkDirectory && outputFile, 'Usage: node scripts/check-print-text-plan.mjs SDK_DIRECTORY FRESH_OUTPUT_JSON');
assert(!fs.existsSync(outputFile), 'A fresh output JSON path is required');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
function load(file, imports = {}) {
  const source = stripTypeScriptTypes(read(file), { mode: 'transform' });
  const bindings = [...source.matchAll(/^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?/gm)].map(([, names, from]) => {
    assert(from in imports, `Unexpected runtime dependency: ${from}`);
    return `const {${names.replace(/\bas\b/g, ':')}} = imports[${JSON.stringify(from)}];`;
  });
  const names = [...source.matchAll(/\bexport (?:class|function|const) (\w+)/g)].map(match => match[1]);
  const code = source.replace(/^import[\s\S]*?;\s*$/gm, '').replace(/\bexport (?=class|function|const)/g, '');
  return new Function('imports', bindings.join('\n') + '\n' + code + `\nreturn {${names.join(',')}};`)(imports);
}
const planModule = load('rhwp-studio/src/command/print-text-plan.ts');
const pagesModule = load('rhwp-studio/src/command/print-pages.ts');
const { preparePrintPage } = load('rhwp-studio/src/command/print-preparation.ts', {
  './print-pages': pagesModule, './print-text-plan': planModule,
});
const bridgeSource = read('rhwp-studio/src/core/wasm-bridge.ts');
const methods = ['renderPageSvgWithProfile', 'getPageInfo', 'getPageLayerTreeObject'].map(name => {
  const start = bridgeSource.indexOf(`  ${name}(`), end = bridgeSource.indexOf('\n  }\n', start) + 4;
  assert(start >= 0 && end > start, name);
  return bridgeSource.slice(start, end);
});
const Bridge = new Function(stripTypeScriptTypes(`class Bridge { constructor(doc) { this.doc = doc; }\n${methods.join('\n')}\n}`, { mode: 'transform' }) + '\nreturn Bridge;')();
const sdk = path.resolve(sdkDirectory), wasm = fs.readFileSync(path.join(sdk, 'rhwp_bg.wasm'));
const { initSync, HwpDocument } = await import(pathToFileURL(path.join(sdk, 'rhwp.js')));
initSync({ module: wasm });
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const results = [];
for (const [name, text, styled, expectedStatus] of [
  ['compact', 'PRINT_00한글미리보기ABC123é', false, 'supported'],
  ['spaces', 'PRINT_00 한글 미리보기 ABC 123 é', false, 'supported'],
  ['unicode', 'A🙂e\u0301 한글 ', false, 'supported'],
  ['styleSplit', 'PRINT_00 한글 미리보기 ABC 123 é', true, 'supported'],
  ['rawPua', '가\u{F02B1}나', false, 'supported'],
  ['projectedPua', '가\u{F081C}나', false, 'unsupported'],
]) {
  const doc = HwpDocument.createEmpty();
  try {
    doc.createBlankDocument();
    assert.equal(JSON.parse(doc.insertText(0, 0, 0, text)).ok, true);
    if (styled) assert.equal(JSON.parse(doc.applyCharFormat(0, 0, 0, 3, '{"bold":true}')).ok, true);
    const before = { bytes: sha(doc.exportHwp()), text: doc.getTextFileText(), events: doc.getEventLog(), pages: doc.pageCount() };
    const source = new Bridge(doc), plain = preparePrintPage(source, 0);
    const checked = preparePrintPage(source, 0, { preflightText: true });
    const { textPlan, ...visible } = checked;
    assert.deepEqual(visible, plain, `${name}: preflight changes no visible page input`);
    assert.equal(textPlan.status, expectedStatus, name + ': ' + JSON.stringify(textPlan));
    if (textPlan.status === 'supported') {
      assert.equal(textPlan.plan.runs.map(run => run.text).join(''), text);
      assert.deepEqual(textPlan.plan.sourceOrder, textPlan.plan.runs.map(run => run.source.id));
      assert(textPlan.plan.runs.every(run => run.clips.some(clip => clip.kind === 'body')));
      if (styled) assert(textPlan.plan.runs.some(run => run.style.bold) && textPlan.plan.runs.some(run => !run.style.bold));
    } else assert(textPlan.issues.some(issue => issue.code === 'projection'));
    assert.deepEqual({ bytes: sha(doc.exportHwp()), text: doc.getTextFileText(), events: doc.getEventLog(), pages: doc.pageCount() }, before);
    results.push({ name, expectedText: text, expectedStatus, svgSHA256: sha(plain.svg), pageGeometry: { widthMm: plain.widthMm, heightMm: plain.heightMm }, textPlan,
      documentBytesTextEventsAndPageCountUnchanged: true, defaultAndOptInVisiblePageEqual: true });
  } finally { doc.free(); }
}
const proof = { schema: 'print-text-plan-runtime-v1', wasmSHA256: sha(wasm), actualProductionBridgeMethodsExecuted: true,
  actualProductionPagePreparationExecuted: true, sdkModified: false, pdfGenerated: false, guiLaunched: false, results };
fs.writeFileSync(outputFile, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ cases: results.length, statuses: results.map(row => [row.name, row.textPlan.status]), wasmSHA256: proof.wasmSHA256 }));
