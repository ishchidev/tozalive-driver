// Ko'cha tahrirlash uchun sof yordamchilar (React/RN'siz — node testlarida
// to'g'ridan-to'g'ri tekshiriladi). Koordinatalar GeoJSON tartibida: [lng, lat].

export type LngLatPair = [number, number];

/** Backend MANAGER_ROLES bilan bir xil (mapping.service.ts). */
const MANAGER_ROLES = new Set(['super_admin', 'developer', 'admin']);

export type StreetStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface EditableStreet {
  createdBy: string;
  status: string;
}

export interface Editor {
  id: string;
  role?: string;
  canRecord: boolean;
}

export function isManager(role?: string): boolean {
  return !!role && MANAGER_ROLES.has(role);
}

/**
 * Bu foydalanuvchi ko'chani o'zgartira oladimi (nom / chiziq / holat / o'chirish).
 * Backend qoidasi bilan bir xil: administrator — har doim; chizuvchi — faqat
 * o'z ko'chasi va u hali tasdiqlanmagan bo'lsa.
 */
export function canEditStreet(user: Editor | null | undefined, street: EditableStreet): boolean {
  if (!user || !user.canRecord) return false;
  if (isManager(user.role)) return true;
  return street.createdBy === user.id && street.status !== 'approved';
}

/** Chiziq uzunligi, metr (haversine yig'indisi). */
export function lineLengthMeters(path: LngLatPair[]): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) {
    const [lng1, lat1] = path[i - 1];
    const [lng2, lat2] = path[i];
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    sum += 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  return sum;
}

export function samePath(a: LngLatPair[], b: LngLatPair[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
  }
  return true;
}

/** Saqlashga yaroqli chiziq: kamida 2 nuqta va ~1 m dan uzun. */
export function isSavablePath(path: LngLatPair[]): boolean {
  return path.length >= 2 && lineLengthMeters(path) >= 1;
}

/** Undo tarixi (o'zgarmas): har o'zgarishda oldingi chiziq stekka qo'yiladi. */
export interface EditHistory {
  path: LngLatPair[];
  past: LngLatPair[][];
}

/** Tarix chegarasi — xotira cheksiz o'smasin. */
export const HISTORY_LIMIT = 100;

export function historyStart(path: LngLatPair[]): EditHistory {
  return { path, past: [] };
}

export function historyPush(h: EditHistory, next: LngLatPair[]): EditHistory {
  if (samePath(h.path, next)) return h;
  const past = [...h.past, h.path];
  return { path: next, past: past.length > HISTORY_LIMIT ? past.slice(past.length - HISTORY_LIMIT) : past };
}

export function historyUndo(h: EditHistory): EditHistory {
  if (h.past.length === 0) return h;
  return { path: h.past[h.past.length - 1], past: h.past.slice(0, -1) };
}

/** Chiziq yo'nalishini teskari qilish (boshi ↔ oxiri). */
export function reversePath(path: LngLatPair[]): LngLatPair[] {
  return [...path].reverse();
}
