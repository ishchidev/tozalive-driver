import { api } from '@/lib/api';
import { serverText } from '@/lib/i18n';
import type { LngLat } from '@/api/mapping';
import type { TrackAck, TrackPoint } from '@/lib/tracking/track-store';

// ── Ish sessiyasi + poligon (session-contract.md bilan AYNAN sinxron) ────────

export type SessionPhase = 'working' | 'to_landfill' | 'at_landfill' | 'returning';
export type SessionStatus = 'active' | 'finished';
export type LandfillAction = 'depart' | 'arrive' | 'dumped' | 'return' | 'resume';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface SessionStreet {
  id: string;
  name: string;
  lengthMeters: number;
  coordinates: LngLat[];
  done: boolean;
  doneAt: string | null;
  source: 'gps' | 'manual' | null;
  /** false — qo'lda belgilangan, mashina izi hali tasdiqlamagan (foizga kirmaydi).
   *  Eski backend'da yo'q (= tasdiqlangan). */
  verified?: boolean;
}

/** Mashina trekeri ↔ telefon GPS holati (server tahlili). */
export interface SessionGps {
  source: 'tracker' | 'phone' | 'none';
  phoneState: 'ok' | 'separated' | 'on_foot' | 'mock';
  trackerAt: string | null;
  phoneAt: string | null;
  phoneKm: number;
  /** Telefon bosgan, lekin hisoblanmagan yo'l. */
  discountedKm: number;
}

export interface SessionLandfill {
  id: string;
  name: string;
  center: GeoPoint;
  distanceKm: number | null;
  inside: boolean;
}

export interface WorkSession {
  id: string;
  plate: string;
  mahallaServiceId: string;
  mahallaId: string | null;
  mahallaName: string;
  tuman: string | null;
  serviceDate: string;
  status: SessionStatus;
  phase: SessionPhase;
  startedAt: string;
  finishedAt: string | null;
  workSeconds: number;
  distanceKm: number;
  landfillTrips: number;
  streets: SessionStreet[];
  streetsDone: number;
  streetsTotal: number;
  progress: number;
  vehicle: { lat: number; lng: number; holat: string; updatedAt: string | null } | null;
  insideMahalla: boolean | null;
  landfill: SessionLandfill | null;
  /** at_landfill bosqichida shu tashrifda "chiqindi tushirildi" qayd etilgan
   *  (boshqa bosqichlarda doim false). Eski backend'da bo'lmasligi mumkin. */
  dumpedThisVisit?: boolean;
  /** false — `streets[].coordinates` yuborilmagan (`geometry=0` so'rovi).
   *  Eski backend'da yo'q (= to'liq). */
  geometry?: boolean;
  /** Eski backend'da yo'q. */
  gps?: SessionGps;
}

export interface WorkSessionSummary {
  id: string;
  plate: string;
  mahallaName: string;
  tuman: string | null;
  serviceDate: string;
  status: SessionStatus;
  startedAt: string;
  finishedAt: string | null;
  workSeconds: number;
  distanceKm: number;
  landfillTrips: number;
  streetsDone: number;
  streetsTotal: number;
  progress: number;
}

export interface Landfill {
  id: string;
  name: string;
  center: GeoPoint;
  radiusM: number | null;
  boundary: LngLat[] | null;
  distanceKm: number | null;
}

// ── Query keys ───────────────────────────────────────────────────────────────

export const sessionKeys = {
  all: ['driver', 'session'] as const,
  active: (plate: string) => ['driver', 'session', 'active', plate] as const,
  list: (plate: string) => ['driver', 'session', 'list', plate] as const,
  detail: (id: string) => ['driver', 'session', 'detail', id] as const,
  landfills: (plate: string) => ['driver', 'session', 'landfills', plate] as const,
};

// ── API calls ────────────────────────────────────────────────────────────────

const auth = (token?: string) =>
  token ? { headers: { Authorization: `Bearer ${token}` } } : undefined;

export async function fetchActiveSession(
  plate: string,
  opts?: { geometry?: boolean },
): Promise<WorkSession | null> {
  const params = opts?.geometry === false ? { plate, geometry: '0' } : { plate };
  const res = await api.get('/driver/session/active', { params });
  // Bo'sh javob (204 / '' / null) = faol sessiya yo'q.
  return (res.data || null) as WorkSession | null;
}

