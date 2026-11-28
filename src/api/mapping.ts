import { api } from '@/lib/api';

// [lng, lat] — GeoJSON order (matches the backend LineString storage).
export type LngLat = [number, number];

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface Mahalla {
  id: string;
  nomi: string;
  tuman: string | null;
  center: LatLng | null;
  streetCount: number;
}

export interface MahallaDetail extends Mahalla {
  streetCount: number;
  approvedStreetCount: number;
  /** Mahalla chegarasi (geozona) — bir yoki bir nechta tashqi halqa, [lng,lat]. */
  boundary: LngLat[][];
}

export interface ServiceStreet {
  id: string;
  mahallaId: string;
  name: string;
  coordinates: LngLat[];
  lengthMeters: number;
  status: string;
  createdBy: string;
  createdAt: string;
}

export interface MappingSession {
  id: string;
  mahallaId: string;
  mapperUserId: string;
  status: string;
  distanceMeters: number;
  durationSeconds: number;
  pointCount: number;
}

export interface GpsPointPayload {
  seq: number;
  lat: number;
  lng: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  recordedAt: string;
}

export const mappingKeys = {
  mahallas: (tuman?: string, q?: string) =>
    ['mapping', 'mahallas', tuman ?? '', q ?? ''] as const,
  mahalla: (id: string) => ['mapping', 'mahalla', id] as const,
  streets: (mahallaId: string) => ['mapping', 'streets', mahallaId] as const,
};

export async function fetchMahallas(tuman?: string, q?: string): Promise<Mahalla[]> {
  const res = await api.get('/mapping/mahallas', { params: { tuman, q } });
  return res.data as Mahalla[];
}

export async function createMahalla(input: {
  nomi: string;
  tuman?: string;
  lat?: number;
  lng?: number;
}): Promise<Mahalla> {
  const res = await api.post('/mapping/mahallas', input);
  return res.data as Mahalla;
}

export async function fetchMahalla(id: string): Promise<MahallaDetail> {
  const res = await api.get(`/mapping/mahallas/${encodeURIComponent(id)}`);
  return res.data as MahallaDetail;
}

export async function fetchStreets(mahallaId: string): Promise<ServiceStreet[]> {
  const res = await api.get(`/mapping/mahallas/${encodeURIComponent(mahallaId)}/streets`);
  return res.data as ServiceStreet[];
}

export async function startSession(mahallaId: string, token?: string): Promise<MappingSession> {
  const res = await api.post('/mapping/sessions', { mahallaId }, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data as MappingSession;
}

export async function pushPoints(
  sessionId: string,
  points: GpsPointPayload[],
  token?: string,
): Promise<{ sessionId: string; pointCount: number; accepted: number }> {
  const res = await api.post(`/mapping/sessions/${encodeURIComponent(sessionId)}/points`, { points }, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data;
}

export async function finishSession(
  sessionId: string,
  distanceMeters: number,
  durationSeconds: number,
  token?: string,
): Promise<MappingSession> {
  const res = await api.post(`/mapping/sessions/${encodeURIComponent(sessionId)}/finish`, {
    distanceMeters,
    durationSeconds,
  }, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data as MappingSession;
}

export async function deleteStreet(id: string): Promise<{ id: string; deleted: boolean }> {
  const res = await api.delete(`/mapping/streets/${encodeURIComponent(id)}`);
  return res.data as { id: string; deleted: boolean };
}

/** Ko'chani tahrirlash: nom, chiziq yoki holat (chizuvchi — faqat draft/submitted). */
export async function updateStreet(
  id: string,
  patch: { name?: string; coordinates?: LngLat[]; status?: 'draft' | 'submitted' },
): Promise<ServiceStreet> {
  const res = await api.patch(`/mapping/streets/${encodeURIComponent(id)}`, patch);
  return res.data as ServiceStreet;
}

export async function submitStreet(input: {
  mahallaId: string;
  sessionId?: string;
  name: string;
  coordinates: LngLat[];
  status?: 'draft' | 'submitted';
}): Promise<ServiceStreet> {
  const res = await api.post('/mapping/streets', input);
  return res.data as ServiceStreet;
}
