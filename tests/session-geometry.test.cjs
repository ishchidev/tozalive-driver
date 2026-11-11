const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/session-geometry.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { canSkipGeometry, mergeGeometry } = mod.exports;

const line = [[67, 37], [67.001, 37.001]];
const street = (id, coordinates = line, done = false) => ({ id, name: id, lengthMeters: 10, coordinates, done, doneAt: null, source: null });
const session = (streets, extra = {}) => ({ id: 'S', status: 'active', streets, ...extra });

test('skip geometry only when every cached street has a line', () => {
  assert.equal(canSkipGeometry(null), false);
  assert.equal(canSkipGeometry(session([])), false);
  assert.equal(canSkipGeometry(session([street('a'), street('b', [])])), false);
  assert.equal(canSkipGeometry(session([street('a')])), true);
});

test('lite response gets cached lines and keeps fresh done flags', () => {
  const prev = session([street('a'), street('b')]);
  const lite = session([street('a', [], true), street('b', [])], { geometry: false });
  const merged = mergeGeometry(lite, prev);
  assert.equal(merged.geometry, true);
  assert.deepEqual(merged.streets.map((s) => [s.id, s.done, s.coordinates.length]), [['a', true, 2], ['b', false, 2]]);
});

test('full response (old backend) passes through untouched', () => {
  const full = session([street('a')]);
  assert.equal(mergeGeometry(full, null), full);
});

test('another session or an unknown street asks for a full refetch', () => {
  const prev = session([street('a')]);
  assert.equal(mergeGeometry(session([street('a', [])], { id: 'T', geometry: false }), prev), null);
  assert.equal(mergeGeometry(session([street('a', []), street('new', [])], { geometry: false }), prev), null);
});
