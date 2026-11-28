import { api } from '@/lib/api';
import type { LatLng, LngLat, ServiceStreet } from '@/api/mapping';
import type { WorkSessionSummary } from '@/api/session';

// ── Types (backend @toza/mapping driver moduli bilan sinxron) ────────────────

export type WeekDay = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type ReportCategory =
  | 'road_blocked'
  | 'bin_broken'
  | 'vehicle_issue'
  | 'access_denied'
  | 'other';

export interface DriverVehicle {
  plate: string;
  turi: string | null;
  /** Mashina nomi ("ISUZU NQR 71 PL") va hajmi — balans ro'yxatidan; eski
   *  backend yoki saqlangan nusxada bo'lmasligi mumkin. */
  model?: string | null;
  volumeM3?: number | null;
  haydovchi: string | null;
  tuman: string | null;
  holat: string;
}

export interface ShiftStop {
  mahallaServiceId: string;
  mahallaId: string | null;
  mahallaName: string;
  tuman: string | null;
  kind: string;
  done: boolean;
  /** Mahallaning tasdiqlangan xizmat ko'chalari soni (session-contract; eski
   *  backend'da bo'lmasligi mumkin). */
  streetCount?: number;
  /** Shu ko'chalarning umumiy uzunligi, km. */
  streetKm?: number;
  /** Mahalla markazi (poligon centroid). */
  center?: { lat: number; lng: number } | null;
}

export interface ShiftToday {
  plate: string;
  date: string;
  weekDay: WeekDay;
  isServiceDay: boolean;
  vehicle: {
    turi: string | null;
    haydovchi: string | null;
    tuman: string | null;
    holat: string;
  } | null;
  total: number;
  done: number;
  remaining: number;
  stops: ShiftStop[];
  /** Shu mashinaning ochiq ish sessiyasi (bo'lsa). */
  activeSession?: WorkSessionSummary | null;
}

export interface ScheduleStop {
  mahallaServiceId: string;
  mahallaId: string | null;
  mahallaName: string;
  tuman: string | null;
  serviceDays: WeekDay[];
  timesPerWeek: number | null;
  kind: string;
  lat: number | null;
  lng: number | null;
}

export interface WeekStop {
  mahallaServiceId: string;
  mahallaId: string | null;
  mahallaName: string;
  tuman: string | null;
  lat: number | null;
  lng: number | null;
}

export interface WeekEntry {
  day: WeekDay;
  count: number;
  stops: WeekStop[];
}

export interface DriverSchedule {
  plate: string;
  matched: boolean;
  totalStops: number;
  stops: ScheduleStop[];
  week: WeekEntry[];
}

export interface DriverReport {
  id: string;
  vehiclePlate: string;
  category: ReportCategory;
  note: string | null;
  mahallaName: string | null;
  tuman: string | null;
  status: 'open' | 'seen' | 'resolved';
  createdAt: string;
  /** Dispetcher bilan yozishma (eski backendda bo'lmasligi mumkin). */
  messageCount?: number;
  /** Dispetcherning haydovchi hali ochmagan xabarlari. */
  unreadCount?: number;
  lastMessageAt?: string | null;
}

/** Muammo xabari ostidagi chat xabari. */
export interface ReportMessage {
  id: number;
  reportId: string;
  author: 'driver' | 'dispatcher';
  authorName: string | null;
  body: string;
  createdAt: string;
}

export interface ReportChat {
  reportId: string;
  status: DriverReport['status'];
  messages: ReportMessage[];
  /** Haydovchi o'qigan oxirgi xabar id'si. */
  readId: number;
  /** Dispetcher o'qigan oxirgi xabar id'si ("o'qildi" belgisi). */
  peerReadId: number;
}

/** Chat matni chegarasi (backend bilan bir xil). */
export const REPORT_MESSAGE_MAX = 1000;

export interface ServiceCompletion {
  id: string;
  vehiclePlate: string;
  mahallaServiceId: string | null;
  mahallaId: string | null;
  mahallaName: string | null;
  day: string;
  createdAt: string;
}

export interface VehiclePosition {
  plate: string;
  lat: number;
  lng: number;
  holat: string;
  tuman: string | null;
}

export interface MahallaMap {
  mahalla: {
    id: string;
    nomi: string;
    tuman: string | null;
    center: LatLng | null;
    boundary: LngLat[][];
  };
  streets: ServiceStreet[];
  vehicle: VehiclePosition | null;
}

