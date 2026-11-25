// Til va yorug'/qorong'i rejim: bitta kichik ombor, telefonda saqlanadi.
//
// `t` (matnlar) va `drv`/`colors` (ranglar) shu ombordan o'qiydi. Ularni render
// paytida ishlatadigan HAR komponent `useAppearance()` ni chaqiradi — shunda
// til yoki rejim almashsa qayta chiziladi, ekran holati (yozilayotgan matn,
// tanlov, yozuv) esa yo'qolmaydi. Qoidani tests/appearance.test.cjs tekshiradi.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';

export type Lang = 'uz' | 'ru' | 'en';
export type ThemeMode = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export interface AppearanceState {
  ready: boolean;
  lang: Lang;
  mode: ThemeMode;
  scheme: Scheme;
  /** Haydovchi tilni o'zi tanlaganmi — birinchi ochilishda so'raladi. */
  langPicked: boolean;
}

const KEY = 'driver_appearance_v1';
export const LANGS: { code: Lang; label: string; ask: string }[] = [
  { code: 'uz', label: 'O‘zbekcha', ask: 'Tilni tanlang' },
  { code: 'ru', label: 'Русский', ask: 'Выберите язык' },
  { code: 'en', label: 'English', ask: 'Choose a language' },
];
const isLang = (v: unknown): v is Lang => v === 'uz' || v === 'ru' || v === 'en';
const isMode = (v: unknown): v is ThemeMode => v === 'system' || v === 'light' || v === 'dark';

const systemScheme = (): Scheme => (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

let state: AppearanceState = { ready: false, lang: 'uz', mode: 'system', scheme: systemScheme(), langPicked: false };
const listeners = new Set<() => void>();

function set(next: Partial<AppearanceState>) {
  const merged = { ...state, ...next };
  merged.scheme = merged.mode === 'system' ? systemScheme() : merged.mode;
  if (
    merged.ready === state.ready && merged.lang === state.lang &&
    merged.mode === state.mode && merged.scheme === state.scheme && merged.langPicked === state.langPicked
  ) return;
  state = merged;
  listeners.forEach((fn) => fn());
}

const save = () =>
  AsyncStorage.setItem(KEY, JSON.stringify({ lang: state.lang, mode: state.mode, langPicked: state.langPicked })).catch(() => {});

void (async () => {
  // Sukut — o'zbekcha: haydovchilar o'zbek, yangilanishda ilova tili kutilmaganda
  // almashmasin. Birinchi ochilishda kirishdan oldin bir marta so'raladi.
  let lang: Lang = 'uz';
  let mode: ThemeMode = 'system';
  let langPicked = false;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as { lang?: unknown; mode?: unknown; langPicked?: unknown }) : null;
    if (isLang(saved?.lang)) lang = saved.lang;
    if (isMode(saved?.mode)) mode = saved.mode;
    // Eski yozuvda belgi yo'q: boshqa til saqlangan bo'lsa — u tanlangan.
    langPicked = saved?.langPicked === true || lang !== 'uz';
  } catch {
    // Saqlanmagan / buzilgan — sukut qiymatlar.
  }
  set({ ready: true, lang, mode, langPicked });
})();

// Qurilma rejimi (masalan kechqurun) o'zgarsa — "Qurilma" tanlangan bo'lsa ergashamiz.
Appearance.addChangeListener(() => set({}));

export const getAppearance = (): AppearanceState => state;
export function subscribeAppearance(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function setLang(lang: Lang) {
  set({ lang, langPicked: true });
  void save();
}
export function setThemeMode(mode: ThemeMode) {
  set({ mode });
  void save();
}

/** Til/rejim o'zgarganda komponentni qayta chizadi. */
export function useAppearance(): AppearanceState {
  return useSyncExternalStore(subscribeAppearance, getAppearance, getAppearance);
}
