/** 9 ta milliy raqamni "90 123 45 67" ko'rinishiga keltiradi (kiritish paytida). */
export function formatUzPhone(digits: string): string {
  const d = digits.slice(0, 9);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)];
  return parts.filter(Boolean).join(' ');
}

/** Kiritilgan matndan faqat milliy 9 raqamni oladi ("+998" yopishtirilsa ham). */
export function phoneDigits(value: string): string {
  let d = value.replace(/\D/g, '');
  if ((d.length > 9 || value.trim().startsWith('+')) && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
}

/** "+998901234567" → "+998 90 123 45 67" (ko'rsatish uchun). */
export function prettyUzPhone(canonical: string | null | undefined): string | null {
  if (!canonical) return null;
  const d = phoneDigits(canonical);
  return d.length === 9 ? `+998 ${formatUzPhone(d)}` : canonical;
}
