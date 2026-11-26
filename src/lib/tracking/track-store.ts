// Telefon GPS nuqtalari ombori (sof mantiq, native'siz — testlanadi).
//
// Internet yo'q joyda soatlab yig'iladi, shuning uchun nuqtalar 50 tadan
// bo'laklarga yoziladi: har yangi nuqtada faqat oxirgi kichik bo'lak qayta
// saqlanadi, butun kunlik trek emas. Bo'lak server qabul qilgachgina o'chiriladi;
// qayta yuborish xavfsiz (server kaliti: sessiya + soniya).

export interface TrackFix {
  /** Telefon soati, ms. */
  t: number;
  lat: number;
  lng: number;
  acc?: number | null;
  /** m/s */
  spd?: number | null;
  hdg?: number | null;
  mock?: boolean;
}

export interface TrackPoint {
  t: string;
  lat: number;
  lng: number;
  acc?: number;
  spd?: number;
  hdg?: number;
  mock?: boolean;
}

/** Server javobi — joriy GPS holati. */
export interface TrackAck {
  gpsSource: 'tracker' | 'phone' | 'none' | null;
  phoneState: 'ok' | 'separated' | 'on_foot' | 'mock' | null;
  /** Ish kuni nuqtalari hozir shu mahalla sessiyasiga hisoblanyapti. */
  sessionId?: string | null;
  /** Server ish kunini yopgan (navbat almashdi / 16 soat) — kuzatuv to'xtaydi. */
  shiftClosed?: 'driver' | 'auto' | 'handover' | 'switched' | null;
}

export const CHUNK_SIZE = 50;
/** Eng ko'p saqlanadigan bo'laklar (~20 ming nuqta, bir necha ish kuni). */
export const MAX_CHUNKS = 400;
/** Turgan joyida shuncha vaqtda bitta nuqta (tirikligini bildiradi). */
export const HEARTBEAT_MS = 60_000;
/** Yurganda shundan kam siljish yozilmaydi. */
export const MIN_MOVE_M = 12;
/** Bundan yomon aniqlik umuman yuborilmaydi (server ham 50 m dan yomonini hisoblamaydi). */
const MAX_ACC_M = 200;

const R = 6_371_000;
export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * R;
}

/** Telefon soatidan shuncha oldindagi vaqt — xato (GPS yoki soat), nuqta olinmaydi. */
export const FUTURE_SLACK_MS = 5 * 60_000;

/** Yangi nuqta saqlanadimi: siljidi, yoki 1 daqiqa o'tdi. */
export function keepFix(fix: TrackFix, last: TrackFix | null, now: number = Date.now()): boolean {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng) || !Number.isFinite(fix.t)) return false;
  // Kelajak vaqtli bitta nuqta `last` bo'lib qolsa, keyingi barcha nuqtalar
  // "eski" deb tashlanardi (ish kunining qolgani yo'qolardi).
  if (fix.t > now + FUTURE_SLACK_MS) return false;
  if (Math.abs(fix.lat) > 90 || Math.abs(fix.lng) > 180) return false;
  if (Math.abs(fix.lat) < 0.0001 && Math.abs(fix.lng) < 0.0001) return false;
  if (typeof fix.acc === 'number' && fix.acc > MAX_ACC_M) return false;
  if (!last) return true;
  const dt = fix.t - last.t;
  // Soat orqaga to'g'rilangan (avto-vaqt): yangi vaqtdan davom etamiz.
  if (dt < -FUTURE_SLACK_MS) return true;
  if (dt <= 0) return false;
  if (dt >= HEARTBEAT_MS) return true;
  // Titrash yo'l bo'lib yig'ilmasin: siljish aniqlikdan katta bo'lsin.
  return metersBetween(last, fix) >= Math.max(MIN_MOVE_M, (fix.acc ?? 0) * 0.6);
}

const num = (v: number | null | undefined, digits: number, min = 0): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min ? Number(v.toFixed(digits)) : undefined;

export function toPoint(f: TrackFix): TrackPoint {
  const p: TrackPoint = { t: new Date(f.t).toISOString(), lat: Number(f.lat.toFixed(6)), lng: Number(f.lng.toFixed(6)) };
  const acc = num(f.acc, 1);
  const spd = num(f.spd, 2);
  const hdg = num(f.hdg, 0);
  if (acc !== undefined) p.acc = acc;
  // Chegaradan tashqari qiymat butun bo'lakni rad ettirmasin (server 150 m/s / 360°).
  if (spd !== undefined && spd <= 150) p.spd = spd;
  if (hdg !== undefined && hdg <= 360) p.hdg = hdg;
  if (f.mock) p.mock = true;
  return p;
}

/** Yuborish xatosi: `stop` — server bu sessiyani endi qabul qilmaydi. */
export type SendFailure = 'retry' | 'stop' | 'drop';

export interface TrackDeps {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
  send: (sessionId: string, points: TrackPoint[]) => Promise<TrackAck>;
  failure: (error: unknown, owner: string) => SendFailure;
  onAck?: (sessionId: string, ack: TrackAck) => void;
  /** Server sessiyani qabul qilmadi (yopilgan / boshqa hisobniki). */
  onRejected?: (sessionId: string) => void;
  /** Bu egani hozir yuborib bo'lmaydi (masalan, boshqa hisobning hali serverga
   *  yetmagan ish kuni): bo'laklari joyida qoladi, navbat esa keyingisiga o'tadi. */
  defer?: (owner: string) => Promise<boolean>;
}

interface Index {
  /** Navbatdagi bo'laklar, eskisidan yangisiga. */
  chunks: { s: string; n: number }[];
  next: number;
  last: { s: string; fix: TrackFix } | null;
}

