// Mahalla ichida ko'chalar tartibi, "ko'cha qolib ketdi" va qaytarish.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const file = path.resolve(__dirname, '../src/lib/street-guide.ts');
const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(file, module);
mod.filename = file;
mod.paths = module.paths;
mod._compile(out.outputText, file);
const { createStreetGuide, samplePath } = mod.exports;

// Metrlar → koordinata (38° kenglik atrofida).
const LAT0 = 38;
const LNG0 = 67;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const pt = (x, y) => ({ lat: LAT0 + y / 111320, lng: LNG0 + x / KX });
const street = (id, pts, done = false) => ({ id, done, coordinates: pts.map(([x, y]) => [LNG0 + x / KX, LAT0 + y / 111320]) });

/** Nuqtalar orqali har 5 m da yurish; hodisalar ketma-ketligi qaytadi. */
function drive(update, streets, route, accuracy = 5) {
  const events = [];
  let state = null;
  for (let i = 0; i + 1 < route.length; i++) {
    const [x1, y1] = route[i];
    const [x2, y2] = route[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 5));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      const r = update(streets(), pt(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n), accuracy);
      state = r.state;
      for (const e of r.events) events.push(e.kind === 'all_done' ? 'all_done' : `${e.kind}:${e.id}${e.after ? ':' + e.after : ''}`);
    }
  }
  return { events, state };
}

test('namunalash: 200 m ko\'cha 15 m da', () => {
  const s = samplePath([pt(0, 0), pt(200, 0)]);
  assert.equal(s.length, 15);
  assert.ok(Math.abs(s[s.length - 1].lng - pt(200, 0).lng) < 1e-9);
});

test('eng yaqin ko\'chadan boshlaydi, tugagach keyingisiga — yaqin uchidan', () => {
  const list = [street('A', [[0, 0], [200, 0]]), street('B', [[0, 100], [200, 100]])];
  const update = createStreetGuide();
  const first = update(list, pt(-20, 0), 5);
  assert.equal(first.state.targetId, 'A');
  assert.deepEqual(first.events.map((e) => e.kind), ['enter']);
  assert.equal(Math.round((first.state.entry.lng - LNG0) * KX), 0);
  const { events, state } = drive(update, () => list, [[-20, 0], [200, 0]]);
  assert.deepEqual(events, ['next:B:done']);
  assert.equal(state.targetId, 'B');
  // Yaqin uchi — sharqiy (200, 100).
  assert.equal(Math.round((state.entry.lng - LNG0) * KX), 200);
});

test('ko\'chani tashlab boshqasiga ketsa — "qoldi", oxirida unga qaytaradi', () => {
  const list = [
    street('A', [[0, 0], [200, 0]]),
    street('B', [[0, 100], [200, 100]]),
    street('C', [[0, 400], [200, 400]]),
  ];
  const update = createStreetGuide();
  const { events, state } = drive(update, () => list, [
    [0, 0], [200, 0], // A
    [260, 0], [260, 400], // B'ga burilmay shimolga (ko'cha emas)
    [200, 400], [0, 400], // C
  ]);
  assert.deepEqual(events, ['enter:A', 'next:B:done', 'skipped:B', 'next:C:skip', 'next:B:return']);
  assert.equal(state.targetId, 'B');
  assert.deepEqual(state.skipped, ['B']);
  // B ham o'tilsa — hammasi tugadi.
  const end = drive(update, () => list, [[0, 400], [0, 100], [200, 100]]);
  assert.deepEqual(end.events, ['enter:B', 'all_done']);
  assert.deepEqual(end.state.skipped, []);
  assert.equal(end.state.allDone, true);
});

test('maqsadga borish yo\'li boshqa ko\'cha bo\'lsa — "qoldi" deyilmaydi', () => {
  // Maqsad D (kirishi 300 m); unga uzun E ko'chasining 300 m qismi bo'ylab boriladi.
  const list = [street('D', [[0, 300], [200, 300]]), street('E', [[-40, -500], [-40, 600]])];
  const update = createStreetGuide();
  assert.equal(update(list, pt(0, 0), 5).state.targetId, 'D');
  const { events } = drive(update, () => list, [[0, 0], [-40, 0], [-40, 290], [0, 300], [200, 300]]);
  assert.ok(!events.some((e) => e.startsWith('skipped')), events.join(','));
});

