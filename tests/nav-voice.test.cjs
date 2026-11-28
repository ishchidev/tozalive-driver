// Ovozli yo'l ko'rsatish: qachon, nima va necha marta aytiladi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');
function load(file, stubs = {}) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, file);
  return mod.exports;
}
const road = load(path.join(SRC, 'lib/road-route.ts'));
const { createAnnouncer, allCues, cueId, cueText, pickDist } = load(path.join(SRC, 'lib/nav-voice.ts'), {
  '@/lib/road-route': road,
});

/** Burilishga `start` metrdan boshlab har soniyada `speed` m/s bilan yaqinlashish. */
function drive(say, { start, speed, maneuver = 'TURN_LEFT', routeId = 'r1', afterM = 5000, t0 = 0 }) {
  const heard = [];
  for (let d = start, t = t0; d >= -20; d -= speed, t += 1000) {
    const cue = say({ routeId, leftM: afterM + Math.max(0, d), next: { maneuver, meters: Math.max(0, d) }, speed, off: false, now: t });
    if (cue) heard.push({ d: Math.round(d), id: cueId(cue) });
  }
  return heard;
}

test('shaharda: oldindan bir marta, burilishda "hozir" bir marta', () => {
  const heard = drive(createAnnouncer(), { start: 900, speed: 10 });
  assert.deepEqual(heard.map((h) => h.id), ['left_300', 'left_now']);
  assert.ok(heard[0].d <= 380 && heard[0].d >= 250, `early at ${heard[0].d}`);
  assert.ok(heard[1].d <= 60 && heard[1].d >= 35, `now at ${heard[1].d}`);
});

test('trassada: 2 km dan, keyin oldindan, keyin hozir', () => {
  const heard = drive(createAnnouncer(), { start: 3000, speed: 25, maneuver: 'TURN_RIGHT' });
  assert.deepEqual(heard.map((h) => h.id), ['right_2000', 'right_1000', 'right_now']);
});

test('qisqa qadam: burilish yaqin bo\'lsa — darhol "hozir"', () => {
  const heard = drive(createAnnouncer(), { start: 30, speed: 8 });
  assert.deepEqual(heard.map((h) => h.id), ['left_now']);
});

test('to\'g\'ri yurish aytilmaydi', () => {
  const heard = drive(createAnnouncer(), { start: 600, speed: 10, maneuver: 'STRAIGHT' });
  assert.deepEqual(heard, []);
});

test('ketma-ket ikki burilish — har biri o\'z ogohlantirishini oladi', () => {
  const say = createAnnouncer();
  const a = drive(say, { start: 400, speed: 10, maneuver: 'TURN_LEFT', afterM: 2000 });
  const b = drive(say, { start: 400, speed: 10, maneuver: 'TURN_RIGHT', afterM: 1600, t0: 60_000 });
  assert.deepEqual(a.map((h) => h.id), ['left_300', 'left_now']);
  assert.deepEqual(b.map((h) => h.id), ['right_300', 'right_now']);
});

test('yangi marshrut (tirbandlik yangilandi), o\'sha burilish — qayta aytilmaydi', () => {
  const say = createAnnouncer();
  const first = drive(say, { start: 400, speed: 10, routeId: 'r1' }).filter((h) => h.d > 200);
  assert.deepEqual(first.map((h) => h.id), ['left_300']);
  const cue = say({ routeId: 'r2', leftM: 5200, next: { maneuver: 'TURN_LEFT', meters: 200 }, speed: 10, off: false, now: 99_000 });
  assert.equal(cue, null);
});

test('yo\'ldan chiqish: bir marta aytiladi, qayta yo\'lda yangi ko\'rsatma', () => {
  const say = createAnnouncer();
  const off = (now) => say({ routeId: 'r1', leftM: 1000, next: { maneuver: 'TURN_LEFT', meters: 200 }, speed: 10, off: true, now });
  assert.equal(cueId(off(0)), 'off');
  assert.equal(off(1000), null);
  assert.equal(off(5000), null);
  // Yangi yo'l keldi — burilish yana aytiladi.
  const back = say({ routeId: 'r2', leftM: 1500, next: { maneuver: 'TURN_RIGHT', meters: 280 }, speed: 10, off: false, now: 8000 });
  assert.equal(cueId(back), 'right_300');
  // Tez orada yana chiqsa — takrorlanmaydi (45 s).
  assert.equal(off(20_000), null);
  say({ routeId: 'r2', leftM: 1500, next: { maneuver: 'TURN_RIGHT', meters: 250 }, speed: 10, off: false, now: 50_000 });
  assert.equal(cueId(off(60_000)), 'off');
});

test('masofa yaxlitlash', () => {
  assert.equal(pickDist(280), 300);
  assert.equal(pickDist(130), 100);
  assert.equal(pickDist(420), 500);
  assert.equal(pickDist(1300), 1000);
  assert.equal(pickDist(5000), 2000);
});

test('har ovoz bo\'lagining nomi yagona, o\'zbekcha matnda raqam yo\'q', () => {
  const cues = allCues();
  const ids = cues.map(cueId);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 43);
  for (const c of cues) {
    for (const lang of ['uz', 'ru', 'en']) {
      const text = cueText(c, lang);
      assert.ok(text.length > 3, `${cueId(c)} ${lang}`);
      assert.doesNotMatch(text, /\d/, `${cueId(c)} ${lang}: ${text}`);
    }
  }
  assert.equal(cueText({ kind: 'turn', turn: 'right', dist: 300 }, 'uz'), 'Uch yuz metrdan keyin o‘ngga buriling.');
});
