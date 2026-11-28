// Mahalla ichida ko'chalar bo'yicha yo'l ko'rsatish: qaysi ko'cha keyingi,
// haydovchi ko'chani o'tdimi, qaysi ko'cha qolib ketdi. Tarmoqsiz, React'siz —
// testda tekshiriladi. Telefon (yoki mashina) GPS nuqtalari bo'yicha mahalliy
// hisob: server belgisi (done) kelguncha ham keyingi ko'chaga o'tiladi.
import type { Pt } from '@/lib/geo';

export interface GuideStreet {
  id: string;
  /** [lng, lat] — server formati. */
  coordinates: [number, number][];
  /** Server bo'yicha bajarilgan (GPS yoki qo'lda). */
  done: boolean;
}

/** Ko'cha shu masofada namunalanadi, metr. */
const SAMPLE_M = 15;
/** GPS nuqtasi namunaga shuncha yaqin bo'lsa — o'tilgan (aniqlik yomon bo'lsa ko'proq). */
const NEAR_M = 22;
const NEAR_MAX_M = 35;
/** Ko'chaning shuncha qismi o'tilsa — tugadi. */
const DONE_SHARE = 0.8;
/** Shundan kam o'tib boshqa ko'chaga ketsa — qolib ketgan. */
const SKIP_SHARE = 0.5;
/** Ko'chaga yetdi: ko'chadan shuncha metr ichida. */
const ON_STREET_M = 30;
/** Maqsadga hali yetmagan bo'lsa: undan shuncha uzoqlashgandagina "qoldi" deyiladi
 *  (unga boradigan yo'l ham mahalla ko'chasi bo'lishi mumkin — bu qoldirish emas). */
const AWAY_M = 150;
/** Boshqa ko'chada ishlayapti: kamida shuncha namuna (~60 m)… */
const WORK_MIN_SAMPLES = 4;
/** …yoki uning yarmi (uzun ko'chada). Qisqa ko'chalar (<4 namuna) chalg'itmaydi. */
const WORK_SHARE = 0.5;

const M_LAT = 111_320;
function dist(a: Pt, b: Pt): number {
  const k = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
  return Math.hypot((b.lat - a.lat) * M_LAT, (b.lng - a.lng) * M_LAT * k);
}

/** Chiziqni teng oraliqli nuqtalarga bo'ladi (uchlari ham kiradi). */
export function samplePath(path: Pt[], stepM = SAMPLE_M): Pt[] {
  if (path.length === 0) return [];
  const out: Pt[] = [path[0]];
  let carry = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i];
    const b = path[i + 1];
    const len = dist(a, b);
    let at = stepM - carry;
    while (at < len) {
      const f = at / len;
      out.push({ lat: a.lat + f * (b.lat - a.lat), lng: a.lng + f * (b.lng - a.lng) });
      at += stepM;
    }
    carry = len - (at - stepM);
  }
  const last = path[path.length - 1];
  if (dist(out[out.length - 1], last) > 1) out.push(last);
  return out;
}

interface Track {
  id: string;
  samples: Pt[];
  covered: boolean[];
  count: number;
  /** Server "bajarildi" degan. */
  serverDone: boolean;
  /** Ko'pi o'tilib, haydovchi keyingisiga o'tdi — qolib ketgan hisoblanmaydi. */
  left: boolean;
}
const isDone = (t: Track) => t.serverDone || t.left || t.count >= Math.ceil(t.samples.length * DONE_SHARE);

export type GuideEvent =
  /** Yangi maqsad ko'cha (birinchisi emas). `after` — oldingi ko'cha tugagani uchunmi. */
  | { kind: 'next'; id: string; after: 'done' | 'skip' | 'return' }
  /** Maqsad ko'chaga yetib keldi. */
  | { kind: 'enter'; id: string }
  /** Maqsad ko'cha tashlab ketildi. */
  | { kind: 'skipped'; id: string }
  /** Barcha ko'chalar o'tildi. */
  | { kind: 'all_done' };

export interface GuideState {
  /** Hozirgi maqsad ko'cha (null — hammasi o'tilgan yoki ko'cha yo'q). */
  targetId: string | null;
  /** Maqsad ko'chaga kirish nuqtasi (yaqin uchi). */
  entry: Pt | null;
  onTarget: boolean;
  /** Maqsad ko'chaning o'tilgan ulushi, 0..1. */
  targetShare: number;
  /** Qolib ketgan va hali o'tilmagan ko'chalar. */
  skipped: string[];
  /** Mahalliy hisobda o'tilgan ko'chalar (server belgisidan oldin ham). */
  passed: string[];
  allDone: boolean;
}

/**
 * Telefonda saqlanadigan holat — ilova qayta ochilganda hisob davom etadi.
 * Ko'cha geometriyasi o'zgargan bo'lsa (namunalar soni boshqa), o'sha ko'cha hisobi tashlanadi.
 */