test('ko\'chani kesib o\'tish — unda ishlash emas', () => {
  const list = [
    street('A', [[0, 0], [300, 0]]),
    street('X', [[150, -150], [150, 150]]), // A'ni kesib o'tadi
    street('F', [[0, 500], [300, 500]]),
  ];
  const update = createStreetGuide();
  const { events } = drive(update, () => list, [[0, 0], [300, 0]]);
  assert.deepEqual(events.filter((e) => e.startsWith('skipped')), []);
});

test('ko\'pi o\'tilgan ko\'chadan keyingisiga o\'tish — ogohlantirishsiz', () => {
  const list = [street('A', [[0, 0], [300, 0]]), street('B', [[400, 300], [400, 600]])];
  const update = createStreetGuide();
  // A'ning 60 % i, keyin B'ga.
  const { events } = drive(update, () => list, [[0, 0], [180, 0], [180, 300], [400, 300], [400, 600]]);
  assert.ok(!events.some((e) => e.startsWith('skipped')), events.join(','));
  assert.ok(events.includes('all_done'), events.join(','));
});

test('server belgilagan ko\'cha o\'tkazib yuboriladi; qayta ochilsa — maqsad bo\'ladi', () => {
  let doneA = true;
  const list = () => [street('A', [[0, 0], [200, 0]], doneA), street('B', [[0, 100], [200, 100]])];
  const update = createStreetGuide();
  assert.equal(update(list(), pt(0, 0), 5).state.targetId, 'B');
  const r = drive(update, list, [[0, 0], [0, 100], [200, 100]]);
  assert.ok(r.events.includes('all_done'));
  doneA = false;
  // A allaqachon telefonda o'tilgan (0,0 dan boshlab) emas — qayta ochildi.
  const again = update(list(), pt(200, 100), 5);
  assert.equal(again.state.allDone, false);
  assert.equal(again.state.targetId, 'A');
});

// ---- Haqiqiy mahalla (Yoshlik, 19 ko'cha, mahalliy bazadan) ----------------
const REAL = require('./fixtures/yoshlik-streets.json').map((s) => ({ ...s, done: false }));
const M = 111320;
const dm = (a, b) => Math.hypot((b.lat - a.lat) * M, (b.lng - a.lng) * M * Math.cos((a.lat * Math.PI) / 180));

/** Ko'rsatmaga amal qiluvchi haydovchi: kirishga to'g'ri chiziqda, keyin ko'cha bo'ylab.
 *  `skipAt` — shu tartibdagi maqsadni tashlab, hali tegmagan eng uzoq ko'chaga ketadi.
 *  `noise` — GPS xatosi, metr (takrorlanadigan psevdotasodif). */
function realDrive({ skipAt = -1, noise = 0, accuracy = 6 } = {}) {
  const update = createStreetGuide();
  const byId = new Map(REAL.map((s) => [s.id, s]));
  const seen = new Set();
  const events = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  let pos = { lat: REAL[0].coordinates[0][1] + 0.003, lng: REAL[0].coordinates[0][0] + 0.003 };
  let state;
  const step = (p) => {
    pos = p;
    const k = noise / M;
    const r = update(REAL, { lat: p.lat + rnd() * k, lng: p.lng + rnd() * k / Math.cos((p.lat * Math.PI) / 180) }, accuracy);
    state = r.state;
    r.events.forEach((e) => events.push(e.kind + (e.after ? ':' + e.after : '')));
  };
  const goTo = (to) => {
    const from = pos;
    const n = Math.max(1, Math.ceil(dm(from, to) / 5));
    for (let i = 1; i <= n; i++) step({ lat: from.lat + ((to.lat - from.lat) * i) / n, lng: from.lng + ((to.lng - from.lng) * i) / n });
  };
  const along = (s, entry) => {
    let pts = s.coordinates.map(([lng, lat]) => ({ lat, lng }));
    if (entry && dm(entry, pts[0]) > dm(entry, pts[pts.length - 1])) pts = pts.reverse();
    goTo(pts[0]);
    pts.forEach(goTo);
  };
  step(pos);
  let targets = 0;
  while (!state.allDone && targets < 60) {
    const tgt = byId.get(state.targetId);
    if (!tgt) break;
    seen.add(tgt.id);
    if (targets++ === skipAt) {
      const other = REAL.filter((s) => !seen.has(s.id))
        .map((s) => ({ s, d: dm(pos, { lat: s.coordinates[0][1], lng: s.coordinates[0][0] }) }))
        .sort((a, b) => b.d - a.d)[0].s;
      seen.add(other.id);
      along(other, null);
      continue;
    }
    along(tgt, state.entry);
  }
  const count = (k) => events.filter((e) => e.startsWith(k)).length;
  return { allDone: state.allDone, skipped: count('skipped'), returns: count('next:return'), enter: count('enter') };
}

