import { api } from '@/lib/api';
import { tashkentDay } from '@/lib/format';
import type { DriverInbox, DriverTask, InboxMessage, TaskKind } from '@/api/inbox';

// BOSHQARUV moduli (super admin, dispetcher, tuman xodimi) — admin panel bilan
// bir xil backend: /dispatch/*, /schedule/*. Tuman doirasini backend cheklaydi.

export interface DispatchSummary {
  date: string;
  plannedStops: number;
  doneStops: number;
  activeSessions: number;
  finishedSessions: number;
  atLandfill: number;
  landfillTrips: number;
  openReports: number;
  vehiclesNoSignal: number;
  phoneGps: number;
  openGaps: number;
}

export interface ManagedVehicle {
  plate: string;
  raqam: string;
  turi: string | null;
  haydovchi: string | null;
  tuman: string | null;
  unread: number;
  openTasks: number;
}

export interface VehicleInbox extends Omit<DriverInbox, 'tasks'> {
  vehicle: { plate: string; raqam: string; tuman: string | null };
  tasks: DriverTask[];
}

export interface VehicleScheduleStop {
  id: string;
  mahalla: string;
  tuman: string | null;
  serviceDays: string[];
  kind: string;
}

export interface VehicleSchedule {
  plate: string;
  tuman: string | null;
  found: boolean;
  stops: VehicleScheduleStop[];
}

export type DigestKind = 'vehicles_0900' | 'vehicles_1000' | 'grafik_1000' | 'quality_1400' | 'quality_1800' | 'open_issues';

export interface DigestReport {
  kind: DigestKind;
  date: string;
  at: string;
  title: string;
  kpis: { label: string; value: string | number }[];
  summary: string;
  sections: { tuman: string; text: string }[];
  tables: { title: string; columns: string[]; rows: (string | number | null)[][] }[];
}

export interface NewTask {
  kind: TaskKind;
  title: string;
  address?: string;
  note?: string;
  taskDate: string;
  /** Bir xil forma qayta yuborilganda bir xil qoladi (takroriy topshiriqqa qarshi). */
  clientRequestId?: string;
}

export const adminKeys = {
  summary: (date: string) => ['admin', 'summary', date] as const,
  vehicles: (q: string) => ['admin', 'vehicles', q] as const,
  inbox: (plate: string) => ['admin', 'inbox', plate] as const,
  schedule: (plate: string) => ['admin', 'schedule', plate] as const,
  digest: (kind: string, date: string, tuman: string) => ['admin', 'digest', kind, date, tuman] as const,
};

const enc = encodeURIComponent;

export async function fetchSummary(date?: string): Promise<DispatchSummary> {
  return (await api.get('/dispatch/summary', { params: date ? { date } : undefined })).data as DispatchSummary;
}

export async function fetchManagedVehicles(q: string): Promise<ManagedVehicle[]> {
  return (await api.get('/dispatch/vehicles', { params: q ? { q } : undefined })).data as ManagedVehicle[];
}

export async function fetchVehicleInbox(plate: string, after?: number): Promise<VehicleInbox> {
  return (await api.get(`/dispatch/vehicles/${enc(plate)}/inbox`, { params: after ? { after } : undefined })).data as VehicleInbox;
}

export async function sendVehicleText(plate: string, body: string, clientRequestId: string): Promise<InboxMessage> {
  return (await api.post(`/dispatch/vehicles/${enc(plate)}/messages`, { body, clientRequestId })).data as InboxMessage;
}

export async function markVehicleRead(plate: string, upTo: number): Promise<{ readId: number }> {
  return (await api.post(`/dispatch/vehicles/${enc(plate)}/read`, { upTo })).data as { readId: number };
}

export async function createVehicleTask(plate: string, task: NewTask): Promise<DriverTask> {
  return (await api.post(`/dispatch/vehicles/${enc(plate)}/tasks`, task)).data as DriverTask;
}

export async function cancelVehicleTask(id: string): Promise<DriverTask> {
  return (await api.post(`/dispatch/tasks/${enc(id)}/cancel`)).data as DriverTask;
}

export async function fetchVehicleSchedule(plate: string): Promise<VehicleSchedule> {
  return (await api.get('/schedule/vehicle', { params: { plate } })).data as VehicleSchedule;
}

export async function fetchDigest(kind: DigestKind, date: string, tuman?: string): Promise<DigestReport> {
  return (
    await api.get('/schedule/monitor/digest-report', {
      params: { kind, date, ...(tuman ? { tuman } : {}) },
      // Kun yakuni hisobotini hisoblash sekin bo'lishi mumkin.
      timeout: 60_000,
    })
  ).data as DigestReport;
}

/** Toshkent bo'yicha sana (YYYY-MM-DD), `shift` kun siljitish bilan. */
export function tashkentDate(shift = 0): string {
  return tashkentDay(Date.now() + shift * 86_400_000);
}

/** Viloyatdagi xizmat ko'rsatiladigan tumanlar (svod filtri). */
export const SERVICED_TUMANS = ['Boysun', 'Denov', "Jarqo'rg'on", 'Oltinsoy', "Qumqo'rg'on", 'Sherobod', "Sho'rchi"];
