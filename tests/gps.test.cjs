const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/recording/gps.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { evaluateFix } = mod.exports;

const last = { latitude: 37.6747, longitude: 67.0059 };
const t0 = 1_700_000_000_000;

test('normal driving speed is accepted', () => {
  // ~55 m in 5 s = 11 m/s
  const r = evaluateFix({ lat: 37.6752, lng: 67.0059, accuracy: 8, speed: 11, timestamp: t0 + 5000 }, last, t0);
  assert.equal(r.accept, true);
});

test('a 2 km jump in 3 s (after screen lock) is rejected as a jump', () => {
  const r = evaluateFix({ lat: 37.6927, lng: 67.0059, accuracy: 8, speed: 0, timestamp: t0 + 3000 }, last, t0);
  assert.deepEqual(r, { accept: false, reason: 'jump' });
});

test('without a previous timestamp the speed check is skipped (old journals)', () => {
  const r = evaluateFix({ lat: 37.6927, lng: 67.0059, accuracy: 8, speed: 0, timestamp: t0 + 3000 }, last);
  assert.equal(r.accept, true);
});

// Chizuvchiga raqam (±955 m) emas, so'z ko'rsatiladi. «bad» — nuqtalar tashlab
// yuborilayotgan payt: aynan shunda "chizilmayapti" deyilishi shart.
test('signal state follows what is really recorded', () => {
  const { signalState } = mod.exports;
  const fix = (accuracy) => evaluateFix({ lat: 37.6752, lng: 67.0059, accuracy, speed: 11, timestamp: t0 + 5000 }, last, t0);
  assert.equal(signalState(null), 'search');
  assert.equal(signalState(5), 'good');
  assert.equal(signalState(20), 'good');
  assert.equal(signalState(27), 'weak');
  assert.equal(signalState(35), 'weak');
  assert.equal(signalState(36), 'bad');
  assert.equal(signalState(955), 'bad');
  for (const a of [5, 27, 35, 36, 955]) assert.equal(fix(a).accept, signalState(a) !== 'bad', `${a} m`);
});
