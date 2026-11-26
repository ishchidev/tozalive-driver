const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTs(file) {
  const filename = path.resolve(__dirname, '../src/lib', file);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod._compile(output.outputText, filename);
  return mod.exports;
}
const { OfflineQueueStore, serviceDate, setClockOffset } = loadTs('queue-store.ts');
const { userFromToken } = loadTs('auth-token.ts');
const reportId = 'eef08e0d-43cd-4147-9e02-cec2c18a25c4';
const action = (kind = 'completion.mark', stop = 'stop-1') => ({
  kind, plate: '01A001AA', payload: { plate: '01A001AA', mahallaServiceId: stop, date: '2026-09-21' },
});
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const tick = () => new Promise((r) => setImmediate(r));
function harness(overrides = {}) {
  const h = { snapshot: { queue: [], failed: [] }, saved: null, sent: [], active: true, settled: [] };
  h.store = new OfflineQueueStore({
    load: async () => null,
    save: async (s) => { h.saved = structuredClone(s); },
    send: async (a) => { h.sent.push(a); },
    changed: (s) => { h.snapshot = s; },
    settled: (a) => { h.settled.push(a); },
    active: () => h.active,
    newReportId: () => reportId,
    ...overrides,
  });
  return h;
}

test('Tashkent day changes at 19:00 UTC independent of local timezone', () => {
  assert.equal(serviceDate(new Date('2026-09-20T18:59:59Z')), '2026-09-20');
  assert.equal(serviceDate(new Date('2026-09-20T19:00:00Z')), '2026-09-21');
});

test('a wrong phone clock is corrected from the server time; small drift is ignored', () => {
  const device = Date.parse('2026-11-18T10:00:00Z');
  const realNow = Date.now;
  Date.now = () => device;
  try {
    setClockOffset(device + 3 * 86_400_000, device); // telefon 3 kun orqada
    assert.equal(serviceDate(), '2026-11-21');
    setClockOffset(device + 40_000, device);
    assert.equal(serviceDate(), '2026-11-18');
  } finally {
    Date.now = realNow;
    setClockOffset(0, 0);
  }
});

test('concurrent enqueue is not lost while first network request is in flight', async () => {
  const release = deferred();
  const sent = [];
  const h = harness({ send: async (a) => { sent.push(a.payload.mahallaServiceId); if (sent.length === 1) await release.promise; } });
  const first = h.store.enqueue(action());
  await tick();
  const second = h.store.enqueue(action('completion.mark', 'stop-2'));
  await tick();
  assert.equal(h.snapshot.queue.length, 2);
  release.resolve();
  assert.deepEqual(await Promise.all([first, second]), ['sent', 'sent']);
  assert.deepEqual(sent, ['stop-1', 'stop-2']);
  assert.equal(h.saved.queue.length, 0);
});

test('undo never overtakes an in-flight mark for the same stop', async () => {
  const release = deferred();
  const sent = [];
  const h = harness({ send: async (a) => { sent.push(a.kind); if (sent.length === 1) await release.promise; } });
  const mark = h.store.enqueue(action());
  await tick();
  const undo = h.store.enqueue(action('completion.undo'));
  await tick();
  release.resolve();
  await Promise.all([mark, undo]);
  assert.deepEqual(sent, ['completion.mark', 'completion.undo']);
});

test('offline last intent wins but separate service days stay separate', async () => {
  const h = harness({ send: async () => { throw new Error('offline'); } });
  assert.equal(await h.store.enqueue(action()), 'queued');
  assert.equal(await h.store.enqueue(action('completion.undo')), 'queued');
  assert.equal(h.snapshot.queue.length, 1);
  assert.equal(h.snapshot.queue[0].kind, 'completion.undo');
  const nextDay = action(); nextDay.payload.date = '2026-09-22';
  await h.store.enqueue(nextDay);
  assert.equal(h.snapshot.queue.length, 2);
});

test('restoration finishes before enqueue, preserving recovered intents', async () => {
  const release = deferred();
  const old = { ...action(), id: 'recovered', createdAt: 1, tries: 0 };
  const h = harness({ load: () => release.promise, send: async () => { throw new Error('offline'); } });
  const pending = h.store.enqueue(action('completion.mark', 'new-stop'));
  release.resolve(JSON.stringify({ queue: [old], failed: [] }));
  await pending;
  assert.deepEqual(h.snapshot.queue.map((a) => a.payload.mahallaServiceId), ['stop-1', 'new-stop']);
});

test('paused auth retains queue and inactive owner cannot send or enqueue', async () => {
  let calls = 0;
  const h = harness({ send: async () => { calls++; throw { response: { status: 401 } }; } });
  assert.equal(await h.store.enqueue(action()), 'queued');
  h.active = false;
  await h.store.flush();
  assert.equal(await h.store.enqueue(action('completion.undo')), 'failed');
  assert.equal(calls, 1);
  assert.equal(h.snapshot.queue.length, 1);
});