test('haqiqiy mahalla: ko\'rsatmaga amal qilinsa — 19 ko\'cha, 0 soxta "qoldi"', () => {
  assert.deepEqual(realDrive(), { allDone: true, skipped: 0, returns: 0, enter: 19 });
});

test('haqiqiy mahalla: GPS ±8 m xato bilan ham soxta "qoldi" yo\'q', () => {
  const r = realDrive({ noise: 8, accuracy: 10 });
  assert.equal(r.allDone, true);
  assert.equal(r.skipped, 0);
});

test('haqiqiy mahalla: tashlab ketilgan ko\'cha aniqlanadi va unga qaytariladi', () => {
  const r = realDrive({ skipAt: 3 });
  assert.equal(r.allDone, true);
  assert.equal(r.skipped, 1);
  assert.equal(r.returns, 1);
});

// ---- Ilova qayta ochilganda hisob tiklanadi --------------------------------
test('qayta ochilganda: o\'tilganlar, qolib ketgan va maqsad saqlanadi, soxta gap yo\'q', () => {
  const list = [
    street('A', [[0, 0], [200, 0]]),
    street('B', [[0, 100], [200, 100]]),
    street('C', [[0, 400], [200, 400]]),
  ];
  const first = createStreetGuide();
  drive(first, () => list, [[0, 0], [200, 0], [260, 0], [260, 400], [200, 400], [100, 400]]);
  const snap = JSON.parse(JSON.stringify(first.snapshot()));
  assert.deepEqual(snap.skipped, ['B']);
  assert.equal(snap.target, 'C');

  // Yangi ilova: saqlangan holat GPS'dan oldin tiklanadi.
  const again = createStreetGuide();
  again.restore(snap);
  const r = again(list, pt(100, 400), 5);
  assert.deepEqual(r.events, []);
  assert.equal(r.state.targetId, 'C');
  assert.equal(r.state.onTarget, true);
  assert.deepEqual(r.state.skipped, ['B']);
  // C'ning qolgani o'tilsa — B'ga qaytaradi (A qayta maqsad bo'lmaydi).
  const rest = drive(again, () => list, [[100, 400], [0, 400]]);
  assert.deepEqual(rest.events, ['next:B:return']);
});

test('qayta ochilganda: ko\'cha geometriyasi o\'zgargan bo\'lsa — o\'sha ko\'cha hisobi noldan', () => {
  const before = [street('A', [[0, 0], [200, 0]]), street('B', [[0, 300], [200, 300]])];
  const first = createStreetGuide();
  drive(first, () => before, [[0, 0], [200, 0]]);
  const snap = first.snapshot();
  const after = [street('A', [[0, 0], [400, 0]]), street('B', [[0, 300], [200, 300]])];
  const again = createStreetGuide();
  again.restore(snap);
  const r = again(after, pt(0, 300), 5);
  assert.ok(r.state.passed.length === 0, 'A endi uzunroq — o\'tilgan emas');
  assert.equal(r.state.allDone, false);
});
