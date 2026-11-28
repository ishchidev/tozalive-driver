// Ovozli yo'l ko'rsatishni o'ynatish va "ovoz yoqilgan/o'chirilgan" sozlamasi.
// O'zbekcha — oldindan yozilgan bo'laklar (internetsiz, telefonda o'zbek ovozi
// bo'lmasa ham ishlaydi). Ruscha/inglizcha — telefonning o'z sintezatori.
// Native modul bo'lmagan eski build'da jim qoladi, ilova yiqilmaydi.
import { useSyncExternalStore } from 'react';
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

function finish() {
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
      current = { player, done: finish };
      const sub = player.addListener('playbackStatusUpdate', (st) => {
        if (st.didJustFinish) {
          sub.remove();
          if (current?.player === player) finish();
        }
      });
      player.play();
      return;
    } catch {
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
  s.speak(cueText(cue, lang), { language: SPEECH_LANG[lang], rate: 0.95, onDone: end, onStopped: end, onError: end });
}

export function stopVoice() {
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