test('owner deactivation stops sending remaining requests after in-flight response', async () => {
  const release = deferred();
  let calls = 0;
  const h = harness({ send: async () => { calls++; await release.promise; } });
  const first = h.store.enqueue(action()); await tick();
  const second = h.store.enqueue(action('completion.mark', 'stop-2')); await tick();
  h.active = false; release.resolve();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(h.saved.queue.length, 2);
});

test('permanent failure is visible and invalidates server state', async () => {
  const h = harness({ send: async () => { throw { response: { status: 403 } }; } });
  assert.equal(await h.store.enqueue(action('completion.undo')), 'failed');
  assert.equal(h.snapshot.queue.length, 0);
  assert.equal(h.snapshot.failed.length, 1);
  assert.equal(h.settled.length, 1);
});

test('a live mark rejected by the server (not on site) returns its reason and is not dead-lettered', async () => {
  const far = { response: { status: 400, data: { message: 'Siz Avlod hududida emassiz' } } };
  const h = harness({ send: async () => { throw far; } });
  const out = await h.store.enqueueWithError(action());
  assert.equal(out.result, 'failed');
  assert.equal(out.error, far);
  assert.deepEqual(h.snapshot, { queue: [], failed: [] });
  assert.equal(h.settled.length, 1);
});

test('a server outage keeps actions queued; only a day-old one becomes a visible dead letter', async () => {
  const h = harness({ send: async () => { throw { response: { status: 503 } }; } });
  await h.store.enqueue(action());
  for (let i = 0; i < 10; i++) await h.store.flush();
  assert.equal(h.snapshot.failed.length, 0);
  assert.equal(h.snapshot.queue[0].tries, 11);
  const realNow = Date.now;
  Date.now = () => realNow() + 25 * 60 * 60_000;
  try {
    await h.store.flush();
  } finally {
    Date.now = realNow;
  }
  assert.equal(h.snapshot.failed.length, 1);
  assert.equal(h.snapshot.queue.length, 0);
});

test('report retries retain the exact persisted request UUID', async () => {
  const sent = [];
  const h = harness({ send: async (a) => { sent.push(a.payload.clientRequestId); throw new Error('offline'); } });
  await h.store.enqueue({ kind: 'report.create', plate: '01A001AA', payload: { plate: '01A001AA', category: 'other' } });
  await h.store.flush();
  assert.deepEqual(sent, [reportId, reportId]);
  assert.equal(h.saved.queue[0].payload.clientRequestId, reportId);
});

test('failed storage write is not reported as queued or sent', async () => {
  const h = harness({ save: async () => { throw new Error('disk full'); } });
  assert.equal(await h.store.enqueue(action()), 'failed');
  assert.equal(h.sent.length, 0);
  assert.equal(h.snapshot.queue.length, 0);
});

const token = (data) => `header.${Buffer.from(JSON.stringify(data)).toString('base64url')}.signature`;
test('expired and malformed sessions are rejected and permissions remain explicit', () => {
  assert.equal(userFromToken('invalid'), null);
  assert.equal(userFromToken(token({ sub: 'old', exp: 1, role: 'developer' })), null);
  assert.equal(userFromToken(token({ sub: 'missing-exp', role: 'developer' })), null);
  const readOnly = userFromToken(token({ sub: 'driver', exp: Date.now() / 1000 + 60, permissions: ['driver:view', 100] }));
  assert.equal(readOnly.canDrive, true);
  assert.equal(readOnly.canDriveEdit, false);
  assert.deepEqual(readOnly.permissions, ['driver:view']);
});

test('failed replacement persistence retains the previous durable intent', async () => {
  let fail = false;
  const h = harness({ save: async () => { if (fail) throw new Error('disk full'); }, send: async () => { throw new Error('offline'); } });
  await h.store.enqueue(action());
  fail = true;
  assert.equal(await h.store.enqueue(action('completion.undo')), 'failed');
  assert.equal(h.snapshot.queue.length, 1);
  assert.equal(h.snapshot.queue[0].kind, 'completion.mark');
});

test('temporary removal persistence failure recovers on next flush', async () => {
  let writes = 0;
  const h = harness({ save: async () => { if (++writes === 2) throw new Error('disk busy'); } });
  assert.equal(await h.store.enqueue(action()), 'queued');
  assert.equal(h.snapshot.queue.length, 1);
  await h.store.flush();
  assert.equal(h.snapshot.queue.length, 0);
  assert.equal(h.sent.length, 2);
});

// ── Ish sessiyasi amallari (session.street / session.landfill) ─────────────
const PLATE = '01A001AA';
const street = (streetId, done = true) => ({
  kind: 'session.street', plate: PLATE, payload: { plate: PLATE, sessionId: 's1', streetId, done },
});
const landfill = (a) => ({
  kind: 'session.landfill', plate: PLATE, payload: { plate: PLATE, sessionId: 's1', action: a },
});

