const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTs(file) {
  const filename = path.resolve(__dirname, '../src/lib/tracking', file);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod._compile(out.outputText, filename);
  return mod.exports;
}
const { ShiftStore, SHIFT_MAX_MS } = loadTs('shift-store.ts');
const { dayLinkState } = loadTs('link-state.ts');

const HOUR = 3600_000;
function harness(disk = { raw: null }) {
  const h = { disk, now: Date.parse('2026-11-25T03:00:00Z'), user: 'u1', calls: [], closed: [], fail: null, n: 0 };
  const make = () => new ShiftStore({
    load: async () => disk.raw,
    save: async (raw) => { disk.raw = raw; },
    start: async (s) => { if (h.fail) throw h.fail; h.calls.push(['start', s.id, s.startedAt]); },
    finish: async (s) => { if (h.fail) throw h.fail; h.calls.push(['finish', s.id, s.finishedAt]); },
    status: (e) => e.status,
    message: (e) => e.message ?? null,
    newId: () => `id${++h.n}`,
    userId: async () => h.user,
    now: () => h.now,
    changed: () => {},
    closed: (id) => h.closed.push(id),
  });
  h.store = make();
  h.restart = () => { h.store = make(); return h.store; };
  return h;
}
const OFFLINE = {};
const settle = (h) => h.store.sync();

test('a working day starts, syncs once and ends', async () => {
  const h = harness();
  await h.store.begin('u1', '75083AAA', { lat: 1, lng: 2 });
  await settle(h);
  assert.equal(h.store.state.current.synced, true);
  h.now += 8 * HOUR;
  await h.store.end();
  await settle(h);
  assert.deepEqual(h.calls.map((c) => c[0]), ['start', 'finish']);
  assert.deepEqual([h.store.state.current, h.store.state.ended, h.closed], [null, [], ['id1']]);
});

test('a whole day without internet survives an app restart and is sent in order, with its real times', async () => {
  const h = harness();
  h.fail = OFFLINE;
  const t0 = h.now;
  await h.store.begin('u1', '75083AAA', null);
  await settle(h);
  h.now += 5 * HOUR;
  await h.restart().load();
  assert.equal(h.store.state.current.id, 'id1');
  await h.store.end();
  await settle(h);
  assert.equal(h.store.state.ended.length, 1);
  h.fail = null;
  await settle(h);
  assert.deepEqual(h.calls, [['start', 'id1', t0], ['finish', 'id1', t0 + 5 * HOUR]]);
  assert.deepEqual(h.store.state.ended, []);
});

test('pressing start twice is one day; another truck closes the first', async () => {
  const h = harness();
  const a = await h.store.begin('u1', 'A', null);
  assert.equal((await h.store.begin('u1', 'A', null)).id, a.id);
  const b = await h.store.begin('u1', 'B', null);
  await settle(h);
  assert.notEqual(b.id, a.id);
  assert.deepEqual(h.closed, [a.id]);
});

test('a forgotten day ends by itself after 16 hours, never later', async () => {
  const h = harness();
  await h.store.begin('u1', 'A', null);
  await settle(h);
  assert.equal(await h.store.expire(), false);
  const t0 = h.now;
  h.now += SHIFT_MAX_MS + 3 * HOUR;
  assert.equal(await h.store.expire(), true);
  await settle(h);
  assert.deepEqual(h.calls.at(-1), ['finish', 'id1', t0 + SHIFT_MAX_MS]);
  assert.equal(h.store.state.notice.kind, 'auto');
});

test('a refused start stops tracking and says why', async () => {
  const h = harness();
  h.fail = { status: 409, message: 'Bu mashinada Vali ishlayapti' };
  await h.store.begin('u1', 'A', null);
  await settle(h);
  assert.deepEqual(h.store.state.notice, { kind: 'refused', message: 'Bu mashinada Vali ishlayapti' });
  assert.deepEqual([h.store.state.current, h.closed], [null, ['id1']]);
});

test('an expired login or a busy server is not a refusal', async () => {
  for (const status of [401, 408, 429, 503]) {
    const h = harness();
    h.fail = { status };
    await h.store.begin('u1', 'A', null);
    await settle(h);
    assert.equal(h.store.state.current.id, 'id1', String(status));
  }
});

test('one person’s unsent day is never sent under another login', async () => {
  const h = harness();
  h.fail = OFFLINE;
  await h.store.begin('u1', 'A', null);
  await h.store.end();
  await settle(h);
  h.fail = null;
  h.user = 'u2';
  await settle(h);
  assert.deepEqual(h.calls, []);
  h.user = 'u1';
  await settle(h);
  assert.equal(h.calls.length, 2);
});

test('the server closing a day stops this phone; a message about an old day does not', async () => {
  const h = harness();
  await h.store.begin('u1', 'A', null);
  await h.store.closedByServer('other', 'handover');
  assert.equal(h.store.state.current.id, 'id1');
  await h.store.closedByServer('id1', 'handover');
  assert.deepEqual([h.store.state.current, h.store.state.notice.kind, h.closed], [null, 'handover', ['id1']]);
});

test('forced sign-out stops tracking at once', async () => {
  const h = harness();
  await h.store.begin('u1', 'A', null);
  await h.store.forget();
  assert.deepEqual([h.store.state.current, h.closed], [null, ['id1']]);
});

test('corrupt storage starts clean', async () => {
  const h = harness({ raw: '{oops' });
  await h.store.load();
  assert.deepEqual([h.store.state.ready, h.store.state.current], [true, null]);
});

test('the day line never alarms about lunch away from the truck', () => {
  const ack = (gpsSource, phoneState) => ({ gpsSource, phoneState });
  assert.equal(dayLinkState(ack('tracker', 'separated'), null), 'truck');
  assert.equal(dayLinkState(ack('phone', 'on_foot'), null), 'phone');
  assert.equal(dayLinkState(ack('none', 'mock'), null), 'mock');
  assert.equal(dayLinkState(null, null), 'waiting');
  assert.equal(dayLinkState(ack('tracker', 'ok'), 'off'), 'blocked_off');
});
