// Ish kuni (smena) holati — sof mantiq, native'siz (testlanadi).
//
// Haydovchi "Ish kunini boshlash"ni bosadi va telefon butun kun GPS bo'ladi.
// Internet bo'lmasa ham ishlaydi: boshlash/tugatish telefonda saqlanadi va tarmoq
// qaytgach yuboriladi (server kaliti — ilova yaratgan id, qayta yuborish zararsiz).

/** Bundan uzoq ish kuni o'zi tugaydi (server ham shunday): unutilgan kun tunda uyda yozmasin. */
export const SHIFT_MAX_MS = 16 * 60 * 60_000;

export interface LocalShift {
  id: string;
  userId: string;
  plate: string;
  /** Telefon soati, ms. */
  startedAt: number;
  lat?: number;
  lng?: number;
  /** Server qabul qildi. */
  synced: boolean;
}

interface EndedShift extends LocalShift {
  finishedAt: number;
}

/** Ish kuni haydovchining o'zi bosmasdan tugadi — nega. */
export type ShiftNotice = 'handover' | 'auto' | 'switched' | 'refused';

export interface ShiftState {
  ready: boolean;
  current: LocalShift | null;
  ended: EndedShift[];
  notice: { kind: ShiftNotice; message: string | null } | null;
}

export interface ShiftDeps {
  load: () => Promise<string | null>;
  save: (raw: string) => Promise<void>;
  start: (s: LocalShift) => Promise<void>;
  finish: (s: { id: string; finishedAt: number }) => Promise<void>;
  /** HTTP kodi; tarmoq xatosida undefined. */
  status: (error: unknown) => number | undefined;
  message: (error: unknown) => string | null;
  newId: () => string;
  /** Hozir kirgan hisob: boshqa odamning yuborilmagan kuni uning nomidan ketmasin. */
  userId: () => Promise<string | null>;
  now: () => number;
  changed: (s: ShiftState) => void;
  /** Kuzatuv to'xtashi kerak (smena yopildi). */
  closed: (id: string) => void;
}

/** Server bu so'rovni hech qachon qabul qilmaydi (qayta urinish foydasiz). */
const isFinal = (status: number | undefined) =>
  status !== undefined && status >= 400 && status < 500 && status !== 401 && status !== 408 && status !== 429;

export class ShiftStore {
  state: ShiftState = { ready: false, current: null, ended: [], notice: null };
  private loading: Promise<void> | null = null;
  private syncing: Promise<void> | null = null;
  private again = false;

  constructor(private readonly deps: ShiftDeps) {}

  load(): Promise<void> {
    this.loading ??= (async () => {
      let saved: Partial<ShiftState> = {};
      try {
        const raw = await this.deps.load();
        if (raw) saved = JSON.parse(raw) as Partial<ShiftState>;
      } catch {
        // Buzilgan nusxa — yangidan.
      }
      this.set({ ready: true, current: saved.current ?? null, ended: Array.isArray(saved.ended) ? saved.ended : [] });
    })();
    return this.loading;
  }

  private set(next: Partial<ShiftState>) {
    this.state = { ...this.state, ...next };
    this.deps.changed(this.state);
  }

  private async persist() {
    await this.deps.save(JSON.stringify({ current: this.state.current, ended: this.state.ended })).catch(() => {});
  }

  /** Ish kunini boshlaydi (tarmoqsiz ham). Oldingisi ochiq bo'lsa — u shu paytda tugaydi. */
  async begin(userId: string, plate: string, at: { lat: number; lng: number } | null): Promise<LocalShift> {
    await this.load();
    const cur = this.state.current;
    if (cur && cur.userId === userId && cur.plate === plate && !this.expired(cur)) return cur;
    if (cur) await this.end();
    const shift: LocalShift = {
      id: this.deps.newId(), userId, plate, startedAt: this.deps.now(), synced: false,
      ...(at ? { lat: at.lat, lng: at.lng } : {}),
    };
    this.set({ current: shift, notice: null });
    await this.persist();
    void this.sync();
    return shift;
  }

  /** Ish kunini tugatadi; yuborish — navbatda. */
  async end(): Promise<void> {
    await this.load();
    const cur = this.state.current;
    if (!cur) return;
    const finishedAt = Math.min(this.deps.now(), cur.startedAt + SHIFT_MAX_MS);
    this.set({ current: null, ended: [...this.state.ended, { ...cur, finishedAt }] });
    await this.persist();
    this.deps.closed(cur.id);
    void this.sync();
  }

  expired(s: LocalShift): boolean {
    return this.deps.now() - s.startedAt >= SHIFT_MAX_MS;
  }

  /** 16 soat o'tgan bo'lsa tugatadi (fon vazifasi ham chaqiradi). true — tugatildi. */
  async expire(): Promise<boolean> {
    await this.load();
    const cur = this.state.current;
    if (!cur || !this.expired(cur)) return false;
    await this.end();
    this.set({ notice: { kind: 'auto', message: null } });
    return true;
  }

  /** Server smena yopilganini aytdi (navbat almashdi / 16 soat). */
  async closedByServer(id: string, kind: ShiftNotice | null, message: string | null = null): Promise<void> {
    await this.load();
    if (this.state.current?.id !== id) return;
    this.set({ current: null, notice: kind ? { kind, message } : null });
    await this.persist();
    this.deps.closed(id);
  }

  dismissNotice() {
    if (this.state.notice) this.set({ notice: null });
  }

  /** Hisobdan chiqilganda: server bilan boshqa gaplashib bo'lmaydi. */
  /** Hozir telefonda kirgan hisob (token bo'yicha); aniqlab bo'lmasa null. */
  currentUserId(): Promise<string | null> {
    return this.deps.userId().catch(() => null);
  }

  async forget(): Promise<void> {
    await this.load();
    const cur = this.state.current;
    this.set({ current: null, notice: null });
    await this.persist();
    if (cur) this.deps.closed(cur.id);
  }

  /** Yuborilmagan boshlash/tugatishlarni yuboradi. Bir vaqtda bittasi; yuborish
   *  ketayotganda chaqirilsa, tugagach yana bir marta o'tadi (yangi holat qolib ketmasin). */
  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.again = false;
        await this.run();
      } while (this.again);
    })().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async run(): Promise<void> {
    await this.load();
    const me = await this.deps.userId().catch(() => null);
    if (!me) return;
    // Tugaganlar — tartib bilan: avval o'zining boshlanishi, keyin tugashi.
    for (const e of this.state.ended.filter((x) => x.userId === me)) {
      try {
        if (!e.synced) await this.deps.start(e);
        this.set({ ended: this.state.ended.map((x) => (x.id === e.id ? { ...x, synced: true } : x)) });
        await this.persist();
        await this.deps.finish({ id: e.id, finishedAt: e.finishedAt });
      } catch (error) {
        if (!isFinal(this.deps.status(error))) return;
      }
      this.set({ ended: this.state.ended.filter((x) => x.id !== e.id) });
      await this.persist();
    }
    const cur = this.state.current;
    if (!cur || cur.synced || cur.userId !== me) return;
    try {
      await this.deps.start(cur);
      if (this.state.current?.id === cur.id) {
        this.set({ current: { ...this.state.current, synced: true } });
      } else {
        this.set({ ended: this.state.ended.map((x) => (x.id === cur.id ? { ...x, synced: true } : x)) });
      }
      await this.persist();
    } catch (error) {
      if (isFinal(this.deps.status(error))) await this.closedByServer(cur.id, 'refused', this.deps.message(error));
    }
  }
}
