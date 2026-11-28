// Haqiqiy yo'l (Google marshruti) hisobi: tarmoqsiz, React'siz — testda tekshiriladi.
// Marshrutni xarita sahifasi oladi (MapCanvas), bu yerda faqat tekshirish va
// "qancha qoldi / keyingi burilish" hisoblanadi — har GPS nuqtasida so'rov yuborilmaydi.
import type { Pt } from '@/lib/geo';

export interface RoadStep {
  /** Google manevr kodi, masalan "turn-left". */
  maneuver: string;
  meters: number;
  seconds: number;
}
export interface RoadRoute {
  path: Pt[];
  meters: number;
  /** Tirbandlik bilan (bo'lsa). */
  seconds: number;
  steps: RoadStep[];
}

const num = (v: unknown, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null;

/** Sahifadan kelgan marshrutlar — ishonchsiz manba, har maydon tekshiriladi. */
export function parseRoutes(data: unknown): RoadRoute[] {
  if (!Array.isArray(data)) return [];
  const out: RoadRoute[] = [];
  for (const r of data.slice(0, 3) as (Record<string, unknown> | null)[]) {
    const meters = num(r?.meters, 5e6);
    const seconds = num(r?.seconds, 1e6);
    if (!r || !meters || !seconds || !Array.isArray(r.path) || r.path.length > 20000) continue;
    const path: Pt[] = [];
    for (const p of r.path as unknown[]) {
      if (!Array.isArray(p)) continue;
      const [lat, lng] = p as unknown[];
      if (typeof lat !== 'number' || typeof lng !== 'number' || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) continue;
      path.push({ lat, lng });
    }
    if (path.length < 2) continue;
    const steps: RoadStep[] = [];
    for (const s of (Array.isArray(r.steps) ? r.steps.slice(0, 2000) : []) as (Record<string, unknown> | null)[]) {
      const m = num(s?.meters, 5e6);
      const sec = num(s?.seconds, 1e6);
      if (m == null || sec == null) continue;
      steps.push({ maneuver: typeof s?.maneuver === 'string' ? s.maneuver.slice(0, 40) : '', meters: m, seconds: sec });
    }
    out.push({ path, meters, seconds, steps });
  }
  return out;
}

const M_LAT = 111_320;

function segLen(a: Pt, b: Pt): number {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((b.lat - a.lat) * M_LAT, (b.lng - a.lng) * M_LAT * k);
}

export interface RoadProgress {
  leftM: number;
  leftS: number;
  /** Yo'ldan chetga chiqish, metr. */
  offM: number;
  /** Yo'ldagi eng yaqin nuqta: path[index] va path[index+1] orasida. */
  index: number;
  at: Pt;
  /** Yo'l yo'nalishi shu joyda, gradus (shimoldan soat strelkasi bo'yicha). */
  bearing: number;
  next: { maneuver: string; meters: number };
}

/** Turgan joydan qolgan yo'l, vaqt va keyingi burilish. */
export function roadProgress(route: RoadRoute, p: Pt): RoadProgress {
  const { path } = route;
  const k = Math.cos((p.lat * Math.PI) / 180);
  let best = { off: Infinity, index: 0, f: 0 };
  let total = 0;
  const cum: number[] = [0];
  for (let i = 0; i + 1 < path.length; i++) {
    const ax = (path[i].lng - p.lng) * M_LAT * k;
    const ay = (path[i].lat - p.lat) * M_LAT;
    const dx = (path[i + 1].lng - path[i].lng) * M_LAT * k;
    const dy = (path[i + 1].lat - path[i].lat) * M_LAT;
    const len2 = dx * dx + dy * dy;
    const f = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
    const off = Math.hypot(ax + f * dx, ay + f * dy);
    if (off < best.off) best = { off, index: i, f };
    total += segLen(path[i], path[i + 1]);
    cum.push(total);
  }
  const a = path[best.index];
  const b = path[best.index + 1];
  const done = total ? (cum[best.index] + best.f * (cum[best.index + 1] - cum[best.index])) / total : 0;

  // Vaqt qadamlar bo'yicha (shahar ichi sekin, trassa tez), jami Google vaqtiga tenglanadi.
  const stepM = route.steps.reduce((s, x) => s + x.meters, 0);
  const stepS = route.steps.reduce((s, x) => s + x.seconds, 0);
  let leftS = route.seconds * (1 - done);
  let next = { maneuver: 'arrive', meters: route.meters * (1 - done) };
  if (stepM > 0 && stepS > 0) {
    const doneM = done * stepM;
    let start = 0;
    let left = 0;
    let found = false;
    for (const s of route.steps) {
      const end = start + s.meters;
      if (end > doneM) left += s.meters ? s.seconds * ((end - Math.max(start, doneM)) / s.meters) : s.seconds;
      // Manevr qadam BOSHIDA bajariladi; to'g'ri yurish — ko'rsatma emas.
      if (!found && start > doneM && s.maneuver && turnKind(s.maneuver) !== 'straight') {
        next = { maneuver: s.maneuver, meters: ((start - doneM) / stepM) * route.meters };
        found = true;
      }
      start = end;
    }
    leftS = (left / stepS) * route.seconds;
  }
  return {
    leftM: route.meters * (1 - done),
    leftS,
    offM: best.off,
    index: best.index,
    at: { lat: a.lat + best.f * (b.lat - a.lat), lng: a.lng + best.f * (b.lng - a.lng) },
    bearing: ((Math.atan2((b.lng - a.lng) * k, b.lat - a.lat) * 180) / Math.PI + 360) % 360,
    next,
  };
}

/** Yo'ldan chiqdi: shuncha metr (GPS aniqligi yomon bo'lsa — ko'proq)… */
export const OFF_ROUTE_MIN_M = 50;
/** …va shuncha vaqt davomida (bitta sakragan GPS nuqtasi hisob emas). */
export const OFF_ROUTE_CONFIRM_MS = 5_000;
/** Shu masofadan uzoq bo'lsa — yo'ldan chiqqan. */
export function offRouteLimit(accuracy: number | null): number {
  return Math.max(OFF_ROUTE_MIN_M, (accuracy ?? 0) * 1.5);
}

/** Google Maps'dagidek: 100 km dan katta — butun, kichigi — bitta kasr. */
export function fmtRoadKm(meters: number): string {
  const km = meters / 1000;
  return km >= 100 ? String(Math.round(km)) : (Math.round(km * 10) / 10).toFixed(1);
}

export type TurnKind = 'left' | 'right' | 'uturn' | 'roundabout' | 'straight' | 'arrive';

/** Google'ning ko'p xil kodi → haydovchiga tushunarli olti xil ko'rsatma. */
export function turnKind(maneuver: string): TurnKind {
  const m = maneuver.toLowerCase().replace(/_/g, '-');
  if (m === 'arrive') return 'arrive';
  if (m.includes('uturn') || m.includes('u-turn')) return 'uturn';
  if (m.includes('roundabout')) return 'roundabout';
  if (m.includes('left')) return 'left';
  if (m.includes('right')) return 'right';
  return 'straight';
}
