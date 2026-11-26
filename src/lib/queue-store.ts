import type { CompletionInput, ReportInput } from '../api/driver';
import type { LandfillActionInput, StreetMarkInput } from '../api/session';

interface Base { id: string; createdAt: number; tries: number }
export type QueueInput =
  | { kind: 'completion.mark'; plate: string; payload: CompletionInput }
  | { kind: 'completion.undo'; plate: string; payload: CompletionInput }
  | { kind: 'report.create'; plate: string; payload: ReportInput }
  /** Ish sessiyasida ko'chani qo'lda belgilash/bekor qilish (oxirgisi yutadi). */
  | { kind: 'session.street'; plate: string; payload: StreetMarkInput }
  /** Poligon bosqichi o'tishi — ketma-ket, birlashtirilmaydi. */
  | { kind: 'session.landfill'; plate: string; payload: LandfillActionInput };
export type QueuedAction = QueueInput & Base;
export interface QueueSnapshot { queue: QueuedAction[]; failed: QueuedAction[] }
export type EnqueueResult = 'sent' | 'queued' | 'failed';
/** enqueue natijasi + (jonli yuborishda) serverning rad etish xatosi. */
export interface EnqueueOutcome { result: EnqueueResult; error?: unknown }
/** `replay` = amal avval navbatga tushgan va keyinroq qayta yuborilmoqda
 *  (jonli bosishning birinchi urinishi emas). */
export interface SendContext { replay: boolean }

export const QUEUE_KINDS: readonly QueuedAction['kind'][] = [
  'completion.mark', 'completion.undo', 'report.create', 'session.street', 'session.landfill',
];
const isSession = (kind: QueuedAction['kind']) => kind === 'session.street' || kind === 'session.landfill';
const isCompletion = (kind: QueuedAction['kind']) => kind === 'completion.mark' || kind === 'completion.undo';
/** Jonli bosishda server rad etsa xatosi chaqiruvchiga qaytariladigan amallar
 *  (navbatda o'lik yozuv bo'lib qolmaydi — foydalanuvchi sababini ko'radi). */
const returnsLiveError = (kind: QueuedAction['kind']) =>
  isSession(kind) || kind === 'report.create' || kind === 'completion.mark';

/** Server soati bilan farq (ms). Telefonda sana/vaqt noto'g'ri qo'yilgan
 *  bo'lsa ham xizmat kuni to'g'ri chiqadi (api.ts `Date` sarlavhasidan oladi). */
let clockOffsetMs = 0;
/** Kichik farq (tarmoq kechikishi) e'tiborga olinmaydi. */
const CLOCK_SKEW_MIN_MS = 5 * 60_000;
export function setClockOffset(serverNowMs: number, deviceNowMs = Date.now()): void {
  const diff = serverNowMs - deviceNowMs;
  clockOffsetMs = Number.isFinite(diff) && Math.abs(diff) >= CLOCK_SKEW_MIN_MS ? diff : 0;
}

