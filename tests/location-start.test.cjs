// Fon kuzatuvi haqiqiy kodi bilan. Android'da kuzatilgan ikki xato:
// 1) ruxsat berilgan bo'lsa ham so'rash tizim oynasini ochib-yopadi (cheksiz aylanish);
// 2) ilova bir lahza "orqada" bo'lsa xizmat rad etiladi va boshqa urinilmasdi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');
function load(file, stubs) {
  const filename = path.join(SRC, file);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, filename);
  return mod.exports;
}

function permission(current, answer = { status: 'granted', canAskAgain: true }) {
  let asked = 0;
  const { locationPermission } = load('lib/location-permission.ts', {
    'expo-location': {
      getForegroundPermissionsAsync: async () => current,
      requestForegroundPermissionsAsync: async () => { asked += 1; return answer; },
    },
  });
  return { locationPermission, asked: () => asked };
}

test('a granted permission is never requested again', async () => {
  const p = permission({ status: 'granted', canAskAgain: true });
  assert.equal((await p.locationPermission()).status, 'granted');
  assert.equal(p.asked(), 0);
});

test('a missing permission is requested once the driver asked for it', async () => {
  const p = permission({ status: 'undetermined', canAskAgain: true });
  assert.equal((await p.locationPermission()).status, 'granted');
  assert.equal(p.asked(), 1);
});

test('a re-check and a blocked permission open no system window', async () => {
  const recheck = permission({ status: 'denied', canAskAgain: true });
  assert.equal((await recheck.locationPermission(false)).status, 'denied');
  assert.equal(recheck.asked(), 0);
  const blocked = permission({ status: 'denied', canAskAgain: false });
  assert.equal((await blocked.locationPermission()).canAskAgain, false);
  assert.equal(blocked.asked(), 0);
});

function tracker() {
  const st = { foreground: true, starts: 0, stops: 0, watchers: 0, onStart: null, listeners: new Set() };
  const AppState = {
    currentState: 'active',
    addEventListener: (_e, fn) => { st.listeners.add(fn); return { remove: () => st.listeners.delete(fn) }; },
  };
  const saved = new Map();
  const mod = load('lib/tracking/tracker.ts', {
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: {
        getItem: async (k) => saved.get(k) ?? null,
        setItem: async (k, v) => { saved.set(k, v); },
        removeItem: async (k) => { saved.delete(k); },
      },
    },
    'expo-location': {
      Accuracy: { High: 4 },
      ActivityType: { AutomotiveNavigation: 2 },
      startLocationUpdatesAsync: async () => {
        st.starts += 1;
        st.onStart?.();
        if (!st.foreground) throw new Error('Foreground service cannot be started when the application is in the background');
      },
      hasStartedLocationUpdatesAsync: async () => true,
      stopLocationUpdatesAsync: async () => { st.stops += 1; },
      watchPositionAsync: async () => { st.watchers += 1; return { remove() { st.watchers -= 1; } }; },
    },
    'expo-task-manager': { defineTask(_name, fn) { st.task = fn; } },
    'react-native': { Platform: { OS: 'android' }, AppState },
    '@/api/session': { httpStatus: () => undefined, sendTrackPoints: async () => ({}) },
    '@/api/shift': { sendShiftPoints: async () => ({}) },
    '@/lib/i18n': { t: {} },
    '@/theme/tokens': { drv: {} },
    '@/lib/secure-token': { sessionPresence: async () => st.presence ?? 'yes' },
    './track-store': { TrackStore: class { constructor(deps) { st.deps = deps; } async flush() {} async add() { st.added = (st.added ?? 0) + 1; } async lastAt() { return null; } } },
    './workday': { setWorkdayClosedHandler() {}, shiftIdOf: () => null, workday: { state: { ended: [] }, expire: async () => false } },
  });
  return { st, mod, AppState };
}

test('a start refused right after a system window is retried, not given up', async () => {
  const { st, mod } = tracker();
  st.foreground = false;
  st.onStart = () => { if (st.starts === 1) setTimeout(() => { st.foreground = true; }, 20); };
  await mod.startTracking('shift:a');
  assert.equal(mod.getTrackSnapshot().mode, 'background');
  assert.equal(st.watchers, 0);
});

test('the fallback is upgraded to the background service on the next try', async () => {
  const { st, mod } = tracker();
  st.foreground = false;
  await mod.startTracking('shift:a');
  assert.equal(mod.getTrackSnapshot().mode, 'foreground');
  assert.equal(st.watchers, 1);
  await mod.startTracking('shift:a');
  assert.equal(st.watchers, 1, 'the fallback watcher is not doubled');
  st.foreground = true;
  await mod.startTracking('shift:a');
  assert.equal(mod.getTrackSnapshot().mode, 'background');
  assert.equal(st.watchers, 0);
});

test('the service is started only after the app is back in front', async () => {
  const { st, mod, AppState } = tracker();
  AppState.currentState = 'background';
  const done = mod.startTracking('shift:a');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(st.starts, 0);
  AppState.currentState = 'active';
  for (const fn of [...st.listeners]) fn('active');
  await done;
  assert.equal(st.starts, 1);
  assert.equal(st.listeners.size, 0);
  assert.equal(mod.getTrackSnapshot().mode, 'background');
});

test('a day ended while the service was starting leaves nothing running', async () => {
  const { st, mod, AppState } = tracker();
  AppState.currentState = 'background';
  const done = mod.startTracking('shift:a');
  await new Promise((r) => setTimeout(r, 10));
  await mod.stopTracking('shift:a');
  AppState.currentState = 'active';
  for (const fn of [...st.listeners]) fn('active');
  await done;
  assert.equal(st.starts, 0);
  assert.equal(st.watchers, 0);
  assert.equal(mod.getTrackSnapshot().mode, 'off');
});

test('a signed-out phone stops recording even when the app is closed (headless task)', async () => {
  const { st, mod } = tracker();
  await mod.startTracking('shift:a');
  assert.equal(mod.getTrackSnapshot().mode, 'background');
  st.presence = 'no';
  const loc = { timestamp: Date.now(), coords: { latitude: 37.7, longitude: 67, accuracy: 5, speed: 0, heading: 0 } };
  await st.task({ data: { locations: [loc] } });
  assert.equal(mod.getTrackSnapshot().mode, 'off');
  assert.equal(st.stops, 1);
  assert.equal(st.added ?? 0, 0);
});

test('an unreadable keychain (unknown) does not stop recording', async () => {
  const { st, mod } = tracker();
  await mod.startTracking('shift:a');
  st.presence = 'unknown';
  const loc = { timestamp: Date.now(), coords: { latitude: 37.7, longitude: 67, accuracy: 5, speed: 0, heading: 0 } };
  await st.task({ data: { locations: [loc] } });
  assert.equal(mod.getTrackSnapshot().mode, 'background');
  assert.equal(st.added, 1);
});

test('a rejected session does not block tracking of the next work day', async () => {
  const { st, mod } = tracker();
  await mod.startTracking('sess-1');
  st.deps.onRejected('sess-1');
  assert.equal(mod.isRejectedOwner('sess-1'), true);
  assert.equal(mod.isRejectedOwner('shift:b'), false);
  await mod.startTracking('shift:b');
  const snap = mod.getTrackSnapshot();
  assert.equal(snap.owner, 'shift:b');
  assert.equal(snap.mode, 'background');
  assert.equal(snap.rejected, false);
});
