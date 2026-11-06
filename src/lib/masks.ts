// Kiritish maskalari: `9` — raqam, `A` — lotin harfi. Mos kelmagan belgi
// tashlanadi, shablon to'lgach qolgan belgilar yozilmaydi.

/** Rus klaviaturasidagi lotinga o'xshash harflar (А → A). */
const CYRILLIC: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X',
};

function clean(value: string): string {
  return value
    .toUpperCase()
    .replace(/[АВЕКМНОРСТХ]/g, (c) => CYRILLIC[c])
    .replace(/[^0-9A-Z]/g, '');
}

function fit(chars: string, pattern: string): string {
  let out = '';
  for (const ch of chars) {
    if (out.length === pattern.length) break;
    if ((pattern[out.length] === '9' ? /\d/ : /[A-Z]/).test(ch)) out += ch;
  }
  return out;
}

function group(chars: string, sizes: number[]): string {
  const parts: string[] = [];
  let at = 0;
  for (const size of sizes) {
    parts.push(chars.slice(at, at + size));
    at += size;
  }
  return parts.filter(Boolean).join(' ');
}

const compact = (value: string) => value.replace(/\s/g, '');

/** Davlat raqami: 3-belgi raqam bo'lsa "75 269 LAA", harf bo'lsa "75 L 269 AA". */
export function maskPlate(value: string): string {
  const chars = clean(value);
  const third = chars.replace(/^\D*\d\D*\d/, '')[0];
  return third && /[A-Z]/.test(third)
    ? group(fit(chars, '99A999AA'), [2, 1, 3, 2])
    : group(fit(chars, '99999AAA'), [2, 3, 3]);
}

export function isPlateComplete(masked: string): boolean {
  return compact(masked).length === 8;
}

/** Tex passport: "AAF 1234567" — 3 harf, 7 raqam. */
export function maskTechPassport(value: string): string {
  return group(fit(clean(value), 'AAA9999999'), [3, 7]);
}

export function isTechPassportComplete(masked: string): boolean {
  return compact(masked).length === 10;
}
