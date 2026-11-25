// Ko'cha yozuvi (recording-store) haqiqiy kodi bilan: faqat telefon/tarmoq
// chegarasi (GPS, AsyncStorage, API) almashtirilgan.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');

function load(file, stubs) {
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  });
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, file);
  return mod.exports;
}

/** Provider'ni har safar qaytadan "chizadigan" eng kichik React o'rnini bosuvchi. */
function miniReact() {
  const slots = [];
  let at = 0;
  const effects = [];
  const slot = (init) => {
    const i = at++;
    if (!(i in slots)) slots[i] = init();
    return i;
  };
  const React = {
    createContext: () => ({ Provider: 'Provider' }),
    createElement: (_type, props) => props,
    useContext: () => undefined,
    useRef: (v) => slots[slot(() => ({ current: v }))],
    useState: (v) => {
      const i = slot(() => v);
      return [slots[i], (next) => { slots[i] = typeof next === 'function' ? next(slots[i]) : next; }];
    },
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn, deps) => {
      // Faqat mount effektlari (deps = []) bir marta bajariladi.
      const i = slot(() => false);
      if (!slots[i] && deps && deps.length === 0) { slots[i] = true; effects.push(fn); }
    },
  };
  return { React, begin: () => { at = 0; }, runEffects: () => effects.splice(0).forEach((fn) => fn()) };
}

function setup(stored = {}) {
  const { React, begin, runEffects } = miniReact();
  const calls = { started: 0, finished: [], saved: new Map(Object.entries(stored)) };
  const gps = { onFix: null };
  const recGps = load(path.join(SRC, 'lib/recording/gps.ts'), {});
  const user = { id: 'u1', canRecord: true };
  const { RecordingProvider } = load(path.join(SRC, 'lib/recording/recording-store.tsx'), {
    react: { __esModule: true, default: React, ...React },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        setItem: async (k, v) => { calls.saved.set(k, v); },
        getItem: async (k) => calls.saved.get(k) ?? null,
        removeItem: async (k) => { calls.saved.delete(k); },
      },
    },
    '../location-permission': { locationPermission: async () => ({ status: 'granted' }) },
    'expo-location': {
      Accuracy: { BestForNavigation: 6 },
      hasServicesEnabledAsync: async () => true,
      watchPositionAsync: async (_o, cb) => { gps.onFix = cb; return { remove() { gps.onFix = null; } }; },
    },
    'expo-keep-awake': { activateKeepAwakeAsync: async () => {}, deactivateKeepAwake: async () => {} },
    '@/api/mapping': {
      startSession: async () => ({ id: `s${++calls.started}` }),
      pushPoints: async () => ({}),
      finishSession: async (id) => { calls.finished.push(id); },
    },
    '@/api/session': { httpStatus: () => null },
    './gps': recGps,
    '../auth': { useAuth: () => ({ user }), userFromToken: () => user },
    '../secure-token': { getToken: async () => 'token' },
  });
  const rec = () => { begin(); return RecordingProvider({ children: null }).value; };
  rec();
  runEffects();
  const fix = (lat, lng, t) => gps.onFix({ coords: { latitude: lat, longitude: lng, accuracy: 5, speed: 6 }, timestamp: t });
  return { rec, calls, fix };
}

const tick = () => new Promise((r) => setImmediate(r));

test('finishing without a single GPS point does not block the next drawing', async () => {
  const { rec, calls } = setup();
  assert.deepEqual(await rec().start('m1'), { ok: true });
  await rec().stop();
  await tick();
  assert.equal(rec().status, 'idle');
  const again = await rec().start('m1');
  await rec().discard();
  assert.deepEqual(again, { ok: true });
  assert.deepEqual(calls.finished.slice(0, 1), ['s1'], 'bo‘sh sessiya serverda ham yopiladi');
});

test('stop tells the screen whether anything was recorded', async () => {
  const { rec } = setup();
  await rec().start('m1');
  assert.deepEqual(await rec().stop(), { empty: true });
});

test('a recording with points is kept for review and still guarded', async () => {
  const { rec, fix } = setup();
  await rec().start('m1');
  fix(37.6758, 67.0025, 1_700_000_000_000);
  fix(37.6760, 67.0025, 1_700_000_004_000);
  assert.deepEqual(await rec().stop(), { empty: false });
  assert.equal(rec().status, 'finished');
  assert.equal(rec().coordinates.length, 2);
  assert.equal((await rec().start('m1')).ok, false, 'saqlanmagan yozuv ustidan boshlanmaydi');
  await rec().discard();
});

test('a refused start gives a reason code the screen translates, not raw text', async () => {
  const { rec, fix } = setup();
  await rec().start('m1');
  fix(37.6758, 67.0025, 1_700_000_000_000);
  fix(37.6760, 67.0025, 1_700_000_004_000);
  await rec().stop();
  assert.deepEqual(await rec().start('m1'), { ok: false, error: 'busy' });
  await rec().discard();
});

// Bitta nuqta — chiziq emas: "Chizib bo'lindi, 0 m" chiqib, saqlab bo'lmasdi.
test('one GPS point is not a street: treated as nothing recorded', async () => {
  const { rec, fix } = setup();
  await rec().start('m1');
  fix(37.6758, 67.0025, 1_700_000_000_000);
  assert.deepEqual(await rec().stop(), { empty: true });
  assert.equal(rec().status, 'idle');
});

test('an interrupted one-point recording is dropped and its server session closed', async () => {
  const point = { seq: 0, lat: 37.6758, lng: 67.0025, recordedAt: new Date(1_700_000_000_000).toISOString() };
  const saved = { sessionId: 's9', mahallaId: 'm1', startedAt: 1_700_000_000_000, seq: 1, points: [point], syncedSeq: 0, distanceMeters: 0 };
  const { rec, calls } = setup({ 'driver_active_session_v1:u1': JSON.stringify(saved) });
  for (let i = 0; i < 10; i++) await tick();
  assert.equal(rec().status, 'idle');
  assert.equal(calls.saved.size, 0);
  assert.deepEqual(calls.finished, ['s9']);
  assert.equal((await rec().start('m1')).ok, true);
  await rec().discard();
});
