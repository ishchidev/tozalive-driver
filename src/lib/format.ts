import { t, type StringKey } from '@/lib/i18n';

export function fmtDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

// ── Toshkent vaqti ───────────────────────────────────────────────────────────
// Telefon soat mintaqasi ko'pincha noto'g'ri (qayta o'rnatilgach Moskva yoki UTC):
// haydovchiga ko'rinadigan barcha vaqtlar Toshkent bo'yicha (UTC+5, yozgi vaqt yo'q).
const TASHKENT_MS = 5 * 60 * 60_000;
const pad2 = (n: number) => String(n).padStart(2, '0');

/** "14:05" — Toshkent vaqti. */
export function tashkentHM(ms: number): string {
  const d = new Date(ms + TASHKENT_MS);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** "11.11" — Toshkent sanasi (kun.oy). */
export function tashkentDM(ms: number): string {
  const d = new Date(ms + TASHKENT_MS);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}`;
}

/** Toshkent kuni ("2026-11-26") — "bugunmi" solishtirish uchun. */
export function tashkentDay(ms: number): string {
  return new Date(ms + TASHKENT_MS).toISOString().slice(0, 10);
}

export function fmtDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(rem)}`;
}


// ── HAYDOVCHI ish sessiyasi formatlari ───────────────────────────────────────

/** 0..1 → butun foiz (maketdagi Math.floor). */
export function pctOf(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(100, Math.floor(progress * 100)));
}

/** Foiz matni: ko'chasi xaritalanmagan mahallada (jami 0) "0%" emas, "—"
 *  — haydovchi ishni yomon qilgandek ko'rinmasin. */
export function pctText(progress: number, streetsTotal: number): string {
  return streetsTotal > 0 ? `${pctOf(progress)}%` : '—';
}

/** 20520 → "5 soat 42 daq" (long=true → "5 soat 42 daqiqa"). */
export function fmtWork(seconds: number, words: { h: string; m: string }): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h} ${words.h} ${String(m).padStart(2, '0')} ${words.m}`;
}

/** 31.84 → "31.8" (bitta kasr). */
export function fmtKm(km: number | null | undefined): string {
  if (km == null || !Number.isFinite(km)) return '—';
  return (Math.round(km * 10) / 10).toFixed(1);
}

/** "2026-09-17" → "17 Sentabr 2026" (oy nomlari tashqaridan). */
export function fmtDateLong(iso: string | null | undefined, months: string[]): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${months[m - 1] ?? ''} ${y}`;
}

/** Backend texnika turi (Wialon'dan ruscha, aralash yozilish) → ilova tilida.
 *  "мусоровоз 12м3" → "Chiqindi tashuvchi · 12 m³". Tanilmagan tur o'zgarishsiz. */
const VEHICLE_TYPES: [RegExp, StringKey | null, string?][] = [
  [/мусоровоз/i, 'vehGarbage'],
  [/ассенизатор/i, 'vehSewage'],
  [/мультилифт/i, 'vehMultilift'],
  [/муравей/i, 'vehMuravey'],
  [/^(damas|дамас)$/i, null, 'Damas'],
];

export function fmtVehicleType(turi: string | null | undefined): string {
  const raw = turi?.trim();
  if (!raw) return '';
  const hit = VEHICLE_TYPES.find(([re]) => re.test(raw));
  if (!hit) return raw;
  const vol = raw.match(/(\d+(?:[.,]\d+)?)\s*м3/i);
  const name = hit[1] ? t[hit[1]] : hit[2] ?? raw;
  return vol ? `${name} · ${vol[1]} m³` : name;
}

/** Mashina qatori: nomi va turi — "ISUZU NQR 71 PL" / "Chiqindi tashuvchi · 7 m³".
 *  Nomi noma'lum bo'lsa — turi, u ham bo'lmasa bo'sh. */
export function fmtVehicle(v: { turi: string | null; model?: string | null; volumeM3?: number | null }): string[] {
  const type = fmtVehicleType(v.turi);
  const full = type && v.volumeM3 && !type.includes('m³') ? `${type} · ${v.volumeM3} m³` : type;
  return [v.model?.trim() ?? '', full].filter(Boolean);
}

/** Davlat raqamini bir xil ko'rinishda chiqarish (backend kanonik "75083AAA"):
 *  "75083AAA" → "75 083 AAA", "01A123BC" → "01 A 123 BC". Tanilmagan format
 *  o'zgarishsiz (faqat bo'shliqlar normallashadi). */
export function fmtPlate(plate: string | null | undefined): string {
  if (!plate) return '';
  // Backend xom qiymatni ham qaytaradi ("75/786 LAA") — ajratgichlar olib tashlanadi.
  // Ba'zi raqamlar bazada kirillcha harf bilan ("75/447 КАА") — ko'rinishi bir xil.
  const raw = plate
    .replace(/[\s/.-]+/g, '')
    .toUpperCase()
    .replace(/[АВЕКМНОРСТХУ]/g, (c) => 'ABEKMHOPCTXY'['АВЕКМНОРСТХУ'.indexOf(c)]);
  let m = raw.match(/^(\d{2})(\d{3})([A-Z]{3})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]}`;
  m = raw.match(/^(\d{2})([A-Z])(\d{3})([A-Z]{2})$/);
  if (m) return `${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
  return plate.trim().replace(/\s+/g, ' ');
}
