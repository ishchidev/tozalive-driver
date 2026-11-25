import type { GpsPointPayload, LatLng } from '@/api/mapping';

// GPS safety thresholds. Phase 1: simple, conservative filters — NO map-matching
// yet, but the raw stream is always preserved (every accepted fix is queued).
export const MAX_ACCURACY_M = 35; // fixes worse than this are dropped
export const WEAK_ACCURACY_M = 20; // shown as "weak GPS" in the UI
export const MIN_MOVE_M = 2.5; // below this (when slow) = stationary jitter → skip
export const JITTER_SPEED_MS = 1.2; // treat as stationary below ~4.3 km/h
/** Ikki fix orasidagi tezlik bundan katta bo'lsa (~144 km/h) — sakrash (ekran
 *  qulfidan keyingi eski/noto'g'ri fix), ko'chaga chiziq sifatida yozilmaydi. */
export const MAX_JUMP_SPEED_MS = 40;

/** Chizuvchiga ko'rsatiladigan signal holati (raqam emas, so'z uchun).
 *  `bad` aynan nuqtalar tashlab yuborilayotgan paytga to'g'ri keladi. */
export type SignalState = 'search' | 'good' | 'weak' | 'bad';
export function signalState(accuracy: number | null): SignalState {
  if (accuracy == null) return 'search';
  if (accuracy > MAX_ACCURACY_M) return 'bad';
  return accuracy > WEAK_ACCURACY_M ? 'weak' : 'good';
}

const R = 6371000; // Earth radius (m)

/** Haversine distance in meters between two coordinates. */
export function haversine(a: LatLng, b: LatLng): number {
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isValidCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    // Reject the classic (0,0) null-island fix.
    !(Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
  );
}

export interface RawFix {
  lat: number;
  lng: number;
  accuracy?: number | null;
  speed?: number | null;
  heading?: number | null;
  timestamp: number;
}

export type FilterResult =
  | { accept: true; movedMeters: number }
  | { accept: false; reason: 'invalid' | 'poor-accuracy' | 'jitter' | 'duplicate' | 'jump' };

/**
 * Decide whether to accept a raw fix given the last accepted point.
 * Pure — the caller applies the side effects (append, distance, queue).
 */
export function evaluateFix(fix: RawFix, last: LatLng | null, lastTimestamp?: number): FilterResult {
  if (!isValidCoord(fix.lat, fix.lng)) return { accept: false, reason: 'invalid' };
  if (typeof fix.accuracy === 'number' && fix.accuracy > MAX_ACCURACY_M) {
    return { accept: false, reason: 'poor-accuracy' };
  }
  if (!last) return { accept: true, movedMeters: 0 };

  const moved = haversine(last, { latitude: fix.lat, longitude: fix.lng });
  if (moved < 0.5) return { accept: false, reason: 'duplicate' };
  if (lastTimestamp != null) {
    const dt = (fix.timestamp - lastTimestamp) / 1000;
    if (dt > 0 && moved / dt > MAX_JUMP_SPEED_MS) return { accept: false, reason: 'jump' };
  }

  const slow = typeof fix.speed === 'number' ? fix.speed < JITTER_SPEED_MS : true;
  if (slow && moved < MIN_MOVE_M) return { accept: false, reason: 'jitter' };

  return { accept: true, movedMeters: moved };
}

export function toPayload(fix: RawFix, seq: number): GpsPointPayload {
  return {
    seq,
    lat: fix.lat,
    lng: fix.lng,
    accuracy: typeof fix.accuracy === 'number' ? fix.accuracy : undefined,
    speed: typeof fix.speed === 'number' ? fix.speed : undefined,
    heading: typeof fix.heading === 'number' ? fix.heading : undefined,
    recordedAt: new Date(fix.timestamp).toISOString(),
  };
}
