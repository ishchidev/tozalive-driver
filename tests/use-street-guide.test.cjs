// useStreetGuide: saqlangan holat GPS hisobidan oldin tiklanadi, holat saqlanadi,
// eski sessiyalar yozuvi o'chiriladi, tiklashda soxta ovoz yo'q.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');
function load(file, stubs = {}) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, file);
  return mod.exports;
}

/** Bog'liqliklarni hisobga oluvchi eng kichik hook muhiti. */
function miniReact() {
  const slots = [];
  let at = 0;
  let queue = [];
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const React = {
    useRef: (v) => {
      const i = at++;
      if (!(i in slots)) slots[i] = { current: v };
      return slots[i];
    },
    useState: (v) => {
      const i = at++;
      if (!(i in slots)) slots[i] = typeof v === 'function' ? v() : v;
      return [slots[i], (next) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
    },
    useMemo: (fn, deps) => {
      const i = at++;
      if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: fn() };
      return slots[i].value;
    },
    useEffect: (fn, deps) => {
      const i = at++;
      const prev = slots[i];
      if (!prev || !same(prev.deps, deps)) {
        slots[i] = { deps, cleanup: prev?.cleanup };
        queue.push(() => {
          prev?.cleanup?.();
          slots[i].cleanup = fn() || undefined;
        });
      }
    },
  };
  return {
    React,
    render: (fn) => {
      at = 0;
      const out = fn();
      const run = queue;
      queue = [];
      run.forEach((f) => f());
      return out;
    },
  };
}

const LAT0 = 38;
const LNG0 = 67;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const pt = (x, y) => ({ lat: LAT0 + y / 111320, lng: LNG0 + x / KX });
const street = (id, pts) => ({ id, name: id, done: false, lengthMeters: 200, doneAt: null, source: null, coordinates: pts.map(([x, y]) => [LNG0 + x / KX, LAT0 + y / 111320]) });
const STREETS = [street('A', [[0, 0], [200, 0]]), street('B', [[0, 100], [200, 100]]), street('C', [[0, 400], [200, 400]])];
const tick = () => new Promise((r) => setImmediate(r));

function setup(stored) {
  const { React, render } = miniReact();
  const store = new Map(Object.entries(stored));
  const said = [];
  const guideMod = load(path.join(SRC, 'lib/street-guide.ts'));
  const appState = { cb: null };
  const { useStreetGuide } = load(path.join(SRC, 'lib/use-street-guide.ts'), {
    react: { __esModule: true, default: React, ...React },
    'react-native': { AppState: { addEventListener: (_e, cb) => { appState.cb = cb; return { remove() {} }; } } },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (k) => store.get(k) ?? null,
        setItem: async (k, v) => { store.set(k, v); },
        getAllKeys: async () => [...store.keys()],
        multiRemove: async (ks) => { ks.forEach((k) => store.delete(k)); },
      },
    },
    '@/lib/street-guide': guideMod,
    '@/lib/nav-voice-player': { sayCue: (c) => said.push(c.kind) },
    '@/lib/appearance': { getAppearance: () => ({ lang: 'uz' }), baseLang: (l) => (l === 'uz-Cyrl' ? 'uz' : l) },
  });
  const use = (p) => render(() => useStreetGuide('S1', STREETS, p, 5, true));
  return { use, store, said, guideMod, appState };
}

/** Boshqa ilova nusxasida: A o'tilgan, B tashlab ketilgan, C ning yarmi o'tilgan. */
function savedSnapshot(guideMod) {
  const g = guideMod.createStreetGuide();
  const route = [[0, 0], [200, 0], [260, 0], [260, 400], [200, 400], [100, 400]];
  for (let i = 0; i + 1 < route.length; i++) {
    const [x1, y1] = route[i];
    const [x2, y2] = route[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / 5));
    for (let k = 0; k <= n; k++) g(STREETS, pt(x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n), 5);
  }
  return JSON.stringify(g.snapshot());
}

test('saqlangan holat tiklanadi: maqsad, qolib ketgan ko\'cha, soxta gap yo\'q', async () => {
  const guideMod = load(path.join(SRC, 'lib/street-guide.ts'));
  const { use, said, store } = setup({
    'driver_street_guide_v1:S1': savedSnapshot(guideMod),
    'driver_street_guide_v1:OLD': '{}',
    other_key: 'x',
  });
  // Yuklanmaguncha hisob yo'q (aks holda boshqa maqsad tanlanib qolardi).
  assert.equal(use(pt(100, 400)), null);
  await tick();
  await tick();
  const state = use(pt(100, 400));
  assert.equal(state.targetId, 'C');
  assert.equal(state.onTarget, true);
  assert.deepEqual(state.skipped, ['B']);
  assert.deepEqual(said, []);
  // Eski sessiya yozuvi o'chdi, boshqa kalitlarga tegilmadi.
  assert.equal(store.has('driver_street_guide_v1:OLD'), false);
  assert.equal(store.get('other_key'), 'x');
});

test('holat saqlanadi va ilova fonga o\'tganda ham yoziladi', async () => {
  const { use, store, said, appState } = setup({});
  use(pt(-20, 0));
  await tick();
  await tick();
  let s = use(pt(-20, 0));
  assert.equal(s.targetId, 'A');
  for (let x = 0; x <= 200; x += 5) s = use(pt(x, 0));
  assert.equal(s.targetId, 'B');
  assert.deepEqual(said, ['street_done']);
  // Maqsad almashganda darhol yozildi (A ning 80 % i o'tilgan payt).
  const saved = JSON.parse(store.get('driver_street_guide_v1:S1'));
  assert.equal(saved.target, 'B');
  assert.match(saved.covered.A, /^1{12}/);
  // Fonga o'tganda — oxirgi holat (A to'liq).
  appState.cb('background');
  assert.match(JSON.parse(store.get('driver_street_guide_v1:S1')).covered.A, /^1+$/);
});
