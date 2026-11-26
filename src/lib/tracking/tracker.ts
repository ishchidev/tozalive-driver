// Telefonni GPS treker qilib ishlatish: ish kuni (yoki smenasiz ish sessiyasi)
// davomida, ekran o'chiq va ilova fonda bo'lsa ham.
//
// Android: joylashuv "foreground service" (doimiy bildirishnoma) — "har doim"
// ruxsati kerak emas, "ilovadan foydalanganda" yetarli; haydovchi nega yozilayotganini
// bildirishnomada ko'rib turadi. iOS: fon joylashuvi + ko'k indikator.
// Web / Expo Go (fon vazifasi yo'q): ilova ochiq paytda kuzatadi.
//
// Vazifa modul yuklanganda ro'yxatdan o'tishi SHART (tizim ilovani ekransiz
// uyg'otishi mumkin) — shuning uchun app/_layout.tsx shu faylni import qiladi.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { httpStatus, sendTrackPoints } from '@/api/session';
import { sendShiftPoints } from '@/api/shift';
import { t } from '@/lib/i18n';
import { drv } from '@/theme/tokens';
import { sessionPresence } from '@/lib/secure-token';
import { TrackStore, type SendFailure, type TrackAck, type TrackFix } from './track-store';
import { setWorkdayClosedHandler, shiftIdOf, workday } from './workday';

const TASK = 'tozalive-driver-track';
const SESSION_KEY = 'driver_track_session_v1';
/** Yuborishlar orasidagi eng kam vaqt (batareya va trafik). */
const FLUSH_EVERY_MS = 20_000;
/** Fon kuzatuvi shundan uzoq jim qolgan bo'lsa — telefon ilovani "uxlatgan" (batareya tejash). */
const SLEEP_GAP_MS = 10 * 60_000;
const SLEPT_KEY = 'driver_track_slept_v1';
/** Fon xizmati faqat ilova oldinda bo'lsa boshlanadi: tizim oynasidan keyin kutamiz. */
const START_TRIES = 3;
const START_RETRY_MS = 400;
const ACTIVE_WAIT_MS = 3_000;

export type TrackMode = 'off' | 'background' | 'foreground';
export interface TrackSnapshot {
  /** Nuqtalar egasi: `shift:<id>` yoki smenasiz sessiya id'si. */
  owner: string | null;
  mode: TrackMode;
  lastFixAt: number | null;
  ack: TrackAck | null;
  /** Server bu hisobning nuqtalarini qabul qilmaydi (sessiyani boshqa odam boshlagan). */
  rejected: boolean;
  /** Telefon fonda yozishni necha daqiqaga to'xtatib qo'ygan (0 — to'xtatmagan). */
  sleptMin: number;
}