export interface StartSessionInput {
  plate: string;
  mahallaServiceId: string;
  lat?: number;
  lng?: number;
}

export async function startSession(input: StartSessionInput): Promise<WorkSession> {
  const res = await api.post('/driver/session/start', input);
  return res.data as WorkSession;
}

export interface StreetMarkInput {
  plate: string;
  sessionId: string;
  streetId: string;
  done: boolean;
}

export async function markSessionStreet(input: StreetMarkInput, token?: string): Promise<WorkSession> {
  const res = await api.post(
    `/driver/session/${encodeURIComponent(input.sessionId)}/streets/${encodeURIComponent(input.streetId)}`,
    { done: input.done },
    auth(token),
  );
  return res.data as WorkSession;
}

export interface LandfillActionInput {
  plate: string;
  sessionId: string;
  action: LandfillAction;
  landfillId?: string;
  /** Bosilgan paytdagi telefon joylashuvi (`dumped` uchun). */
  lat?: number;
  lng?: number;
}

export async function sessionLandfillAction(input: LandfillActionInput, token?: string): Promise<WorkSession> {
  const body: { action: LandfillAction; landfillId?: string; lat?: number; lng?: number } = { action: input.action };
  if (input.landfillId) body.landfillId = input.landfillId;
  if (input.lat != null && input.lng != null) {
    body.lat = input.lat;
    body.lng = input.lng;
  }
  const res = await api.post(`/driver/session/${encodeURIComponent(input.sessionId)}/landfill`, body, auth(token));
  return res.data as WorkSession;
}

/** Telefon GPS nuqtalari (idempotent: sessiya + soniya). */
export async function sendTrackPoints(sessionId: string, points: TrackPoint[]): Promise<TrackAck> {
  const res = await api.post(`/driver/session/${encodeURIComponent(sessionId)}/points`, {
    // Server telefon soatidagi farqni shundan biladi.
    sentAt: new Date().toISOString(),
    points,
  });
  return { gpsSource: res.data?.gpsSource ?? null, phoneState: res.data?.phoneState ?? null };
}

/** Ko'chalar to'liq yurilmay yakunlash sababi (server bilan bir xil ro'yxat). */
export type FinishReason = 'road_closed' | 'no_access' | 'vehicle_broken' | 'other';

export async function finishSession(id: string, reason?: FinishReason): Promise<WorkSession> {
  const res = await api.post(`/driver/session/${encodeURIComponent(id)}/finish`, reason ? { reason } : {});
  return res.data as WorkSession;
}

export async function fetchSessions(plate: string, limit = 30): Promise<WorkSessionSummary[]> {
  const res = await api.get('/driver/sessions', { params: { plate, limit } });
  return (res.data ?? []) as WorkSessionSummary[];
}

export async function fetchSession(id: string): Promise<WorkSession> {
  const res = await api.get(`/driver/sessions/${encodeURIComponent(id)}`);
  return res.data as WorkSession;
}

export async function fetchLandfills(plate: string): Promise<Landfill[]> {
  const res = await api.get('/driver/landfills', { params: { plate } });
  return (res.data ?? []) as Landfill[];
}

/** Haydovchiga ko'rsatib bo'lmaydigan texnik matnlar (framework standart xabarlari,
 *  validatsiya: "lat must be a number"). Ular o'rniga ekran o'z oddiy matnini chiqaradi. */
const TECHNICAL = /^(internal server error|forbidden resource|unauthorized|bad request|not found|too many requests|throttlerexception|request failed|network error|timeout)|(must be|should not|must not|is not allowed|cannot (?:post|get|patch|delete))|exception|stack|sql|prisma/i;

/** Server xato matni (joriy tilda), bo'lmasa null. Texnik (inglizcha, framework)
 *  matnlar haydovchiga ko'rsatilmaydi — null qaytadi va ekran o'z matnini chiqaradi. */
export function serverMessage(err: unknown): string | null {
  const data = (err as { response?: { data?: { message?: unknown } } } | null)?.response?.data;
  const raw = data?.message;
  const msg = Array.isArray(raw) ? raw[0] : raw;
  if (typeof msg !== 'string' || !msg.trim()) return null;
  if (TECHNICAL.test(msg.trim())) return null;
  return serverText(msg);
}

export function httpStatus(err: unknown): number | undefined {
  return (err as { response?: { status?: number } } | null)?.response?.status;
}
