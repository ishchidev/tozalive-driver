// Ovoz pleeri: uzilgan/xato bo'lak navbatni abadiy band qilib qo'ymaydi.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');

/** Har test uchun yangi modul (ichki holat — current/pending — toza). */
function loadPlayer() {
  const file = path.join(SRC, 'lib/nav-voice-player.ts');
  const out = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const players = [];
  const spoken = [];
  const appState = [];
  const stubs = {
    react: { useSyncExternalStore: () => true },
    'react-native': { AppState: { addEventListener: (_e, fn) => appState.push(fn) } },
    '@react-native-async-storage/async-storage': {
      __esModule: true,
      default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
    },
    '@/lib/nav-voice': { cueId: (c) => c.id, cueText: (c) => c.id },
    '@/lib/nav-voice-clips': { UZ_CLIPS: { a: 1, b: 2, c: 3 } },
    'expo-audio': {
      setAudioModeAsync: () => Promise.resolve(),
      createAudioPlayer: (clip) => {
        const listeners = [];
        const p = {
          clip,
          played: false,
          removed: false,
          addListener: (_e, fn) => {
            listeners.push(fn);
            return { remove: () => listeners.splice(listeners.indexOf(fn), 1) };
          },
          emit: (st) => [...listeners].forEach((fn) => fn({ isLoaded: true, isBuffering: false, duration: 0, didJustFinish: false, error: null, ...st })),
          play: () => {
            p.played = true;
          },
          pause: () => {},
          remove: () => {
            p.removed = true;
          },
        };
        players.push(p);
        return p;
      },
    },
    'expo-speech': {
      speak: (text, opts) => spoken.push({ text, opts }),
      stop: () => Promise.resolve(),
    },
  };
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = module.paths;
  mod.require = (id) => (id in stubs ? stubs[id] : require(id));
  mod._compile(out.outputText, file);
  return { api: mod.exports, players, spoken, appState };
}

const cue = (id, kind = 'early') => ({ id, kind });

test('clipSafetyMs: davomiylik + 2 s, 10 s dan oshmaydi, noma’lumda zaxira', () => {
  const { api } = loadPlayer();
  assert.equal(api.clipSafetyMs(1.5), 3500);
  assert.equal(api.clipSafetyMs(30), api.VOICE_SAFETY_CAP_MS);
  assert.equal(api.clipSafetyMs(0), api.VOICE_SAFETY_FALLBACK_MS);
  assert.equal(api.clipSafetyMs(null), api.VOICE_SAFETY_FALLBACK_MS);
});

test('tugash xabari kelmasa ham navbatdagi gap aytiladi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, players } = loadPlayer();
  api.sayCue(cue('a'), 'uz');
  api.sayCue(cue('b'), 'uz'); // shoshilinch emas — navbatda
  assert.equal(players.length, 1);
  players[0].emit({ duration: 1 }); // 1 s + 2 s
  t.mock.timers.tick(2999);
  assert.equal(players.length, 1);
  t.mock.timers.tick(2);
  assert.equal(players.length, 2, 'b o‘ynadi');
  assert.equal(players[1].clip, 2);
  assert.ok(players[0].removed);
});

test('davomiylik noma’lum bo‘lsa ham zaxira taymeri ishlaydi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, players } = loadPlayer();
  api.sayCue(cue('a'), 'uz');
  api.sayCue(cue('b'), 'uz');
  t.mock.timers.tick(api.VOICE_SAFETY_FALLBACK_MS + 1);
  assert.equal(players.length, 2);
});

test('xato yoki yuklangandan keyin bo‘shatilish — tugagan', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, players } = loadPlayer();
  api.sayCue(cue('a'), 'uz');
  api.sayCue(cue('b'), 'uz');
  players[0].emit({ error: 'decoder failed' });
  assert.equal(players.length, 2);
  api.sayCue(cue('c'), 'uz');
  players[1].emit({ isLoaded: true, duration: 2 });
  players[1].emit({ isLoaded: false, isBuffering: false });
  assert.equal(players.length, 3);
});

test('yuklanishdan oldingi isLoaded=false bo‘lakni to‘xtatmaydi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, players } = loadPlayer();
  api.sayCue(cue('a'), 'uz');
  api.sayCue(cue('b'), 'uz');
  players[0].emit({ isLoaded: false, isBuffering: true });
  players[0].emit({ isLoaded: false, isBuffering: false });
  assert.equal(players.length, 1, 'a hali o‘ynamoqda');
});

test('TTS javob bermasa ham navbat qotmaydi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, spoken } = loadPlayer();
  api.sayCue(cue('x'), 'ru');
  api.sayCue(cue('y'), 'ru');
  assert.equal(spoken.length, 1);
  t.mock.timers.tick(api.VOICE_SAFETY_CAP_MS + 1);
  assert.equal(spoken.length, 2);
  assert.equal(spoken[1].text, 'y');
});

test('ilova fonga o‘tsa ovoz to‘xtaydi va navbat tozalanadi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { api, players, appState } = loadPlayer();
  api.sayCue(cue('a'), 'uz');
  api.sayCue(cue('b'), 'uz');
  assert.equal(appState.length, 1);
  appState[0]('background');
  assert.ok(players[0].removed);
  t.mock.timers.tick(20_000);
  assert.equal(players.length, 1, 'navbatdagi b aytilmadi');
  api.sayCue(cue('c'), 'uz');
  assert.equal(players.length, 2, 'pleer bo‘sh — yangi gap darhol');
});
