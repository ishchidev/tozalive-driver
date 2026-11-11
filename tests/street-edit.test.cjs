const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/street-edit.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const {
  canEditStreet, lineLengthMeters, isSavablePath, historyStart, historyPush, historyUndo, reversePath, HISTORY_LIMIT,
} = mod.exports;

const mapper = { id: 'u1', role: 'chizuvchi', canRecord: true };

test('mapper edits only own unapproved streets; managers edit anything', () => {
  assert.equal(canEditStreet(mapper, { createdBy: 'u1', status: 'submitted' }), true);
  assert.equal(canEditStreet(mapper, { createdBy: 'u1', status: 'rejected' }), true);
  assert.equal(canEditStreet(mapper, { createdBy: 'u1', status: 'approved' }), false);
  assert.equal(canEditStreet(mapper, { createdBy: 'u2', status: 'draft' }), false);
  assert.equal(canEditStreet({ ...mapper, canRecord: false }, { createdBy: 'u1', status: 'draft' }), false);
  assert.equal(canEditStreet({ id: 'a', role: 'admin', canRecord: true }, { createdBy: 'u2', status: 'approved' }), true);
  assert.equal(canEditStreet(null, { createdBy: 'u1', status: 'draft' }), false);
});

test('line length is close to the real distance', () => {
  // 0.001° lat ≈ 111.2 m
  const m = lineLengthMeters([[67, 38], [67, 38.001]]);
  assert.ok(Math.abs(m - 111.2) < 0.5, String(m));
  assert.equal(lineLengthMeters([[67, 38]]), 0);
  assert.equal(isSavablePath([[67, 38]]), false);
  assert.equal(isSavablePath([[67, 38], [67, 38]]), false);
  assert.equal(isSavablePath([[67, 38], [67, 38.001]]), true);
});

test('undo history walks back and ignores no-op changes', () => {
  const a = [[67, 38], [67, 38.001]];
  const b = [[67, 38], [67.0005, 38.0005], [67, 38.001]];
  let h = historyStart(a);
  h = historyPush(h, a.map((p) => [...p]));
  assert.equal(h.past.length, 0);
  h = historyPush(h, b);
  assert.deepEqual(h.path, b);
  h = historyUndo(h);
  assert.deepEqual(h.path, a);
  assert.equal(historyUndo(h), h);
});

test('history is capped and reverse keeps the points', () => {
  let h = historyStart([[0, 0], [0, 1]]);
  for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = historyPush(h, [[0, 0], [0, 1], [i, 1]]);
  assert.equal(h.past.length, HISTORY_LIMIT);
  assert.deepEqual(reversePath([[1, 1], [2, 2], [3, 3]]), [[3, 3], [2, 2], [1, 1]]);
});
