import { api } from '@/lib/api';
import type { TrackAck, TrackPoint } from '@/lib/tracking/track-store';
import type { LocalShift } from '@/lib/tracking/shift-store';

/** Ish kuni (smena) — server ko'rinishi. */
export interface DriverShift {
  id: string;
  plate: string;
  status: 'active' | 'finished';
  startedAt: string;
  finishedAt: string | null;
  endReason: 'driver' | 'auto' | 'handover' | 'switched' | null;
}

export const shiftKeys = { active: (userId: string) => ['driver', 'workday', userId] as const };

export async function fetchActiveShift(): Promise<DriverShift | null> {
  const res = await api.get('/driver/shift/active');
  return (res.data || null) as DriverShift | null;
}

export async function startShift(s: LocalShift): Promise<void> {
  await api.post('/driver/shift/start', {
    id: s.id,
    plate: s.plate,
    startedAt: new Date(s.startedAt).toISOString(),
    // Server telefon soatidagi farqni shundan biladi.
    sentAt: new Date().toISOString(),
    ...(s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : {}),
  });
}

export async function finishShift(s: { id: string; finishedAt: number }): Promise<void> {
  await api.post(`/driver/shift/${encodeURIComponent(s.id)}/finish`, {
    finishedAt: new Date(s.finishedAt).toISOString(),
    sentAt: new Date().toISOString(),
  });
}

/** Telefon GPS nuqtalari; mahalla ichidagilarini server sessiyaga o'zi ajratadi. */
export async function sendShiftPoints(shiftId: string, points: TrackPoint[]): Promise<TrackAck> {
  const res = await api.post(`/driver/shift/${encodeURIComponent(shiftId)}/points`, {
    sentAt: new Date().toISOString(),
    points,
  });
  return {
    gpsSource: res.data?.gpsSource ?? null,
    phoneState: res.data?.phoneState ?? null,
    sessionId: res.data?.sessionId ?? null,
    shiftClosed: res.data?.shiftStatus === 'finished' ? (res.data?.shiftEndReason ?? 'auto') : null,
  };
}
