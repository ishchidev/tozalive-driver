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
const { TrackStore, keepFix, toPoint, CHUNK_SIZE, MAX_CHUNKS } = loadTs('track-store.ts');
const { linkState, isNotCounting } = loadTs('link-state.ts');

const T0 = Date.parse('2026-11-24T05:00:00Z');
const fix = (sec, north = 0, over = {}) => ({ t: T0 + sec * 1000, lat: 37.7 + north / 111195, lng: 67, acc: 8, spd: 3, hdg: 0, ...over });
/** Har 10 s da 30 m — hammasi saqlanadi. */
const run = (n, from = 0) => Array.from({ length: n }, (_, i) => fix((from + i) * 10, (from + i) * 30));

function harness(over = {}) {
  const disk = new Map();
  const h = { disk, sent: [], rejected: [], acks: [], error: null };
  const deps = () => ({
    get: async (k) => disk.get(k) ?? null,
    set: async (k, v) => { disk.set(k, v); },
    remove: async (k) => { disk.delete(k); },
    send: async (s, points) => {
      if (h.error) throw h.error;
      h.sent.push({ s, points });
      return { gpsSource: 'tracker', phoneState: 'ok' };
    },
    failure: (e) => e.kind,
    onAck: (s, a) => h.acks.push([s, a]),
    onRejected: (s) => h.rejected.push(s),
    ...over,
  });
  h.open = () => new TrackStore(deps());
  h.store = h.open();
  h.points = () => h.sent.reduce((n, x) => n + x.points.length, 0);
  h.chunks = () => [...disk.keys()].filter((k) => /:\d+$/.test(k)).length;
  return h;
}

test('keeps movement and a one-minute heartbeat, drops jitter and nonsense', () => {
  const last = fix(0);
  assert.equal(keepFix(fix(5, 30), last), true);
  assert.equal(keepFix(fix(5, 5), last), false);
  assert.equal(keepFix(fix(59, 5), last), false);
  assert.equal(keepFix(fix(60, 0), last), true);
  // Poor accuracy needs a bigger move to count as a move.
  assert.equal(keepFix(fix(5, 30, { acc: 100 }), last), false);
  assert.equal(keepFix(fix(5, 90, { acc: 100 }), last), true);
  assert.equal(keepFix(fix(5, 900, { acc: 500 }), last), false);
  assert.equal(keepFix(fix(-5, 900), last), false);
  assert.equal(keepFix({ t: T0, lat: 0, lng: 0 }, null), false);
  assert.equal(keepFix({ t: T0, lat: NaN, lng: 67 }, null), false);
  assert.equal(keepFix({ t: T0, lat: 91, lng: 67 }, null), false);
});

test('a point carries only values the server accepts', () => {
  assert.deepEqual(toPoint(fix(0, 0, { spd: -1, hdg: -1, acc: null })), { t: '2026-11-24T05:00:00.000Z', lat: 37.7, lng: 67 });
  assert.deepEqual(Object.keys(toPoint(fix(0, 0, { spd: 500, hdg: 999 }))), ['t', 'lat', 'lng', 'acc']);
  assert.equal(toPoint(fix(0, 0, { mock: true })).mock, true);
});

test('sends in chunks and clears the disk after the server accepted', async () => {
  const h = harness();
  assert.equal(await h.store.add('A', run(CHUNK_SIZE * 2 + 5)), CHUNK_SIZE * 2 + 5);
  assert.equal(h.chunks(), 3);
  await h.store.flush();
  assert.deepEqual(h.sent.map((x) => x.points.length), [CHUNK_SIZE, CHUNK_SIZE, 5]);
  assert.equal(h.chunks(), 0);
  assert.equal(h.acks.length, 3);
  assert.equal(await h.store.pending('A'), false);
});

test('no network: nothing is lost, everything goes out in order later', async () => {
  const h = harness();
  h.error = { kind: 'retry' };
  await h.store.add('A', run(70));
  await h.store.flush();
  await h.store.add('A', run(20, 70));
  await h.store.flush();
  assert.equal(h.points(), 0);
  h.error = null;
  await h.store.flush();
  assert.equal(h.points(), 90);
  const times = h.sent.flatMap((x) => x.points.map((p) => p.t));
  assert.deepEqual(times, [...times].sort());
  assert.equal(new Set(times).size, 90);
});

test('the app is killed and reopened: points and the last position survive', async () => {
  const h = harness();
  await h.store.add('A', run(60));
  const again = h.open();
  // Same place, 5 s after the last stored fix → jitter, not a new point.
  assert.equal(await again.add('A', [fix(59 * 10 + 5, 59 * 30 + 2)]), 0);
  assert.equal(await again.pending('A'), true);
  await again.flush();
  assert.equal(h.points(), 60);
});

test('points added while a chunk is being sent are not lost', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const h = harness();
  const sent = [];
  h.store = new TrackStore({
    get: async (k) => h.disk.get(k) ?? null, set: async (k, v) => { h.disk.set(k, v); }, remove: async (k) => { h.disk.delete(k); },
    send: async (s, p) => { await gate; sent.push(p.length); return { gpsSource: null, phoneState: null }; },
    failure: (e) => e.kind,
  });
  await h.store.add('A', run(10));
  const flushing = h.store.flush();
  await new Promise((r) => setImmediate(r));
  await h.store.add('A', run(5, 10));
  release();
  await flushing;
  assert.deepEqual(sent, [10, 5]);
  assert.equal(h.chunks(), 0);
});