let snapshot: TrackSnapshot = { owner: null, mode: 'off', lastFixAt: null, ack: null, rejected: false, sleptMin: 0 };
const listeners = new Set<() => void>();
function patch(next: Partial<TrackSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const fn of listeners) fn();
}
export const getTrackSnapshot = () => snapshot;
export function subscribeTrack(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function failure(error: unknown, owner: string): SendFailure {
  const status = httpStatus(error);
  const shiftId = shiftIdOf(owner);
  // Internetsiz boshlangan ish kuni hali serverga yetmagan — nuqtalar kutadi.
  if (status === 404 && shiftId && isUnsynced(shiftId)) {
    void workday.sync();
    return 'retry';
  }
  // Tarmoq yo'q / kirish muddati / server band — nuqtalar saqlanadi.
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  // 403 boshqa hisobniki, 404 o'chirilgan, 409 yopilgan — sessiya bo'yicha to'xtaymiz.
  if (status === 403 || status === 404 || status === 409) return 'stop';
  return 'drop';
}

const isUnsynced = (id: string) =>
  [workday.state.current, ...workday.state.ended].some((s) => s?.id === id && !s.synced);

/** Boshqa hisobning hali serverga yetmagan ish kuni: bu login bilan uni yuborib
 *  bo'lmaydi (404), lekin uning nuqtalari bu haydovchinikini to'sib qo'ymasin. */
async function belongsToOtherUnsynced(owner: string): Promise<boolean> {
  const id = shiftIdOf(owner);
  if (!id) return false;
  const day = [workday.state.current, ...workday.state.ended].find((s) => s?.id === id);
  if (!day || day.synced) return false;
  const me = await workday.currentUserId();
  return !!me && day.userId !== me;
}

/** Server rad etgan egalar: shu ega uchun kuzatuv qayta boshlanmaydi. */
const rejectedOwners = new Set<string>();
export const isRejectedOwner = (owner: string) => rejectedOwners.has(owner);

export const trackStore = new TrackStore({
  get: (k) => AsyncStorage.getItem(k),
  set: (k, v) => AsyncStorage.setItem(k, v),
  remove: (k) => AsyncStorage.removeItem(k),
  send: (owner, points) => {
    const shiftId = shiftIdOf(owner);
    return shiftId ? sendShiftPoints(shiftId, points) : sendTrackPoints(owner, points);
  },
  failure,
  defer: belongsToOtherUnsynced,
  onAck: (owner, ack) => {
    const shiftId = shiftIdOf(owner);
    if (shiftId && ack.shiftClosed) {
      // `driver` — shu haydovchi boshqa telefonida tugatgan: ogohlantirish shart emas.
      void workday.closedByServer(shiftId, ack.shiftClosed === 'driver' ? null : ack.shiftClosed);
    }
    if (snapshot.owner === owner) patch({ ack });
  },
  onRejected: (owner) => {
    const shiftId = shiftIdOf(owner);
    if (shiftId) void workday.closedByServer(shiftId, 'handover');
    rejectedOwners.add(owner);
    if (snapshot.owner === owner) patch({ rejected: true, ack: null });
    void stopTracking(owner);
  },
});

let lastFlush = 0;
function flushSoon(force = false) {
  const now = Date.now();
  if (!force && now - lastFlush < FLUSH_EVERY_MS) return;
  lastFlush = now;
  void trackStore.flush().catch(() => {});
}

const toFix = (l: Location.LocationObject): TrackFix => ({
  t: l.timestamp,
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  acc: l.coords.accuracy,
  spd: l.coords.speed,
  hdg: l.coords.heading,
  mock: l.mocked === true,
});

async function record(locations: Location.LocationObject[]) {
  // Ekransiz uyg'onganda xotira bo'sh — kimning izi ekanini diskdan o'qiymiz.
  const owner = snapshot.owner ?? (await AsyncStorage.getItem(SESSION_KEY).catch(() => null));
  if (!owner || !locations.length) return;
  // Hisobdan chiqarilgan (bloklash, o'chirish, token bekor) — ilova yopiq bo'lsa ham
  // GPS yozish shu yerda to'xtaydi: hisobsiz odamning joyi kuzatilmasin.
  if ((await sessionPresence()) === 'no') {
    await stopTracking();
    return;
  }
  // 16 soatlik ish kuni o'tdi: kuzatuv shu yerda to'xtaydi (ilova yopiq bo'lsa ham).
  if (shiftIdOf(owner) && (await workday.expire())) return;
  const fixes = locations.map(toFix).sort((a, b) => a.t - b.t);
  const prev = await trackStore.lastAt(owner);
  await trackStore.add(owner, fixes);
  patch({ lastFixAt: Date.now() });
  // Ilova kamida har daqiqada yozadi; uzoq tanaffus — telefon fonda to'xtatgan.
  const gap = prev != null ? fixes[0].t - prev : 0;
  if (gap >= SLEEP_GAP_MS && snapshot.mode !== 'foreground') {
    const min = Math.round(gap / 60_000);
    patch({ sleptMin: min });
    AsyncStorage.setItem(SLEPT_KEY, String(min)).catch(() => {});
  }
  flushSoon();
}

/** Haydovchi batareya sozlamasini ochdi (yoki ogohlantirishni yopdi). */
export function clearSlept() {
  patch({ sleptMin: 0 });
  AsyncStorage.removeItem(SLEPT_KEY).catch(() => {});
}
void AsyncStorage.getItem(SLEPT_KEY)
  .then((v) => {
    const min = Number(v);
    if (min > 0) patch({ sleptMin: min });
  })
  .catch(() => {});

setWorkdayClosedHandler((id) => {
  void stopTracking(`shift:${id}`);
});

/** Expo Go va web'da fon vazifasi yo'q. */
const canBackground = Platform.OS !== 'web';
if (canBackground) {
  try {
    TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
      if (error || !data?.locations) return;
      await record(data.locations).catch(() => {});
    });
  } catch {
    // Native modul yo'q (Expo Go) — oldingi plandagi kuzatuv ishlaydi.
  }
}