// ── Query keys ───────────────────────────────────────────────────────────────

export const driverKeys = {
  me: ['driver', 'me'] as const,
  vehicles: (q?: string) => ['driver', 'vehicles', q ?? ''] as const,
  shift: (plate: string, date?: string) =>
    ['driver', 'shift', plate, date ?? 'today'] as const,
  schedule: (plate: string) => ['driver', 'schedule', plate] as const,
  reports: (plate: string) => ['driver', 'reports', plate] as const,
  reportChat: (id: string) => ['driver', 'report-chat', id] as const,
  mahallaMap: (id: string, plate?: string) =>
    ['driver', 'mahalla-map', id, plate ?? ''] as const,
};

// ── API calls ────────────────────────────────────────────────────────────────

/** Haydovchi doirasi: `locked` = akkaunt bitta mashinaga cheklangan (admin
 *  biriktirgan). `vehicle` null + locked = hali mashina biriktirilmagan. */
export interface DriverMe {
  locked: boolean;
  vehicle: DriverVehicle | null;
  /** Haydovchi profili (users.full_name/phone). Eski backend'da bo'lmasligi mumkin. */
  driver?: { fullName: string | null; phone: string | null } | null;
}

export async function fetchDriverMe(): Promise<DriverMe> {
  const res = await api.get('/driver/me');
  return res.data as DriverMe;
}

export async function fetchVehicles(q?: string): Promise<DriverVehicle[]> {
  const res = await api.get('/driver/vehicles', { params: { q } });
  return res.data as DriverVehicle[];
}

export async function fetchShiftToday(
  plate: string,
  date?: string,
): Promise<ShiftToday> {
  const res = await api.get('/driver/shift/today', { params: { plate, date } });
  return res.data as ShiftToday;
}

export async function fetchSchedule(plate: string): Promise<DriverSchedule> {
  const res = await api.get('/driver/schedule', { params: { plate } });
  return res.data as DriverSchedule;
}

export async function fetchReports(plate: string): Promise<DriverReport[]> {
  const res = await api.get('/driver/reports', { params: { plate } });
  return res.data as DriverReport[];
}

export async function fetchReportChat(reportId: string, after?: number): Promise<ReportChat> {
  const res = await api.get(`/driver/reports/${encodeURIComponent(reportId)}/messages`, {
    params: after ? { after } : undefined,
  });
  return res.data as ReportChat;
}

export async function sendReportMessage(
  reportId: string,
  body: string,
  clientRequestId: string,
): Promise<ReportMessage> {
  const res = await api.post(`/driver/reports/${encodeURIComponent(reportId)}/messages`, { body, clientRequestId });
  return res.data as ReportMessage;
}

export async function markReportRead(reportId: string, upTo: number): Promise<{ readId: number }> {
  const res = await api.post(`/driver/reports/${encodeURIComponent(reportId)}/read`, { upTo });
  return res.data as { readId: number };
}

export interface ReportInput {
  clientRequestId?: string;
  plate: string;
  category: ReportCategory;
  note?: string;
  mahallaServiceId?: string;
  mahallaId?: string;
  mahallaName?: string;
  tuman?: string;
  lat?: number;
  lng?: number;
}

export async function createReport(input: ReportInput, token?: string): Promise<DriverReport> {
  const res = await api.post('/driver/reports', input, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data as DriverReport;
}

export async function fetchMahallaMap(
  mahallaId: string,
  plate?: string,
): Promise<MahallaMap> {
  const res = await api.get(`/driver/mahalla/${encodeURIComponent(mahallaId)}`, { params: { plate } });
  return res.data as MahallaMap;
}

export interface CompletionInput {
  plate: string;
  mahallaServiceId?: string;
  mahallaId?: string;
  mahallaName?: string;
  tuman?: string;
  date?: string;
  lat?: number;
  lng?: number;
}

export async function markCompletion(input: CompletionInput, token?: string): Promise<ServiceCompletion> {
  const res = await api.post('/driver/completions', input, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data as ServiceCompletion;
}

/** Bajarildi belgisini bekor qilish. */
export async function undoCompletion(input: CompletionInput, token?: string): Promise<{ removed: number }> {
  const res = await api.post('/driver/completions/undo', input, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  return res.data as { removed: number };
}