test('street mark dedupe replaces in place and keeps order relative to landfill steps', async () => {
  const h = harness({ send: async () => { throw new Error('offline'); } });
  await h.store.enqueue(street('st-1', true));
  await h.store.enqueue(landfill('depart'));
  await h.store.enqueue(street('st-1', false));
  const q = h.snapshot.queue;
  assert.equal(q.length, 2);
  assert.equal(q[0].kind, 'session.street');
  assert.equal(q[0].payload.done, false);
  assert.equal(q[1].kind, 'session.landfill');
  assert.equal(q[1].payload.action, 'depart');
  assert.equal(q[0].payload.date, undefined, 'session payloads get no service date');
});

test('landfill steps are never merged and replay in enqueue order', async () => {
  let online = false;
  const sent = [];
  const h = harness({ send: async (a) => { if (!online) throw new Error('offline'); sent.push(a.payload.action); } });
  for (const a of ['depart', 'arrive', 'dumped', 'return', 'resume']) {
    assert.equal(await h.store.enqueue(landfill(a)), 'queued');
  }
  assert.equal(h.snapshot.queue.length, 5);
  online = true;
  await h.store.flush();
  assert.deepEqual(sent, ['depart', 'arrive', 'dumped', 'return', 'resume']);
  assert.equal(h.snapshot.queue.length, 0);
});

test('send context marks first live attempt vs replay of a queued action', async () => {
  let online = false;
  const ctxs = [];
  const h = harness({ send: async (a, ctx) => { ctxs.push(ctx.replay); if (!online) throw new Error('offline'); } });
  assert.equal(await h.store.enqueue(street('st-1')), 'queued');
  online = true;
  await h.store.flush();
  assert.deepEqual(ctxs, [false, true]);
  ctxs.length = 0;
  assert.equal(await h.store.enqueue(street('st-2')), 'sent');
  assert.deepEqual(ctxs, [false]);
});

test('live 409 on a session action returns the server error and is not dead-lettered', async () => {
  const conflict = { response: { status: 409, data: { message: 'Avval chiqindi to‘kilganini belgilang' } } };
  const h = harness({ send: async () => { throw conflict; } });
  const out = await h.store.enqueueWithError(landfill('return'));
  assert.equal(out.result, 'failed');
  assert.equal(out.error, conflict);
  assert.equal(h.snapshot.queue.length, 0);
  assert.equal(h.snapshot.failed.length, 0);
  assert.equal(h.settled.length, 1);
});

test('replayed 409 swallowed by the sender settles silently; unswallowed replay failure is visible', async () => {
  let online = false;
  const conflict = { response: { status: 409 } };
  // Mirrors offline-queue.tsx: swallow 409 only when ctx.replay.
  const h = harness({ send: async (a, ctx) => {
    if (!online) throw new Error('offline');
    if (a.payload.action === 'dumped') { if (ctx.replay) return; throw conflict; }
    throw { response: { status: 400 } };
  } });
  assert.equal(await h.store.enqueue(landfill('dumped')), 'queued');
  online = true;
  await h.store.flush();
  assert.equal(h.snapshot.queue.length, 0);
  assert.equal(h.snapshot.failed.length, 0);
  // Non-409 permanent failure on replay goes to the visible failed list.
  online = false;
  await h.store.enqueue(landfill('arrive'));
  online = true;
  await h.store.flush();
  assert.equal(h.snapshot.failed.length, 1);
});

test('a live action resolves once it is sent, without waiting for actions queued after it', async () => {
  const release = deferred();
  const h = harness({ send: async (a) => { if (a.payload.mahallaServiceId === 'stop-2') await release.promise; } });
  const first = h.store.enqueue(action());
  const second = h.store.enqueue(action('completion.mark', 'stop-2'));
  assert.equal(await first, 'sent');
  assert.equal(h.snapshot.queue.length, 1, 'stop-2 still in flight');
  release.resolve();
  assert.equal(await second, 'sent');
  assert.equal(h.snapshot.queue.length, 0);
});

test('a live report rejected by the server returns its reason and is not dead-lettered', async () => {
  const bad = { response: { status: 400, data: { message: 'Mashina topilmadi' } } };
  const h = harness({ send: async () => { throw bad; } });
  const out = await h.store.enqueueWithError({ kind: 'report.create', plate: '01A001AA', payload: { plate: '01A001AA', category: 'other' } });
  assert.equal(out.result, 'failed');
  assert.equal(out.error, bad);
  assert.equal(h.snapshot.queue.length, 0);
  assert.equal(h.snapshot.failed.length, 0);
});

test('discarding failed actions clears them durably and leaves the queue alone', async () => {
  const permanent = Object.assign(new Error('bad'), { response: { status: 400 } });
  const h = harness({ send: async () => { throw permanent; } });
  await h.store.enqueue(action('completion.undo'));
  assert.equal(h.snapshot.failed.length, 1);
  await h.store.discardFailed();
  assert.deepEqual(h.snapshot, { queue: [], failed: [] });
  assert.deepEqual(h.saved, { queue: [], failed: [] });
});
