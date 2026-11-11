import type { WorkSession } from '../api/session';

/** Oldingi javobda shu sessiya ko'chalarining chiziqlari bormi — bo'lsa
 *  keyingi so'rov geometriyasiz (`geometry=0`) yuboriladi. */
export function canSkipGeometry(prev: WorkSession | null | undefined): prev is WorkSession {
  return !!prev && prev.status === 'active' && prev.streets.length > 0 &&
    prev.streets.every((s) => s.coordinates.length > 0);
}

/**
 * Geometriyasiz javobga oldingi javobdagi ko'cha chiziqlarini qo'yadi.
 * - Server geometriyani yuborgan bo'lsa (eski backend parametrni e'tiborsiz
 *   qoldiradi) — o'zgarishsiz qaytadi.
 * - Boshqa sessiya yoki keshda yo'q yangi ko'cha (sessiya davomida tasdiqlangan)
 *   bo'lsa — null: chaqiruvchi to'liq javobni qayta so'raydi.
 */
export function mergeGeometry(next: WorkSession, prev: WorkSession | null | undefined): WorkSession | null {
  if (next.geometry !== false) return next;
  if (!prev || prev.id !== next.id) return null;
  const known = new Map(prev.streets.map((s) => [s.id, s.coordinates]));
  const streets = [];
  for (const s of next.streets) {
    const coords = s.coordinates.length > 0 ? s.coordinates : known.get(s.id);
    if (!coords || coords.length === 0) return null;
    streets.push(coords === s.coordinates ? s : { ...s, coordinates: coords });
  }
  return { ...next, geometry: true, streets };
}
