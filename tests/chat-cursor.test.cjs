// Yozishma kursori: yuborilgan xabar so'rov kursorini siljitmaydi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/chat-cursor.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { applyPoll, applySent, mergeById, pollCursorOf } = mod.exports;

const m = (id, author = 'dispatcher') => ({ id, author });
const ids = (d) => d.messages.map((x) => x.id);

/** Server: `after` dan kattalarini qaytaradi. */
function server(all) {
  return (after) => ({ readId: 0, messages: all.filter((x) => !after || x.id > after) });
}

test('mergeById: takrorsiz, o‘sish tartibida, yangisi ustun', () => {
  const merged = mergeById([m(3), m(1)], [{ id: 3, author: 'x' }, m(2)]);
  assert.deepEqual(merged.map((x) => x.id), [1, 2, 3]);
  assert.equal(merged[2].author, 'x');
});

test('birinchi so‘rov: kursor eng katta id', () => {
  const d = applyPoll(undefined, { messages: [m(1), m(4)] }, undefined);
  assert.equal(d.pollCursor, 4);
  assert.equal(pollCursorOf(d), 4);
});

test('yuborishdan keyin orada yozilgan kichik id li xabar yo‘qolmaydi', () => {
  const all = [m(1), m(2)];
  const fetch = server(all);
  let cache = applyPoll(undefined, fetch(undefined), undefined); // [1,2], kursor 2
  // Dispetcher 3 ni yozdi, haydovchi 4 ni yubordi (so'rovlar orasida).
  all.push(m(3), m(4, 'driver'));
  cache = applySent(cache, m(4, 'driver'));
  assert.deepEqual(ids(cache), [1, 2, 4]);
  assert.equal(pollCursorOf(cache), 2, 'kursor yuborilgan xabarga siljimaydi');
  const after = pollCursorOf(cache);
  cache = applyPoll(cache, fetch(after), after);
  assert.deepEqual(ids(cache), [1, 2, 3, 4]);
  assert.equal(cache.pollCursor, 4);
});

test('bo‘sh javob kursorni orqaga qaytarmaydi', () => {
  let cache = applyPoll(undefined, { messages: [m(5)] }, undefined);
  cache = applyPoll(cache, { messages: [] }, 5);
  assert.equal(cache.pollCursor, 5);
  assert.deepEqual(ids(cache), [5]);
});

test('so‘rov davomida yuborilgan xabar javob kelganda saqlanadi', () => {
  let cache = applyPoll(undefined, { messages: [m(1)] }, undefined);
  const after = pollCursorOf(cache);
  cache = applySent(cache, m(3, 'driver')); // so'rov hali yo'lda
  cache = applyPoll(cache, { messages: [m(2)] }, after); // javobda 3 hali yo'q
  assert.deepEqual(ids(cache), [1, 2, 3]);
  assert.equal(cache.pollCursor, 2);
});

test('readId va boshqa maydonlar yuborishda o‘zgarmaydi', () => {
  const cache = applySent({ readId: 7, messages: [m(7)], pollCursor: 7 }, m(9, 'driver'));
  assert.equal(cache.readId, 7);
  assert.equal(cache.pollCursor, 7);
});