test('concurrent flushes send each chunk once', async () => {
  const h = harness();
  await h.store.add('A', run(120));
  await Promise.all([h.store.flush(), h.store.flush(), h.store.flush()]);
  assert.equal(h.points(), 120);
});

test('a closed or foreign session is dropped, other sessions still go out', async () => {
  const h = harness();
  const store = new TrackStore({
    get: async (k) => h.disk.get(k) ?? null, set: async (k, v) => { h.disk.set(k, v); }, remove: async (k) => { h.disk.delete(k); },
    send: async (s, p) => { if (s === 'A') throw { kind: 'stop' }; h.sent.push({ s, points: p }); return { gpsSource: null, phoneState: null }; },
    failure: (e) => e.kind, onRejected: (s) => h.rejected.push(s),
  });
  await store.add('A', run(120));
  await store.add('B', run(3));
  await store.flush();
  assert.deepEqual(h.rejected, ['A']);
  assert.deepEqual(h.sent.map((x) => [x.s, x.points.length]), [['B', 3]]);
  assert.equal(h.chunks(), 0);
});

test('one chunk the server cannot read does not block the queue', async () => {
  const h = harness();
  let n = 0;
  const store = new TrackStore({
    get: async (k) => h.disk.get(k) ?? null, set: async (k, v) => { h.disk.set(k, v); }, remove: async (k) => { h.disk.delete(k); },
    send: async (s, p) => { if (n++ === 0) throw { kind: 'drop' }; h.sent.push({ s, points: p }); return { gpsSource: null, phoneState: null }; },
    failure: (e) => e.kind,
  });
  await store.add('A', run(CHUNK_SIZE + 4));
  await store.flush();
  assert.equal(h.points(), 4);
  assert.equal(h.chunks(), 0);
});

test('storage is bounded: the oldest chunks go first', async () => {
  const h = harness();
  h.error = { kind: 'retry' };
  for (let i = 0; i < MAX_CHUNKS + 3; i++) await h.store.add('A', run(CHUNK_SIZE, i * CHUNK_SIZE));
  assert.equal(h.chunks(), MAX_CHUNKS);
  h.error = null;
  await h.store.flush();
  assert.equal(h.sent[0].points[0].t, new Date(T0 + 3 * CHUNK_SIZE * 10_000).toISOString());
});

test('a corrupt index starts clean instead of crashing', async () => {
  const h = harness();
  h.disk.set('driver_track_v1:index', '{broken');
  assert.equal(await h.store.add('A', run(2)), 2);
  await h.store.flush();
  assert.equal(h.points(), 2);
});

test('link state: "not counted" wins, then the tracker, then the phone', () => {
  const gps = (source, phoneState = 'ok') => ({ source, phoneState });
  assert.equal(linkState(gps('tracker'), null, null), 'truck');
  assert.equal(linkState(gps('tracker', 'separated'), null, null), 'separated');
  assert.equal(linkState(gps('none', 'on_foot'), null, null), 'on_foot');
  // The answer to the latest points is fresher than the polled session.
  assert.equal(linkState(gps('tracker', 'separated'), { gpsSource: 'tracker', phoneState: 'ok' }, null), 'truck');
  assert.equal(linkState(gps('phone'), null, null), 'phone');
  // A working tracker does not need the phone, so a blocked phone is not a problem.
  assert.equal(linkState(gps('tracker'), null, 'off'), 'truck');
  assert.equal(linkState(gps('none'), null, 'off'), 'blocked_off');
  assert.equal(linkState(undefined, null, 'permission'), 'blocked_permission');
  assert.equal(linkState(undefined, null, null), 'waiting');
  assert.deepEqual(['separated', 'on_foot', 'mock', 'truck', 'phone', 'waiting'].map(isNotCounting), [true, true, true, false, false, false]);
});

test('a future-stamped fix is refused, so it cannot swallow the rest of the day', () => {
  const now = T0 + 60_000;
  assert.equal(keepFix(fix(3600, 30), fix(0), now), false);
  // Clock corrected backwards by more than 5 min: continue from the new time.
  assert.equal(keepFix(fix(0, 30), fix(900), T0 + 1_000_000), true);
  // Small out-of-order arrivals are still dropped.
  assert.equal(keepFix(fix(0, 30), fix(10), now), false);
});

test("another login's unsent day waits without blocking this driver's points", async () => {
  const h = harness({ defer: async (owner) => owner === 'shift:other' });
  await h.store.add('shift:other', run(3));
  await h.store.add('shift:mine', run(3, 10));
  await h.store.flush();
  assert.deepEqual(h.sent.map((x) => x.s), ['shift:mine']);
  // The deferred owner's chunk stays on disk for its own login.
  assert.equal(h.chunks(), 1);
  assert.equal(await h.store.pending('shift:other'), true);
});
