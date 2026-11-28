// Ranglar: yagona manba — palette.json (yorug' va qorong'i). Tailwind klasslari
// (`bg-surface`, `text-dink`…) CSS o'zgaruvchilar orqali, ikonka/inline uslublar
// `drv` / `colors` orqali shu palitradan o'qiydi. Render paytida ishlatgan
// komponent `useAppearance()` ni chaqiradi.
import { getAppearance, type Scheme } from '@/lib/appearance';
import palette from './palette.json';

type Palette = typeof palette.light;
type Token = keyof Palette;

/** Xarita doim sun'iy yo'ldosh ustida — rejimdan qat'i nazar o'zgarmaydigan ranglar. */
export const fixed: Palette = palette.light;

function live<K extends string>(names: Record<K, Token | '#FFFFFF'>): Record<K, string> {
  return new Proxy({} as Record<K, string>, {
    get: (_, key: string) => {
      const token: Token | '#FFFFFF' = names[key as K];
      return token === '#FFFFFF' ? token : palette[getAppearance().scheme][token as Token];
    },
  });
}

/** XARITALASH ekranlari. */
export const colors = live({
  primary: 'primary', primaryDeep: 'primaryDeep', primarySoft: 'primarySoft',
  record: 'record', recordSoft: 'recordSoft', primaryInk: 'primaryInk', recordInk: 'recordInk', canvas: 'canvas', card: 'card', line: 'line',
  ink: 'ink', body: 'body', muted: 'muted', amber: 'amber', sky: 'sky', white: '#FFFFFF',
  track: 'track',
});

/** HAYDOVCHI dizayn tizimi. `brand` — to'ldirish (ustida oq yozuv), `brandInk` —
 *  fon ustidagi yozuv/ikonka (qorong'ida yorqinroq). `white` — rangli fon ustidagi oq. */
export const drv = live({
  dark: 'dark', darkSoft: 'darkSoft', brand: 'brand', brandPress: 'brandPress', brandInk: 'brandInk',
  accent: 'accent', accentSoft: 'accentSoft', accentInk: 'accentInk',
  ink: 'dink', ink2: 'ink2', ink3: 'ink3', line: 'dline', lineStrong: 'dlineStrong', bg: 'dbg', surface: 'surface',
  pressed: 'pressed', track: 'track', graySoft: 'graySoft',
  warn: 'warn', warnSoft: 'warnSoft', warnInk: 'warnInk', warnLine: 'warnLine',
  danger: 'danger', dangerSoft: 'dangerSoft', dangerInk: 'dangerInk', dangerLine: 'dangerLine',
  info: 'info', infoSoft: 'infoSoft', infoInk: 'infoInk', infoLine: 'infoLine',
  white: '#FFFFFF',
});

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
const toVars = (p: Palette) =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [`--c-${k}`, rgb(v)])) as Record<`--${string}`, string>;

/** Tailwind klasslari o'qiydigan CSS o'zgaruvchilar. */
export const THEME_VARS: Record<Scheme, Record<`--${string}`, string>> = {
  light: toVars(palette.light),
  dark: toVars(palette.dark),
};

/** Karta/panel soyasi (maketdagi --shadow-sm / --shadow). */
export const drvShadow = {
  sm: {
    shadowColor: '#06291E',
    shadowOpacity: 0.07,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  md: {
    shadowColor: '#06291E',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
} as const;

// Fallback map center (Yoshlik MFY, Sherobod) used ONLY when the backend has no
// polygon centroid for the selected mahalla. NOT baked into any logic — the app
// always prefers the mahalla's real center from the backend.
export const DEFAULT_CENTER = {
  latitude: 37.6747652,
  longitude: 67.0059649,
} as const;
