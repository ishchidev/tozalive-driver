import { useMemo } from 'react';
import type { LatLng, LngLat } from '@/api/mapping';

export interface Pt {
  lat: number;
  lng: number;
}

export const toPt = (p: LatLng): Pt => ({ lat: p.latitude, lng: p.longitude });
export const toLatLng = (p: Pt): LatLng => ({ latitude: p.lat, longitude: p.lng });

export function validPt(p: Pt | null | undefined): p is Pt {
  return (
    !!p &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180 &&
    !(Math.abs(p.lat) < 1e-7 && Math.abs(p.lng) < 1e-7)
  );
}

/** Ikki nuqta orasidagi to'g'ri chiziq masofasi, km (haversine). */
export function haversineKm(a: Pt, b: Pt): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Nuqta [lng,lat] halqalardan birining ichidami (ray casting). */
export function pointInRings(p: Pt, rings: LngLat[][]): boolean {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const hit = yi > p.lat !== yj > p.lat && p.lng < ((xj - xi) * (p.lat - yi)) / (yj - yi || 1e-12) + xi;
      if (hit) inside = !inside;
    }
    return inside;
  });
}

/** Nuqtadan chegaragacha eng qisqa masofa, metr; ichida bo'lsa 0, halqa
 *  bo'lmasa null. Mahalla o'lchamida tekis proyeksiya yetarli (xato < 1 m). */
export function metersToRings(p: Pt, rings: LngLat[][]): number | null {
  if (!rings.some((r) => r.length > 1)) return null;
  if (pointInRings(p, rings)) return 0;
  const mLat = 111_320;
  const mLng = mLat * Math.cos((p.lat * Math.PI) / 180);
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = (ring[j][0] - p.lng) * mLng;
      const ay = (ring[j][1] - p.lat) * mLat;
      const bx = (ring[i][0] - p.lng) * mLng;
      const by = (ring[i][1] - p.lat) * mLat;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const k = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      best = Math.min(best, Math.hypot(ax + k * dx, ay + k * dy));
    }
  }
  return best;
}

/** Halqalar markazi (oddiy o'rtacha) — mahalla markazi bo'lmasa zaxira. */
export function ringsCenter(rings: LngLat[][]): Pt | null {
  let n = 0;
  let lat = 0;
  let lng = 0;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      lat += y;
      lng += x;
      n++;
    }
  }
  return n ? { lat: lat / n, lng: lng / n } : null;
}

// ── Taxminiy yo'l hisobi ─────────────────────────────────────────────────────
// Haqiqiy marshrutlash (OSRM) yo'q — to'g'ri chiziq masofasi × yo'l koeffitsienti
// va shahar ichidagi o'rtacha tezlik. UI'da har doim "taxmin" deb belgilanadi.
const ROAD_FACTOR = 1.3;
const AVG_KMH = 30;
/** Xizmat paytidagi o'rtacha yurish tezligi (ko'cha bo'ylab, to'xtab-to'xtab). */
const SERVICE_KMH = 9;

export function roadKm(straightKm: number): number {
  return straightKm * ROAD_FACTOR;
}

export function etaMinutes(km: number): number {
  return Math.max(1, Math.round((km / AVG_KMH) * 60));
}

/** Mahalla ko'chalarini aylanib chiqish taxminiy vaqti, soat (0.5 ga yaxlitlangan). */
export function serviceHours(streetKm: number): number | null {
  if (!Number.isFinite(streetKm) || streetKm <= 0) return null;
  return Math.max(0.5, Math.round((streetKm / SERVICE_KMH) * 2) / 2);
}

/** "08:32" — hozirgi vaqtga daqiqa qo'shib (Toshkent vaqti, telefon mintaqasidan qat'i nazar). */
export function clockAfter(minutes: number, now = Date.now()): string {
  const d = new Date(now + minutes * 60000 + 5 * 60 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** lat/lng primitivlaridan barqaror (referens bo'yicha) nuqta — xarita
 *  holati har renderda qayta yuborilmasligi uchun. */
export function useStablePt(lat: number | null | undefined, lng: number | null | undefined): Pt | null {
  return useMemo(() => {
    if (lat == null || lng == null) return null;
    const p = { lat, lng };
    return validPt(p) ? p : null;
  }, [lat, lng]);
}
