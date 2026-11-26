const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/format.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod.require = () => ({ t: { vehGarbage: 'Chiqindi tashuvchi', vehMultilift: 'Multilift' } });
mod._compile(out.outputText, filename);
const { fmtPlate, fmtVehicle, tashkentHM, tashkentDM, tashkentDay } = mod.exports;

test('a plate looks the same whatever letters and separators it is stored with', () => {
  for (const p of ['75447KAA', '75/447 KAA', '75/447 КАА', '75 447 kaa']) assert.equal(fmtPlate(p), '75 447 KAA');
  assert.equal(fmtPlate('01A123BC'), '01 A 123 BC');
});

test('the truck line has its name first, then the type with the volume', () => {
  assert.deepEqual(fmtVehicle({ turi: 'Мусоровоз', model: 'ISUZU NQR 71 PL', volumeM3: 7 }), ['ISUZU NQR 71 PL', 'Chiqindi tashuvchi · 7 m³']);
  assert.deepEqual(fmtVehicle({ turi: 'мусоровоз 12 м3', model: 'ISUZU FVR 34K', volumeM3: 12 }), ['ISUZU FVR 34K', 'Chiqindi tashuvchi · 12 m³']);
});

test('without a name (older server, saved copy, unknown truck) the type is shown', () => {
  assert.deepEqual(fmtVehicle({ turi: 'Мультилифт' }), ['Multilift']);
  assert.deepEqual(fmtVehicle({ turi: 'DAMAS', model: null, volumeM3: null }), ['Damas']);
  assert.deepEqual(fmtVehicle({ turi: null }), []);
});

test('times are shown in Tashkent time whatever zone the phone is set to', () => {
  // 2026-11-26 19:30 UTC = 2026-11-27 00:30 in Tashkent.
  const ms = Date.parse('2026-11-26T19:30:00Z');
  assert.equal(tashkentHM(ms), '00:30');
  assert.equal(tashkentDM(ms), '27.11');
  assert.equal(tashkentDay(ms), '2026-11-27');
});