export function serviceDate(now = new Date(Date.now() + clockOffsetMs)): string {
  return new Date(now.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function target(a: QueuedAction): string | null {
  if (a.kind === 'report.create' || a.kind === 'session.landfill') return null;
  if (a.kind === 'session.street') {
    return JSON.stringify([a.plate, 'street', a.payload.sessionId, a.payload.streetId]);
  }
  const p = a.payload;
  return JSON.stringify([a.plate, p.mahallaServiceId ?? p.mahallaId ?? p.mahallaName, p.date]);
}

/** Vaqtinchalik xatoda amal shuncha vaqt navbatda kutadi (server ham faqat bugun/kecha belgisini qabul qiladi). */
export const RETRY_WINDOW_MS = 24 * 60 * 60_000;

function failureKind(error: unknown): 'pause' | 'retry' | 'permanent' {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  if (!status || status === 401) return 'pause';
  return status === 408 || status === 429 || status >= 500 ? 'retry' : 'permanent';
}

interface Dependencies {
  load: () => Promise<string | null>;
  save: (state: QueueSnapshot) => Promise<void>;
  send: (action: QueuedAction, ctx: SendContext) => Promise<void>;
  changed: (state: QueueSnapshot) => void;
  settled: (action: QueuedAction) => void;
  active: () => boolean;
  newReportId: () => string;
}

/** Single durable writer; never snapshot the queue across a network await. */
export class OfflineQueueStore {
  private state: QueueSnapshot = { queue: [], failed: [] };
  private writes: Promise<void> = Promise.resolve();
  private flushing: Promise<void> | null = null;
  private inFlight: string | null = null;
  /** Hozir enqueue() ichida birinchi marta yuborilayotgan amallar. */
  private live = new Set<string>();
  /** Jonli yuborishda doimiy rad etilgan sessiya amallari xatosi (id → xato). */
  private rejected = new Map<string, unknown>();
  /** enqueue() kutayotgan amallar: amal navbatdan chiqqanda (yuborildi / rad
   *  etildi) chaqiriladi — bosish o'zidan KEYINGI amallarni kutib qolmaydi. */
  private waiters = new Map<string, () => void>();
  private serial = 0;
  readonly ready: Promise<void>;

  constructor(private readonly deps: Dependencies) { this.ready = this.restore(); }

  get snapshot(): QueueSnapshot { return this.state; }

  private async restore() {
    try {
      const raw = await this.deps.load();
      if (!raw) return;
      const saved = JSON.parse(raw) as QueueSnapshot;
      const valid = (a: QueuedAction) => a && typeof a.id === 'string' &&
        typeof a.plate === 'string' && a.payload?.plate === a.plate &&
        QUEUE_KINDS.includes(a.kind);
      this.state = {
        queue: Array.isArray(saved.queue) ? saved.queue.filter(valid) : [],
        failed: Array.isArray(saved.failed) ? saved.failed.filter(valid) : [],
      };
      if (this.deps.active()) this.deps.changed(this.state);
    } catch { /* Corrupt storage cannot be submitted safely. */ }
  }

  private commit(update: (state: QueueSnapshot) => QueueSnapshot): Promise<void> {
    const write = this.writes.then(async () => {
      if (!this.deps.active()) throw new Error('Queue owner is inactive');
      const next = update(this.state);
      await this.deps.save(next);
      this.state = next;
      if (this.deps.active()) this.deps.changed(next);
    });
    this.writes = write.catch(() => {});
    return write;
  }

  async enqueue(input: QueueInput): Promise<EnqueueResult> {
    return (await this.enqueueWithError(input)).result;
  }

  async enqueueWithError(input: QueueInput): Promise<EnqueueOutcome> {
    await this.ready;
    if (!this.deps.active()) return { result: 'failed' };
    const item = {
      ...input,
      payload: input.kind === 'report.create' ?
        { ...input.payload, clientRequestId: input.payload.clientRequestId ?? this.deps.newReportId() } :
        isCompletion(input.kind) ?
          { ...input.payload, date: (input.payload as CompletionInput).date ?? serviceDate() } :
          { ...input.payload },
      id: `${Date.now()}-${++this.serial}-${Math.random().toString(36).slice(2)}`,
      createdAt: Date.now(), tries: 0,
    } as QueuedAction;
    const key = target(item);
    const same = (a: QueuedAction) => !!key && target(a) === key && a.id !== this.inFlight;
    try {
      await this.commit((state) => {
        // Oxirgi niyat yutadi, lekin navbatdagi O'RNIDA almashtiriladi —
        // keyingi amallar (masalan poligon bosqichlari) bilan tartib buzilmaydi.
        let replaced = false;
        const queue: QueuedAction[] = [];
        for (const a of state.queue) {
          if (!same(a)) queue.push(a);
          else if (!replaced) { queue.push(item); replaced = true; }
        }
        if (!replaced) queue.push(item);
        return { queue, failed: state.failed.filter((a) => !same(a)) };
      });
    } catch {
      return { result: 'failed' };
    }
    this.live.add(item.id);
    const done = new Promise<void>((resolve) => this.waiters.set(item.id, resolve));
    try {
      // Navbat o'z amalimizgacha kutiladi (tartib saqlanadi), lekin undan
      // keyingi amallar yuborilishini kutmaymiz: sekin tarmoqda bitta bosish
      // butun navbat bo'shaguncha aylanib turmasin.
      await Promise.race([this.flush(), done]);
    } finally {
      this.waiters.delete(item.id);
      this.live.delete(item.id);
    }
    if (this.rejected.has(item.id)) {
      const error = this.rejected.get(item.id);
      this.rejected.delete(item.id);
      return { result: 'failed', error };
    }
    if (this.state.failed.some((a) => a.id === item.id)) return { result: 'failed' };
    return { result: this.state.queue.some((a) => a.id === item.id) ? 'queued' : 'sent' };
  }

  async retryFailed(): Promise<void> {
    await this.ready;
    if (!this.deps.active()) return;
    await this.commit((state) => {
      const current = new Set(state.queue.map(target).filter(Boolean));
      const revived = state.failed.filter((a) => !target(a) || !current.has(target(a)))
        .map((a) => ({ ...a, tries: 0 }));
      return { queue: [...revived, ...state.queue], failed: [] };
    });
    await this.flush();
  }

  /** Server qabul qilmagan amallarni butunlay o'chiradi (haydovchi tasdiqlagach). */
  async discardFailed(): Promise<void> {
    await this.ready;
    if (!this.deps.active()) return;
    await this.commit((state) => ({ ...state, failed: [] }));
  }

  private release(id: string) {
    const resolve = this.waiters.get(id);
    if (!resolve) return;
    this.waiters.delete(id);
    resolve();
  }

  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = this.drain().finally(() => { this.flushing = null; });
    return this.flushing;
  }

  private async drain(): Promise<void> {
    await this.ready;
    while (this.deps.active() && this.state.queue.length) {
      const item = this.state.queue[0];
      this.inFlight = item.id;
      try {
        await this.writes;
        if (!this.deps.active()) break;
        try {
          await this.deps.send(item, { replay: !this.live.has(item.id) || item.tries > 0 });
        } catch (error) {
          if (!this.deps.active()) break;
          const kind = failureKind(error);
          if (kind === 'pause') break;
          const tries = item.tries + 1;
          // Jonli bosilgan sessiya amali server tomonidan rad etildi (masalan 409
          // "Avval chiqindi to'kilganini belgilang") — navbatda qoldirmaymiz,
          // xatoni chaqiruvchiga qaytaramiz (UI server matnini ko'rsatadi).
          if (kind === 'permanent' && returnsLiveError(item.kind) && this.live.has(item.id) && item.tries === 0) {
            this.rejected.set(item.id, error);
            await this.commit((state) => ({ ...state, queue: state.queue.filter((a) => a.id !== item.id) }));
            this.release(item.id);
            if (this.deps.active()) this.deps.settled(item);
            continue;
          }
          // Server vaqtincha ishlamasa (yangilanish, 502/503) amal "xato" ro'yxatiga
          // tushmaydi: aks holda 1,5 daqiqalik uzilishdan keyin haydovchi qizil
          // ogohlantirishni ko'rib, belgilarini o'chirib yuborishi mumkin edi.
          if (kind === 'retry' && (tries < 6 || Date.now() - item.createdAt < RETRY_WINDOW_MS)) {
            await this.commit((state) => ({ ...state, queue: state.queue.map((a) => a.id === item.id ? { ...a, tries } : a) }));
            break;
          }
          await this.commit((state) => ({ queue: state.queue.filter((a) => a.id !== item.id), failed: [...state.failed, { ...item, tries }] }));
          this.release(item.id);
          if (this.deps.active()) this.deps.settled(item);
          continue;
        }
        if (!this.deps.active()) break;
        await this.commit((state) => ({ ...state, queue: state.queue.filter((a) => a.id !== item.id) }));
        this.release(item.id);
        if (this.deps.active()) this.deps.settled(item);
      } catch {
        // Stop on storage failure. Never claim the action was durably queued.
        break;
      } finally { this.inFlight = null; }
    }
  }
}
