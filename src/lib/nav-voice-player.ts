// Ovozli yo'l ko'rsatishni o'ynatish va "ovoz yoqilgan/o'chirilgan" sozlamasi.
// O'zbekcha — oldindan yozilgan bo'laklar (internetsiz, telefonda o'zbek ovozi
// bo'lmasa ham ishlaydi). Ruscha/inglizcha — telefonning o'z sintezatori.
// Native modul bo'lmagan eski build'da jim qoladi, ilova yiqilmaydi.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cueId, cueText, type Cue, type VoiceLang } from '@/lib/nav-voice';
import { UZ_CLIPS } from '@/lib/nav-voice-clips';

type AudioModule = typeof import('expo-audio');
type SpeechModule = typeof import('expo-speech');
type Player = ReturnType<AudioModule['createAudioPlayer']>;

let audio: AudioModule | null | undefined;
let speech: SpeechModule | null | undefined;
function audioMod(): AudioModule | null {
  if (audio === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- native modulsiz build'da yiqilmasin
      audio = require('expo-audio') as AudioModule;
      // Telefon "jim" rejimida ham eshitiladi, musiqa/radio ovozi pasayadi.
      audio.setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => {});
    } catch {
      audio = null;
    }
  }
  return audio;
}
function speechMod(): SpeechModule | null {
  if (speech === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- native modulsiz build'da yiqilmasin
      speech = require('expo-speech') as SpeechModule;
    } catch {
      speech = null;
    }
  }
  return speech;
}

// ---- Sozlama: ovoz yoqilganmi ----
const KEY = 'driver_nav_voice_v1';
let enabled = true;
const listeners = new Set<() => void>();
AsyncStorage.getItem(KEY)
  .then((v) => {
    if (v === '0' && enabled) {
      enabled = false;
      listeners.forEach((l) => l());
    }
  })
  .catch(() => {});

export function setVoiceEnabled(on: boolean) {
  if (on === enabled) return;
  enabled = on;
  if (!on) stopVoice();
  AsyncStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
  listeners.forEach((l) => l());
}
export function useVoiceEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => enabled,
  );
}

// ---- O'ynatish ----
/** Muhim gaplar navbatni kutmaydi — eskisini to'xtatib aytiladi. */
const urgent = (cue: Cue) => cue.kind === 'now' || cue.kind === 'off';
const SPEECH_LANG: Record<VoiceLang, string> = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US' };

let current: { player: Player | null; done: () => void } | null = null;
let pending: { cue: Cue; lang: VoiceLang } | null = null;

/** Bo'lak tugaganini bildirmasa (uzilish, xato) — ko'pi bilan shuncha kutiladi. */
export const VOICE_SAFETY_CAP_MS = 10_000;
/** Davomiyligi noma'lum bo'lak/gap uchun. */
export const VOICE_SAFETY_FALLBACK_MS = 8_000;
/** Xavfsizlik taymeri: davomiylik + 2 s, ko'pi bilan 10 s. */
export function clipSafetyMs(durationSec?: number | null): number {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return VOICE_SAFETY_FALLBACK_MS;
  return Math.min(Math.round(durationSec * 1000) + 2000, VOICE_SAFETY_CAP_MS);
}

let safety: ReturnType<typeof setTimeout> | null = null;
function clearSafety() {
  if (safety) clearTimeout(safety);
  safety = null;
}
/** `owner` hali o'ynayotgan bo'lsa, `ms` dan keyin majburan tugatiladi. */
function armSafety(owner: NonNullable<typeof current>, ms: number) {
  clearSafety();
  safety = setTimeout(() => {
    safety = null;
    if (current === owner) {
      try {
        if (owner.player) owner.player.pause();
        else speechMod()?.stop().catch(() => {});
      } catch {
        // e'tiborsiz
      }
      finish();
    }
  }, ms);
}

function finish() {
  clearSafety();
  const was = current;
  current = null;
  try {
    was?.player?.remove();
  } catch {
    // allaqachon bo'shatilgan
  }
  const next = pending;
  pending = null;
  if (next) play(next.cue, next.lang);
}

function play(cue: Cue, lang: VoiceLang) {
  const clip = lang === 'uz' ? UZ_CLIPS[cueId(cue)] : undefined;
  const a = clip != null ? audioMod() : null;
  if (a && clip != null) {
    try {
      const player = a.createAudioPlayer(clip);
      const me = { player, done: finish };
      current = me;
      armSafety(me, clipSafetyMs(null));
      let loaded = false;
      let timed = false;
      const sub = player.addListener('playbackStatusUpdate', (st) => {
        if (st.isLoaded) loaded = true;
        // Yuklangandan keyin bo'shatildi yoki xato — tugagan deb hisoblanadi
        // (aks holda pleer abadiy "band" qolib, keyingi gaplar tashlanardi).
        const broken = !!st.error || (loaded && st.isLoaded === false && !st.isBuffering);
        if (st.didJustFinish || broken) {
          sub.remove();
          if (current === me) finish();
          return;
        }
        if (!timed && st.duration > 0 && current === me) {
          timed = true;
          armSafety(me, clipSafetyMs(st.duration));
        }
      });
      player.play();
      return;
    } catch {
      clearSafety();
      current = null;
    }
  }
  const s = speechMod();
  if (!s) return;
  const me = { player: null, done: finish };
  current = me;
  const end = () => {
    if (current === me) finish();
  };
  // TTS javob bermasa (onDone/onStopped/onError kelmasa) ham navbat qotib qolmaydi.
  armSafety(me, VOICE_SAFETY_CAP_MS);
  s.speak(cueText(cue, lang), { language: SPEECH_LANG[lang], rate: 0.95, onDone: end, onStopped: end, onError: end });
}

export function stopVoice() {
  clearSafety();
  pending = null;
  const was = current;
  current = null;
  try {
    was?.player?.pause();
    was?.player?.remove();
  } catch {
    // e'tiborsiz
  }
  if (!was?.player) speechMod()?.stop().catch(() => {});
}

// Ilova fonga o'tdi — gap to'xtatiladi (fonda o'ynash yo'q; tugash xabari
// kelmay pleer "band" qolmasin).
try {
  AppState.addEventListener('change', (state) => {
    if (state === 'background') stopVoice();
  });
} catch {
  // AppState yo'q muhit (test)
}

/** Gapni aytadi (ovoz o'chirilgan bo'lsa — jim). */
export function sayCue(cue: Cue, lang: VoiceLang) {
  if (!enabled) return;
  if (current) {
    if (urgent(cue)) {
      stopVoice();
    } else {
      pending = { cue, lang };
      return;
    }
  }
  play(cue, lang);
}