const PREFIX = 'driver_track_v1';
const INDEX_KEY = `${PREFIX}:index`;
const chunkKey = (n: number) => `${PREFIX}:${n}`;

export class TrackStore {
  private index: Index = { chunks: [], next: 1, last: null };
  private open: { s: string; n: number; points: TrackPoint[] } | null = null;
  private loaded: Promise<void> | null = null;
  /** Barcha o'zgarishlar ketma-ket — fon vazifasi va ekran bir-birini buzmaydi. */
  private tail: Promise<unknown> = Promise.resolve();
  private flushing: Promise<void> | null = null;

  constructor(private readonly deps: TrackDeps) {}

  private load(): Promise<void> {
    this.loaded ??= (async () => {
      try {
        const raw = await this.deps.get(INDEX_KEY);
        if (!raw) return;
        const v = JSON.parse(raw) as Partial<Index>;
        if (Array.isArray(v.chunks) && typeof v.next === 'number') {
          this.index = { chunks: v.chunks, next: v.next, last: v.last ?? null };
        }
      } catch {
        // Buzilgan indeks — yangidan boshlaymiz.
      }
    })();
    return this.loaded;
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      await this.load();
      return fn();
    });
    this.tail = run.catch(() => undefined);
    return run;
  }

  private saveIndex(): Promise<void> {
    return this.deps.set(INDEX_KEY, JSON.stringify(this.index));
  }

  /** Nuqtalarni qo'shadi; qancha saqlanganini qaytaradi. */
  add(sessionId: string, fixes: TrackFix[]): Promise<number> {
    return this.exclusive(async () => {
      let kept = 0;
      /** Shu chaqiriqda to'ldirilgan bo'laklar — bir yo'la kelgan to'plam bir nechtasini egallashi mumkin. */
      const touched = new Map<number, TrackPoint[]>();
      for (const fix of fixes) {
        const last = this.index.last?.s === sessionId ? this.index.last.fix : null;
        if (!keepFix(fix, last)) continue;
        if (!this.open || this.open.s !== sessionId || this.open.points.length >= CHUNK_SIZE) {
          this.open = { s: sessionId, n: this.index.next++, points: [] };
          this.index.chunks.push({ s: sessionId, n: this.open.n });
          while (this.index.chunks.length > MAX_CHUNKS) {
            const gone = this.index.chunks.shift();
            if (!gone) break;
            touched.delete(gone.n);
            await this.deps.remove(chunkKey(gone.n));
          }
        }
        this.open.points.push(toPoint(fix));
        touched.set(this.open.n, this.open.points);
        this.index.last = { s: sessionId, fix };
        kept++;
      }
      if (kept) {
        // Avval ma'lumot, keyin indeks: uzilib qolsa indeksda yo'q bo'lak zararsiz.
        for (const [n, points] of touched) await this.deps.set(chunkKey(n), JSON.stringify(points));
        await this.saveIndex();
      }
      return kept;
    });
  }

  /** Navbatni yuboradi. Bir vaqtda bittasi ishlaydi; xatoda keyinroq davom etadi. */
  flush(): Promise<void> {
    this.flushing ??= this.drain().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async drain(): Promise<void> {
    const deferred = new Map<string, boolean>();
    const isDeferred = async (owner: string) => {
      if (!this.deps.defer) return false;
      if (!deferred.has(owner)) deferred.set(owner, await this.deps.defer(owner).catch(() => false));
      return deferred.get(owner) === true;
    };
    for (;;) {
      const job = await this.exclusive(async () => {
        let head: { s: string; n: number } | undefined;
        for (const c of this.index.chunks) {
          if (!(await isDeferred(c.s))) {
            head = c;
            break;
          }
        }
        if (!head) return null;
        // Ochiq bo'lak yuborilayotganda unga yozilmasin — yangisi boshlanadi.
        if (this.open?.n === head.n) {
          const points = this.open.points;
          this.open = null;
          return { head, points };
        }
        let points: TrackPoint[] = [];
        try {
          const raw = await this.deps.get(chunkKey(head.n));
          points = raw ? (JSON.parse(raw) as TrackPoint[]) : [];
        } catch {
          points = [];
        }
        return { head, points };
      });
      if (!job) return;
      let outcome: SendFailure | 'ok' = 'ok';
      if (job.points.length) {
        try {
          const ack = await this.deps.send(job.head.s, job.points);
          this.deps.onAck?.(job.head.s, ack);
        } catch (error) {
          outcome = this.deps.failure(error, job.head.s);
        }
      }
      if (outcome === 'retry') return;
      await this.exclusive(async () => {
        const drop = outcome === 'stop'
          ? this.index.chunks.filter((c) => c.s === job.head.s)
          : [job.head];
        const gone = new Set(drop.map((c) => c.n));
        this.index.chunks = this.index.chunks.filter((c) => !gone.has(c.n));
        if (this.open && gone.has(this.open.n)) this.open = null;
        await this.saveIndex();
        for (const c of drop) await this.deps.remove(chunkKey(c.n));
      });
      if (outcome === 'stop') this.deps.onRejected?.(job.head.s);
    }
  }

  /** Shu eganing oxirgi saqlangan nuqtasi vaqti (ms) — fon uzilishini bilish uchun. */
  async lastAt(owner: string): Promise<number | null> {
    await this.load();
    return this.index.last?.s === owner ? this.index.last.fix.t : null;
  }

  /** Shu sessiyaning hali yuborilmagan bo'laklari bormi. */
  async pending(sessionId: string): Promise<boolean> {
    await this.load();
    return this.index.chunks.some((c) => c.s === sessionId);
  }
}
