// O'zbek lotin → kirill (landing/src/lib/translit.ts bilan bir qoida).
// Kirill tili uchun alohida lug'at YO'Q: uz.ts matnlari shu yerda o'giriladi,
// shuning uchun yangi matn qo'shilsa kirillda ham o'zi chiqadi.
// Saqlanadi (o'girilmaydi): {x} o'rinlari, havolalar, katta harfli qisqartma va
// raqamlar (GPS, 75/786 LAA), ilova nomi.

/** Lotinda qoladigan xalqaro qisqartmalar. */
const LATIN_ACRONYMS = new Set(['GPS', 'SMS', 'PDF', 'ID', 'OK', 'QR', 'USB', 'JPG', 'PNG', 'GB', 'MB', 'KB', 'CNG', 'LPG', 'IT']);

const BRAND = new Set(['tozalive', 'tozalive-driver', 'driver', 'google', 'play', 'app', 'store', 'ios', 'android', 'wi-fi', 'wifi', 'excel', 'telegram']);

/** Kirillda o'z yozuvi bor qisqartmalar. */
const ACRONYMS: Record<string, string> = { MFY: 'МФЙ', MCHJ: 'МЧЖ', AJ: 'АЖ', XK: 'ХК', YaTT: 'ЯТТ', YATT: 'ЯТТ' };

function opaque(token: string): boolean {
  if (!token) return false;
  if (token.includes('://') || token.includes('@') || token.startsWith('/')) return true;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(token)) return true;
  // 75/786, 01A — raqamli kodlar va xalqaro qisqartmalar (GPS) lotinda qoladi.
  // Boshqa KATTA so'z ("KUN YAKUNI") — oddiy so'z, o'giriladi.
  const core = token.replace(/^[("«“]+|[)"»”.,;:!?]+$/g, '');
  if (core && /^[A-Z0-9/.-]+$/.test(core) && /[A-Z]/.test(core) && (/\d/.test(core) || LATIN_ACRONYMS.has(core))) return true;
  return BRAND.has(core.toLowerCase());
}

const DIGRAPHS: [string, string][] = [
  // "yo‘l" → "йўл" (yo + ‘ emas, y + o‘).
  ["yo'", 'йў'], ['yoʻ', 'йў'], ['yoʼ', 'йў'], ['yo’', 'йў'], ['yo‘', 'йў'], ['yo`', 'йў'],
  ["o'", 'ў'], ['oʻ', 'ў'], ['oʼ', 'ў'], ['o’', 'ў'], ['o‘', 'ў'], ['o`', 'ў'],
  ["g'", 'ғ'], ['gʻ', 'ғ'], ['gʼ', 'ғ'], ['g’', 'ғ'], ['g‘', 'ғ'], ['g`', 'ғ'],
  ['sh', 'ш'], ['ch', 'ч'], ['ng', 'нг'], ['ts', 'ц'],
  ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['ye', 'е'],
];

const SINGLES: Record<string, string> = {
  a: 'а', b: 'б', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'ҳ', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м',
  n: 'н', o: 'о', p: 'п', q: 'қ', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', x: 'х', y: 'й', z: 'з',
};

const APOS = new Set(["'", '’', '‘', '`', 'ʼ', 'ʻ']);
const isLetter = (c: string | undefined) => !!c && /\p{L}/u.test(c);
const upperFirst = (s: string, upper: boolean) => (upper ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function token(word: string): string {
  const lower = word.toLowerCase();
  let out = '';
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    // Tutuq belgisi: so'z ichida → ъ ("ma'lumot" → "маълумот"); chetida — tirnoq.
    if (APOS.has(ch)) {
      out += isLetter(word[i - 1]) && isLetter(word[i + 1]) ? 'ъ' : ch;
      i += 1;
      continue;
    }
    const pair = DIGRAPHS.find(([seq]) => lower.startsWith(seq, i));
    if (pair) {
      out += upperFirst(pair[1], /\p{Lu}/u.test(ch));
      i += pair[0].length;
      continue;
    }
    const lc = ch.toLowerCase();
    if (lc in SINGLES) {
      const cyr = lc === 'e' && !isLetter(word[i - 1]) ? 'э' : SINGLES[lc];
      out += upperFirst(cyr, ch !== lc);
      i += 1;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/** Lotin o'zbekcha matnni kirillga o'giradi; {x} o'rinlari o'zgarmaydi. */
export function toCyrillicUz(input: string): string {
  if (!input) return input;
  const parts = input.split(/(\{\w+\}|\s+)/);
  return parts
    .map((part, i) => {
      // Davlat raqami seriyasi: "75/786 LAA" — raqamdan keyingi 2–3 katta harf.
      if (/^[A-Z]{2,3}[.,;:]?$/.test(part) && /\d$/.test(parts[i - 2] ?? '')) return part;
      const acr = part.match(/^([("«“]*)([A-Za-z]+)([)"»”.,;:!?]*)$/);
      if (acr && ACRONYMS[acr[2]]) return acr[1] + ACRONYMS[acr[2]] + acr[3];
      // "GPS’i", "SMS'lar": qisqartma lotinda qoladi, qo'shimchasi o'giriladi.
      const suf = part.match(/^([("«“]*)([A-Z]{2,})(['’‘ʼʻ`])(\p{L}+)(.*)$/u);
      if (suf && LATIN_ACRONYMS.has(suf[2])) return suf[1] + suf[2] + suf[3] + token(suf[4]) + suf[5];
      // Butunlay katta harfli so'z kirillda ham katta harf bo'lib qoladi.
      if (/^[^a-z]*[A-Z]{2}[^a-z]*$/.test(part) && !opaque(part)) return token(part.toLowerCase()).toUpperCase();
      return !part || /^\s+$/.test(part) || /^\{\w+\}$/.test(part) || opaque(part) ? part : token(part);
    })
    .join('');
}
