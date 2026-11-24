// Telefonni GPS treker qilib ishlatish: ish sessiyasi davomida, ekran o'chiq va
// ilova fonda bo'lsa ham.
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
import { Platform } from 'react-native';
import { httpStatus, sendTrackPoints } from '@/api/session';
import { t } from '@/lib/i18n';
import { drv } from '@/theme/tokens';
import { TrackStore, type SendFailure, type TrackAck, type TrackFix } from './track-store';

const TASK = 'tozalive-driver-track';
const SESSION_KEY = 'driver_track_session_v1';
/** Yuborishlar orasidagi eng kam vaqt (batareya va trafik). */
const FLUSH_EVERY_MS = 20_000;

export type TrackMode = 'off' | 'background' | 'foreground';
export interface TrackSnapshot {
  sessionId: string | null;
  mode: TrackMode;
  lastFixAt: number | null;
  ack: TrackAck | null;
  /** Server bu hisobning nuqtalarini qabul qilmaydi (sessiyani boshqa odam boshlagan). */
  rejected: boolean;
}

let snapshot: TrackSnapshot = { sessionId: null, mode: 'off', lastFixAt: null, ack: null, rejected: false };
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

function failure(error: unknown): SendFailure {
  const status = httpStatus(error);
  // Tarmoq yo'q / kirish muddati / server band — nuqtalar saqlanadi.
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  // 403 boshqa hisobniki, 404 o'chirilgan, 409 yopilgan — sessiya bo'yicha to'xtaymiz.
  if (status === 403 || status === 404 || status === 409) return 'stop';
  return 'drop';
}

export const trackStore = new TrackStore({
  get: (k) => AsyncStorage.getItem(k),
  set: (k, v) => AsyncStorage.setItem(k, v),
  remove: (k) => AsyncStorage.removeItem(k),
  send: sendTrackPoints,
  failure,
  onAck: (sessionId, ack) => {
    if (snapshot.sessionId === sessionId) patch({ ack });
  },
  onRejected: (sessionId) => {
    if (snapshot.sessionId === sessionId) patch({ rejected: true, ack: null });
    void stopTracking(sessionId);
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
  // Ekransiz uyg'onganda xotira bo'sh — qaysi sessiya ekanini diskdan o'qiymiz.
  const sessionId = snapshot.sessionId ?? (await AsyncStorage.getItem(SESSION_KEY).catch(() => null));
  if (!sessionId || !locations.length) return;
  await trackStore.add(sessionId, locations.map(toFix).sort((a, b) => a.t - b.t));
  patch({ lastFixAt: Date.now() });
  flushSoon();
}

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
export function startTracking(sessionId: string): Promise<void> {
  starting ??= doStart(sessionId).finally(() => {
    starting = null;
  });
  return starting;
}

async function doStart(sessionId: string): Promise<void> {
  if (snapshot.sessionId === sessionId && snapshot.mode !== 'off') return;
  if (snapshot.sessionId !== sessionId) patch({ sessionId, ack: null, rejected: false, lastFixAt: null });
  await AsyncStorage.setItem(SESSION_KEY, sessionId).catch(() => {});

  if (canBackground) {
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
      watcher?.remove();
      watcher = null;
      patch({ mode: 'background' });
      return;
    } catch {
      // Expo Go yoki xizmat ruxsat etilmadi — ilova ochiq paytda kuzatamiz.
    }
  }
  watcher?.remove();
  watcher = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 0 },
    (l) => void record([l]).catch(() => {}),
  );
  patch({ mode: 'foreground' });
}

/** Kuzatuvni to'xtatadi va qolgan nuqtalarni yuboradi. `sessionId` berilsa — faqat o'sha bo'lsa. */
export async function stopTracking(sessionId?: string): Promise<void> {
  if (sessionId && snapshot.sessionId && snapshot.sessionId !== sessionId) return;
  watcher?.remove();
  watcher = null;
  await AsyncStorage.removeItem(SESSION_KEY).catch(() => {});
  if (canBackground) {
    try {
      if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
    } catch {
      // Vazifa ro'yxatda yo'q — to'xtatadigan narsa yo'q.
    }
  }
  patch({ mode: 'off', sessionId: null, lastFixAt: null });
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
