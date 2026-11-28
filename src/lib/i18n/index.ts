// To'rt til (uz / uz-Cyrl / ru / en). Kirill — uz matnlarining o'girmasi. `t.kalit` — joriy tildagi matn; `tf` — {x} qiymatli matn.
// Modul darajasida `t.x` ni o'zgaruvchiga olib qo'ymang (til almashsa eski qoladi) —
// getter yoki render ichida o'qing. `t` ni ishlatgan komponent `useAppearance()` chaqiradi.
import { getAppearance, type Lang } from '@/lib/appearance';
import { toCyrillicUz } from './cyrillic';
import { en } from './en';
import { ru } from './ru';
import { localizeServerText } from './server-text';
import { uz, type Dict } from './uz';

// Kirill lug'ati so'ralganda bir marta o'giriladi (kesh).
const cyrCache = new Map<string, string>();
const uzCyrl: Dict = new Proxy({} as Dict, {
  get: (_, key: string) => {
    let v = cyrCache.get(key);
    if (v === undefined) {
      const src = uz[key as StringKey];
      if (src === undefined) return undefined;
      v = toCyrillicUz(src);
      cyrCache.set(key, v);
    }
    return v;
  },
});

const DICTS: Record<Lang, Dict> = { uz, 'uz-Cyrl': uzCyrl, ru, en };
export type StringKey = keyof Dict;

export const t: Dict = new Proxy({} as Dict, {
  get: (_, key: string) => DICTS[getAppearance().lang][key as StringKey] ?? uz[key as StringKey],
});

/** "{name} hududiga ketilmoqda…" — qiymatlar o'rniga qo'yiladi. */
export function tf(key: StringKey, vars: Record<string, string | number>): string {
  return t[key].replace(/\{(\w+)\}/g, (all, k: string) => (k in vars ? String(vars[k]) : all));
}

/** Dispetcher o'qiydigan matn — doim o'zbekcha (masalan xabar izohi). */
export const uzText = (key: StringKey): string => uz[key];

/** Server xabarini (o'zbekcha) joriy tilga. */
export const serverText = (text: string): string => {
  const lang = getAppearance().lang;
  return lang === 'uz-Cyrl' ? toCyrillicUz(text) : localizeServerText(text, lang);
};

/** Serverdan kelgan nom (mahalla, ko'cha) — kirill tanlangan bo'lsa o'giriladi. */
export const nameText = (text: string | null | undefined): string =>
  text && getAppearance().lang === 'uz-Cyrl' ? toCyrillicUz(text) : text ?? '';

/** To'liq oy nomlari (1..12 → 0..11). */
export const monthsLong = (): string[] => [
  t.mo_1, t.mo_2, t.mo_3, t.mo_4, t.mo_5, t.mo_6, t.mo_7, t.mo_8, t.mo_9, t.mo_10, t.mo_11, t.mo_12,
];

export const weekdayFull = (day: string): string => t[`df_${day}` as StringKey] ?? '';
export const weekdayShort = (day: string): string => t[`wd_${day}` as StringKey] ?? '';