let watcher: Location.LocationSubscription | null = null;
let starting: Promise<void> | null = null;

/** Kuzatuvni boshlaydi (idempotent). Ruxsat/GPS tekshiruvi chaqiruvchida. */
export async function startTracking(owner: string): Promise<void> {
  // Boshqa egaga o'tish (sessiya → ish kuni) oldingisi tugagach boshlanadi.
  while (starting) await starting.catch(() => {});
  starting = doStart(owner).finally(() => {
    starting = null;
  });
  return starting;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function untilActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      sub.remove();
      resolve();
    };
    const timer = setTimeout(done, ACTIVE_WAIT_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') done();
    });
  });
}

/** Fon xizmatini boshlaydi. Ruxsat yoki GPS oynasi yopilgan lahzada Android uni
 *  rad etadi ("ilova orqada") — shuning uchun kutib, qayta uriniladi. */
async function startBackground(owner: string): Promise<boolean> {
  for (let i = 0; i < START_TRIES; i++) {
    if (i) await delay(START_RETRY_MS);
    await untilActive();
    if (snapshot.owner !== owner) return false;
    try {
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: 10_000,
        distanceInterval: 0,
        activityType: Location.ActivityType.AutomotiveNavigation,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: t.trackNoticeTitle,
          notificationBody: t.trackNoticeBody,
          notificationColor: drv.brand,
          // Ilova ro'yxatdan surib tashlansa ham ish tugaguncha yozadi.
          killServiceOnDestroy: false,
        },
      });
      return true;
    } catch {
      // Expo Go yoki ilova hali oldinga qaytmagan.
    }
  }
  return false;
}

async function stopBackground(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
  } catch {
    // Vazifa ro'yxatda yo'q — to'xtatadigan narsa yo'q.
  }
}

async function doStart(owner: string): Promise<void> {
  // Zaxira ("foreground") rejim yakuniy emas: har chaqiruvda fon xizmati yana sinaladi.
  if (snapshot.owner === owner && (snapshot.mode === 'background' || (snapshot.mode === 'foreground' && !canBackground))) return;
  if (snapshot.owner !== owner) patch({ owner, ack: null, rejected: false, lastFixAt: null });
  await AsyncStorage.setItem(SESSION_KEY, owner).catch(() => {});

  if (canBackground && (await startBackground(owner))) {
    // Xizmat boshlanayotganda ish tugatilgan bo'lsa — ortidan yopamiz.
    if (snapshot.owner !== owner) {
      await stopBackground();
      return;
    }
    watcher?.remove();
    watcher = null;
    patch({ mode: 'background' });
    return;
  }
  if (snapshot.owner !== owner) return;
  // Fon xizmati yo'q — ilova ochiq paytda kuzatamiz.
  if (!watcher) {
    const sub = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 0 },
      (l) => void record([l]).catch(() => {}),
    );
    if (snapshot.owner !== owner) {
      sub.remove();
      return;
    }
    watcher = sub;
  }
  patch({ mode: 'foreground' });
}

/** Kuzatuvni to'xtatadi va qolgan nuqtalarni yuboradi. `owner` berilsa — faqat o'sha bo'lsa. */
export async function stopTracking(owner?: string): Promise<void> {
  if (owner && snapshot.owner && snapshot.owner !== owner) return;
  watcher?.remove();
  watcher = null;
  // Avval egasi bo'shatiladi (kutishdan oldin): hali boshlanayotgan xizmat buni
  // ko'rib to'xtaydi, kutish paytida boshlangan yangi ega esa o'chirib yuborilmaydi.
  patch({ mode: 'off', owner: null, lastFixAt: null });
  await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
  // Shu orada yangi ish kuni boshlangan bo'lsa, uning xizmati to'xtatilmaydi.
  if (canBackground && snapshot.owner === null) await stopBackground();
  flushSoon(true);
}

/** Yakunlashdan oldin: oxirgi nuqtalar serverga yetsin (tarmoq yo'q bo'lsa kutmaydi). */
export async function flushTrack(waitMs = 4_000): Promise<void> {
  lastFlush = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    trackStore.flush().catch(() => {}),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, waitMs);
    }),
  ]);
  if (timer) clearTimeout(timer);
}

/** Davriy urinish (ilova ochiq paytda) — tarmoq qaytganda navbat bo'shaydi. */
export function flushTrackSoon() {
  flushSoon();
}