export interface GuideSnapshot {
  v: 1;
  /** id → o'tilgan namunalar ("0110…"). */
  covered: Record<string, string>;
  left: string[];
  skipped: string[];
  target: string | null;
  entry: Pt | null;
  entered: boolean;
  started: boolean;
}

export function isGuideSnapshot(v: unknown): v is GuideSnapshot {
  const o = v as GuideSnapshot | null;
  return (
    !!o && o.v === 1 && typeof o.covered === 'object' && o.covered !== null &&
    Array.isArray(o.left) && Array.isArray(o.skipped) && typeof o.entered === 'boolean' && typeof o.started === 'boolean'
  );
}

const toPts = (c: [number, number][]): Pt[] =>
  c.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([lng, lat]) => ({ lat, lng }));

/**
 * Har GPS yangilanishida `update` chaqiriladi; holat va hodisalar qaytadi.
 * Maqsad tanlash: avval qolib ketgan ko'chalar (eng yaqini), keyin eng yaqin
 * o'tilmagan ko'cha — har ikki uchi hisobga olinadi (kirish — yaqin uchidan).
 */
export function createStreetGuide() {
  const tracks = new Map<string, Track>();
  let target: string | null = null;
  let entry: Pt | null = null;
  let entered = false;
  /** Maqsadga eng yaqin kelgan masofa. */
  let minD = Infinity;
  /** Maqsad tanlangan paytdagi o'tilgan namunalar — "boshqa ko'chada ishlayapti" hisobi uchun. */
  let baseline = new Map<string, number>();
  const skipped = new Set<string>();
  let finished = false;
  let started = false;
  /** Tiklanadigan holat: ko'cha geometriyasi kelganda qo'llanadi. */
  let pending: GuideSnapshot | null = null;
  /** Tiklangandan keyin birinchi yangilanishda "boshqa ko'chada" hisobi noldan boshlanadi. */
  let rebase = false;

  function applyTrack(t: Track) {
    const bits = pending?.covered[t.id];
    if (!pending || bits == null || bits.length !== t.samples.length) return;
    t.covered = [...bits].map((b) => b === '1');
    t.count = t.covered.filter(Boolean).length;
    t.left = pending.left.includes(t.id);
  }

  function sync(streets: GuideStreet[]) {
    const ids = new Set<string>();
    for (const s of streets) {
      ids.add(s.id);
      const known = tracks.get(s.id);
      if (known) {
        known.serverDone = s.done;
        continue;
      }
      const samples = samplePath(toPts(s.coordinates));
      if (samples.length < 2) continue;
      const t: Track = { id: s.id, samples, covered: samples.map(() => false), count: 0, serverDone: s.done, left: false };
      applyTrack(t);
      tracks.set(s.id, t);
    }
    for (const id of [...tracks.keys()]) if (!ids.has(id)) tracks.delete(id);
  }

  function nearestEnd(t: Track, p: Pt): { d: number; at: Pt } {
    const a = t.samples[0];
    const b = t.samples[t.samples.length - 1];
    const da = dist(p, a);
    const db = dist(p, b);
    return da <= db ? { d: da, at: a } : { d: db, at: b };
  }

  function distToStreet(t: Track, p: Pt): number {
    let best = Infinity;
    for (const s of t.samples) best = Math.min(best, dist(s, p));
    return best;
  }

  function pick(p: Pt, exclude: string | null): { id: string; entry: Pt; fromSkipped: boolean } | null {
    const open = [...tracks.values()].filter((t) => !isDone(t) && t.id !== exclude);
    if (!open.length) return null;
    const pool = open.filter((t) => skipped.has(t.id));
    const from = pool.length ? pool : open;
    let best: { id: string; entry: Pt; d: number } | null = null;
    for (const t of from) {
      const e = nearestEnd(t, p);
      // Ko'chaning o'rtasida turgan bo'lsa — o'sha ko'cha birinchi.
      const d = Math.min(e.d, distToStreet(t, p) <= ON_STREET_M ? 0 : Infinity);
      if (!best || d < best.d) best = { id: t.id, entry: e.at, d };
    }
    return best ? { id: best.id, entry: best.entry, fromSkipped: pool.length > 0 } : null;
  }

  function setTarget(next: { id: string; entry: Pt } | null) {
    target = next?.id ?? null;
    entry = next?.entry ?? null;
    entered = false;
    minD = Infinity;
    baseline = new Map([...tracks.values()].map((t) => [t.id, t.count]));
  }

  function state(p: Pt | null): GuideState {
    const t = target ? tracks.get(target) : undefined;
    return {
      targetId: target,
      entry,
      onTarget: entered,
      targetShare: t ? t.count / t.samples.length : 0,
      skipped: [...skipped].filter((id) => {
        const s = tracks.get(id);
        return !!s && !isDone(s);
      }),
      passed: [...tracks.values()].filter((x) => !x.serverDone && isDone(x)).map((x) => x.id),
      allDone: finished || (p != null && tracks.size > 0 && [...tracks.values()].every(isDone)),
    };
  }

  function snapshot(): GuideSnapshot {
    const covered: Record<string, string> = { ...(pending?.covered ?? {}) };
    for (const t of tracks.values()) covered[t.id] = t.covered.map((c) => (c ? '1' : '0')).join('');
    return {
      v: 1,
      covered,
      left: [...tracks.values()].filter((t) => t.left).map((t) => t.id),
      skipped: [...skipped],
      target,
      entry,
      entered,
      started,
    };
  }

  /** Saqlangan holatni tiklaydi (birinchi `update`dan oldin chaqiriladi). */
  function restore(snap: GuideSnapshot) {
    pending = snap;
    for (const t of tracks.values()) applyTrack(t);
    skipped.clear();
    snap.skipped.forEach((id) => skipped.add(id));
    target = snap.target;
    entry = snap.entry;
    entered = snap.entered;
    started = snap.started;
    minD = entered ? 0 : Infinity;
    rebase = true;
  }

  function update(streets: GuideStreet[], p: Pt | null, accuracy: number | null = null): { state: GuideState; events: GuideEvent[] } {
    sync(streets);
    if (rebase && tracks.size) {
      rebase = false;
      baseline = new Map([...tracks.values()].map((t) => [t.id, t.count]));
    }
    const events: GuideEvent[] = [];
    if (!p) return { state: state(null), events };

    // 1. O'tilgan namunalar.
    const near = Math.min(NEAR_MAX_M, Math.max(NEAR_M, (accuracy ?? 0) * 1.2));
    let targetMoved = false;
    for (const t of tracks.values()) {
      for (let i = 0; i < t.samples.length; i++) {
        if (!t.covered[i] && dist(t.samples[i], p) <= near) {
          t.covered[i] = true;
          t.count += 1;
          if (t.id === target) targetMoved = true;
        }
      }
    }
    // Maqsad ko'chada ish davom etyapti — "boshqa ko'chada" hisobi shu yerdan boshlanadi.
    if (targetMoved) baseline = new Map([...tracks.values()].map((t) => [t.id, t.count]));

    // 2. Maqsad yo'q (boshlanish, yoki tugagandan keyin ko'cha qayta ochildi).
    const allNow = tracks.size > 0 && [...tracks.values()].every(isDone);
    if (finished && !allNow) finished = false;
    if ((!target || !tracks.has(target)) && !allNow) {
      const first = !started;
      started = true;
      const n = pick(p, null);
      setTarget(n);
      if (!first && n) events.push({ kind: 'next', id: n.id, after: n.fromSkipped ? 'return' : 'done' });
    }
    const cur = target ? tracks.get(target) : undefined;

    // 3. Maqsad o'tildi → keyingisi.
    if (cur && isDone(cur)) {
      skipped.delete(cur.id);
      const next = pick(p, cur.id);
      setTarget(next);
      if (next) events.push({ kind: 'next', id: next.id, after: next.fromSkipped ? 'return' : 'done' });
    } else if (cur) {
      // 4. Maqsadga yetdi.
      const d = distToStreet(cur, p);
      minD = Math.min(minD, d);
      if (!entered && d <= ON_STREET_M) {
        entered = true;
        events.push({ kind: 'enter', id: cur.id });
      }
      // 5. Boshqa ko'chada ishlayapti — maqsad qolib ketdi.
      const gained = (t: Track) => t.count - (baseline.get(t.id) ?? 0);
      let other: Track | null = null;
      for (const t of tracks.values()) {
        if (t.id === cur.id || isDone(t) || t.samples.length < WORK_MIN_SAMPLES) continue;
        const need = Math.max(WORK_MIN_SAMPLES, Math.ceil(t.samples.length * WORK_SHARE));
        if (gained(t) >= Math.min(need, t.samples.length) && (!other || gained(t) > gained(other))) other = t;
      }
      if (other && d > ON_STREET_M * 2 && (entered || d > minD + AWAY_M)) {
        if (cur.count / cur.samples.length < SKIP_SHARE) {
          skipped.add(cur.id);
          events.push({ kind: 'skipped', id: cur.id });
        } else {
          cur.left = true;
        }
        // Haydovchi ishlayotgan ko'cha maqsad bo'ladi (qolgani keyin qaytariladi).
        target = other.id;
        entry = nearestEnd(other, p).at;
        entered = true;
        minD = 0;
        baseline = new Map([...tracks.values()].map((t) => [t.id, t.count]));
        events.push({ kind: 'next', id: other.id, after: 'skip' });
      }
    }

    // 6. Hammasi o'tildi.
    if (!finished && tracks.size > 0 && [...tracks.values()].every(isDone)) {
      finished = true;
      target = null;
      entry = null;
      events.push({ kind: 'all_done' });
    }
    return { state: state(p), events };
  }

  return Object.assign(update, { snapshot, restore });
}
