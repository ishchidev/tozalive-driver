import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { GpsPointPayload, LatLng, LngLat } from '@/api/mapping';
import { finishSession, pushPoints, startSession } from '@/api/mapping';
import { httpStatus } from '@/api/session';
import { evaluateFix, toPayload, WEAK_ACCURACY_M, type RawFix } from './gps';
import { useAuth, userFromToken } from '../auth';
import { locationPermission } from '../location-permission';
import { getToken } from '../secure-token';

const JOURNAL_KEY = 'driver_active_session_v1';
const BATCH_MAX = 200; // points per HTTP batch
const FLUSH_EVERY_MS = 5000; // periodic sync cadence
const KEEP_AWAKE_TAG = 'street-recording';
const MIN_POINTS = 2; // bundan kam nuqta — chiziq emas, saqlab bo'lmaydi
const SETTLE_EVERY_MS = 15000; // qoralamani serverga yetkazish urinishlari oralig'i
const SETTLE_MAX_TRIES = 40; // ~10 daqiqa; keyingi ilova ochilishida yana urinadi

/** Server bu so'rovni hech qachon qabul qilmaydi (sessiya yopilgan va h.k.) —
 *  qayta urinish befoyda. Tarmoq/401/5xx — keyinroq yana urinamiz. */
function isPermanent(error: unknown): boolean {
  const s = httpStatus(error);
  return !!s && s !== 401 && s !== 408 && s !== 429 && s < 500;
}

export type RecordingStatus = 'idle' | 'recording' | 'finished';

interface Journal {
  sessionId: string;
  mahallaId: string;
  startedAt: number;
  seq: number;
  points: GpsPointPayload[];
  syncedSeq: number;
  distanceMeters: number;
  /** Yozish to'xtatilgan payt (davomiylik uchun; tiklangan qoralamada yo'q). */
  endedAt?: number;
  /** Server sessiyasi yopilgan (finish qabul qilingan). */
  finished?: boolean;
}

/** Yozish boshlanmasa — sabab kodi (matnni ekran tanlangan tilda ko'rsatadi). */
export type StartError = 'busy' | 'permission' | 'off' | 'network' | 'gps' | 'session';
export type StartResult = { ok: true } | { ok: false; error: StartError };

export interface RecorderState {
  status: RecordingStatus;
  sessionId: string | null;
  mahallaId: string | null;
  coordinates: LatLng[];
  distanceMeters: number;
  durationSeconds: number;
  pointCount: number;
  lastAccuracy: number | null;
  weakGps: boolean;
  online: boolean;
  syncing: boolean;
  hasUnsynced: boolean;
  start: (mahallaId: string) => Promise<StartResult>;
  /** `empty` — birorta GPS nuqta yozilmagan (saqlaydigan narsa yo'q, qoralama yopildi). */
  stop: () => Promise<{ empty: boolean }>;
  discard: () => Promise<void>;
  /** Coordinates as GeoJSON [lng,lat] for submitting a street. */
  toLineString: () => LngLat[];
}

const Ctx = createContext<RecorderState | undefined>(undefined);

function payloadsToLatLng(points: GpsPointPayload[]): LatLng[] {
  return points.map((p) => ({ latitude: p.lat, longitude: p.lng }));
}

export function RecordingProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const storageKey = `${JOURNAL_KEY}:${user?.id ?? 'signed-out'}`;
  const active = useRef(false);
  const [sessionInfo, setSessionInfo] = useState<{ sessionId: string; mahallaId: string } | null>(null);
  const ownerToken = useCallback(async () => {
    const token = await getToken();
    if (!active.current || !token || !user?.canRecord || userFromToken(token, true)?.id !== user.id) throw new Error('Session changed');
    return token;
  }, [user]);
  const journal = useRef<Journal | null>(null);
  const watcher = useRef<Location.LocationSubscription | null>(null);
  const flushTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Hozir ketayotgan sinxronlash (stop() uni kutib, qolganini yuboradi). */
  const flushing = useRef<Promise<void> | null>(null);
  const settleTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const settling = useRef(false);

  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [coordinates, setCoordinates] = useState<LatLng[]>([]);
  const [distanceMeters, setDistance] = useState(0);
  const [durationSeconds, setDuration] = useState(0);
  const [pointCount, setPointCount] = useState(0);
  const [lastAccuracy, setLastAccuracy] = useState<number | null>(null);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [hasUnsynced, setHasUnsynced] = useState(false);

  const persist = useCallback(async () => {
    if (journal.current) {
      try {
        await AsyncStorage.setItem(storageKey, JSON.stringify(journal.current));
      } catch {
        // best-effort; the in-memory journal is the source of truth mid-session
      }
    }
  }, [storageKey]);

  const refreshUnsynced = useCallback(() => {
    const j = journal.current;
    setHasUnsynced(!!j && j.seq - 1 > j.syncedSeq);
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    const j = journal.current;
    if (!j) return;
    if (flushing.current) return flushing.current;
    const pending = j.points.filter((p) => p.seq > j.syncedSeq);
    if (pending.length === 0) return;
    setSyncing(true);
    const run = (async () => {
    try {
      for (let i = 0; i < pending.length; i += BATCH_MAX) {
        const chunk = pending.slice(i, i + BATCH_MAX);
        await pushPoints(j.sessionId, chunk, await ownerToken());
        j.syncedSeq = chunk[chunk.length - 1].seq;
        await persist();
      }
      setOnline(true);
    } catch {
      setOnline(false); // treated as "offline" — points stay queued (idempotent)
    } finally {
      flushing.current = null;
      setSyncing(false);
      refreshUnsynced();
    }
    })();
    flushing.current = run;
    return run;
  }, [persist, refreshUnsynced, ownerToken]);

  const onFix = useCallback(
    (loc: Location.LocationObject) => {
      const j = journal.current;
      if (!j) return;
      const raw: RawFix = {
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        accuracy: loc.coords.accuracy,
        speed: loc.coords.speed,
        heading: loc.coords.heading,
        timestamp: loc.timestamp ?? Date.now(),
      };
      const tail = j.points.length > 0 ? j.points[j.points.length - 1] : null;
      const last = tail ? { latitude: tail.lat, longitude: tail.lng } : null;
      const lastTs = tail ? Date.parse(tail.recordedAt) : NaN;
      const verdict = evaluateFix(raw, last, Number.isFinite(lastTs) ? lastTs : undefined);
      // Always surface accuracy so the UI reflects signal quality.
      setLastAccuracy(typeof raw.accuracy === 'number' ? raw.accuracy : null);
      if (!verdict.accept) return;

      const payload = toPayload(raw, j.seq);
      j.points.push(payload);
      j.seq += 1;
      j.distanceMeters += verdict.movedMeters;

      setCoordinates((prev) => [...prev, { latitude: raw.lat, longitude: raw.lng }]);
      setDistance(j.distanceMeters);
      setPointCount(j.points.length);
      refreshUnsynced();
      void persist();
      // Opportunistic flush when a batch has accumulated.
      if (j.seq - 1 - j.syncedSeq >= 10) void flush();
    },
    [flush, persist, refreshUnsynced],
  );

  /** Qolgan nuqtalarni yuborib, server sessiyasini yopadi. Ilova qulab
   *  tiklangan qoralama yoki oflayn to'xtatilgan yozuv uchun ham ishlaydi.
   *  `true` — tugadi (yoki server endi qabul qilmaydi), `false` — keyinroq. */
  const syncAndFinish = useCallback(async (j: Journal): Promise<boolean> => {
    if (j.finished) return true;
    try {
      const pending = j.points.filter((p) => p.seq > j.syncedSeq);
      for (let i = 0; i < pending.length; i += BATCH_MAX) {
        const chunk = pending.slice(i, i + BATCH_MAX);
        try {
          await pushPoints(j.sessionId, chunk, await ownerToken());
        } catch (error) {
          if (!isPermanent(error)) throw error;
          // Server nuqtalarni qabul qilmaydi (sessiya allaqachon yopilgan).
          j.syncedSeq = j.seq - 1;
          break;
        }
        j.syncedSeq = chunk[chunk.length - 1].seq;
      }
      const tail = j.points[j.points.length - 1];
      const end = j.endedAt ?? (tail ? Date.parse(tail.recordedAt) : NaN);
      const seconds = Number.isFinite(end) ? Math.max(0, Math.floor((end - j.startedAt) / 1000)) : 0;
      try {
        await finishSession(j.sessionId, j.distanceMeters, seconds, await ownerToken());
      } catch (error) {
        if (!isPermanent(error)) throw error;
      }
      j.finished = true;
      return true;
    } catch {
      return false;
    }
  }, [ownerToken]);

  const stopSettleTimer = useCallback(() => {
    if (settleTimer.current) clearInterval(settleTimer.current);
    settleTimer.current = null;
  }, []);

  /** Joriy qoralamani serverga yetkazadi; bo'lmasa fonda qayta urinadi. */
  const settleDraft = useCallback(async (): Promise<boolean> => {
    const j = journal.current;
    if (!j || j.finished) return true;
    if (settling.current) return false;
    settling.current = true;
    try {
      const ok = await syncAndFinish(j);
      if (journal.current === j) {
        await persist();
        refreshUnsynced();
        setOnline(ok);
      }
      return ok;
    } finally {
      settling.current = false;
    }
  }, [syncAndFinish, persist, refreshUnsynced]);

  // Taymer eski closure'ni ushlab qolmasin (token/foydalanuvchi o'zgarishi).
  const settleRef = useRef(settleDraft);
  useEffect(() => { settleRef.current = settleDraft; }, [settleDraft]);

  const scheduleSettle = useCallback(() => {
    if (settleTimer.current) return;
    let tries = 0;
    settleTimer.current = setInterval(() => {
      tries += 1;
      void settleRef.current().then((ok) => {
        if (ok || tries >= SETTLE_MAX_TRIES || !journal.current) stopSettleTimer();
      });
    }, SETTLE_EVERY_MS);
  }, [stopSettleTimer]);

  const stopTimers = useCallback(() => {
    if (flushTimer.current) clearInterval(flushTimer.current);
    if (durationTimer.current) clearInterval(durationTimer.current);
    flushTimer.current = null;
    durationTimer.current = null;
  }, []);

  /** Boshlash ketmoqda (ruxsat, server): ikkinchi bosish ikkinchi sessiya va
   *  to'xtatib bo'lmaydigan ikkinchi GPS kuzatuvchisini ochmasin. */
  const starting = useRef(false);
  const stopping = useRef(false);

  const startInner = useCallback(
    async (mahallaId: string): Promise<StartResult> => {
      const perm = await locationPermission();
      if (perm.status !== 'granted') {
        return { ok: false, error: 'permission' };
      }
      if (!(await Location.hasServicesEnabledAsync().catch(() => true))) {
        return { ok: false, error: 'off' };
      }
      let session;
      try {
        session = await startSession(mahallaId, await ownerToken());
        if (!active.current) return { ok: false, error: 'session' };
      } catch {
        return { ok: false, error: 'network' };
      }
      journal.current = {
        sessionId: session.id,
        mahallaId,
        startedAt: Date.now(),
        seq: 0,
        points: [],
        syncedSeq: -1,
        distanceMeters: 0,
      };
      setSessionInfo({ sessionId: session.id, mahallaId });
      await persist();
      setStatus('recording');
      setCoordinates([]);
      setDistance(0);
      setDuration(0);
      setPointCount(0);
      setHasUnsynced(false);

      let subscription: Location.LocationSubscription;
      try {
        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            distanceInterval: 2,
            timeInterval: 1000,
          },
          onFix,
        );
      } catch {
        // GPS kuzatuvi boshlanmadi — "yozilmoqda, 0 nuqta" holatida qolib ketmasin.
        journal.current = null;
        setSessionInfo(null);
        await AsyncStorage.removeItem(storageKey).catch(() => {});
        setStatus('idle');
        void ownerToken()
          .then((token) => finishSession(session.id, 0, 0, token))
          .catch(() => {});
        return { ok: false, error: 'gps' };
      }

      if (!active.current) { subscription.remove(); return { ok: false, error: 'session' }; }
      watcher.current = subscription;

      durationTimer.current = setInterval(() => {
        const j = journal.current;
        if (j) setDuration(Math.floor((Date.now() - j.startedAt) / 1000));
      }, 1000);
      flushTimer.current = setInterval(() => void flush(), FLUSH_EVERY_MS);
      return { ok: true };
    },
    [flush, onFix, persist, ownerToken, storageKey],
  );

  const start = useCallback(
    async (mahallaId: string): Promise<StartResult> => {
      // Tugallanmagan chizish (yoki tiklangan qoralama) bor — ustidan yozilsa
      // nuqtalari yo'qoladi va eski GPS kuzatuvchisi to'xtamay qoladi.
      if (journal.current || starting.current) {
        return { ok: false, error: 'busy' };
      }
      starting.current = true;
      try {
        return await startInner(mahallaId);
      } finally {
        starting.current = false;
      }
    },
    [startInner],
  );

  const discard = useCallback(async () => {
    if (watcher.current) {
      watcher.current.remove();
      watcher.current = null;
    }
    stopTimers();
    stopSettleTimer();
    const j = journal.current;
    journal.current = null;
    // Server sessiyasi ochiq qolmasin (saqlash yoki bekor qilishdan keyin ham):
    // qolgan nuqtalar va finish fonda, bir marta urinib ko'riladi.
    if (j && !j.finished) void syncAndFinish(j);
    setSessionInfo(null);
    await AsyncStorage.removeItem(storageKey);
    setStatus('idle');
    setCoordinates([]);
    setDistance(0);
    setDuration(0);
    setPointCount(0);
    setLastAccuracy(null);
    setHasUnsynced(false);
  }, [stopTimers, stopSettleTimer, syncAndFinish, storageKey]);

  const stopInner = useCallback(async () => {
    if (watcher.current) {
      watcher.current.remove();
      watcher.current = null;
    }
    stopTimers();
    const j = journal.current;
    if (!j || j.points.length < MIN_POINTS) {
      // Chiziq chiqmadi: ko'rib chiqadigan narsa yo'q. Qoralama qolsa, keyingi
      // chizish "avvalgisi tugallanmagan" deb bloklanardi va uni yopadigan tugma yo'q.
      await discard();
      return { empty: true };
    }
    j.endedAt = Date.now();
    await persist();
    // Chiziq telefonda saqlandi: ko'rib chiqish darhol ochiladi. Sekin internetda
    // tugma 20 soniyagacha "qotib" turmasin — qolgan nuqtalar va sessiyani yopish
    // fonda ketadi (bo'lmasa qayta urinadi).
    setStatus('finished');
    void (async () => {
      await flush();
      if (!(await settleDraft())) scheduleSettle();
    })().catch(() => scheduleSettle());
    return { empty: false };
  }, [flush, stopTimers, persist, settleDraft, scheduleSettle, discard]);

  const stop = useCallback(async () => {
    if (stopping.current) return { empty: false };
    stopping.current = true;
    try {
      return await stopInner();
    } finally {
      stopping.current = false;
    }
  }, [stopInner]);

  const toLineString = useCallback((): LngLat[] => {
    const j = journal.current;
    if (!j) return [];
    return j.points.map((p) => [p.lng, p.lat] as LngLat);
  }, []);

  // Recover an interrupted recording after an app restart/crash: load the journal
  // as a finished draft so the mapper can still save or discard it.
  useEffect(() => {
    active.current = true;
    (async () => {
      try {
        const raw = user ? await AsyncStorage.getItem(storageKey) : null;
        if (!raw || !active.current) return;
        const j = JSON.parse(raw) as Journal;
        if (!j?.points) return;
        journal.current = j;
        if (j.points.length < MIN_POINTS) {
          // Uzilib qolgan, lekin chizig'i yo'q yozuv: tiklanmaydi, server sessiyasi yopiladi.
          await discard();
          return;
        }
        setSessionInfo({ sessionId: j.sessionId, mahallaId: j.mahallaId });
        setCoordinates(payloadsToLatLng(j.points));
        setDistance(j.distanceMeters);
        setPointCount(j.points.length);
        const tail = j.points[j.points.length - 1];
        const end = j.endedAt ?? Date.parse(tail.recordedAt);
        setDuration(Number.isFinite(end) ? Math.max(0, Math.floor((end - j.startedAt) / 1000)) : 0);
        setStatus('finished');
        refreshUnsynced();
        // Ilova yozish paytida yopilgan bo'lsa: nuqtalar serverga yetmagan va
        // sessiya ochiq qolgan — endi yetkazamiz (bo'lmasa fonda qayta urinamiz).
        if (!j.finished && !(await settleDraft())) scheduleSettle();
      } catch {
        // ignore corrupt journal
      }
    })();
    return () => {
      active.current = false;
      if (watcher.current) watcher.current.remove();
      stopTimers();
      if (settleTimer.current) clearInterval(settleTimer.current);
      settleTimer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Chizish paytida ekran o'chmasin: qulflangan ekranda GPS kuzatuvi
  // to'xtab/siyraklashib, ko'cha chizig'i uzilib qolardi.
  useEffect(() => {
    if (status !== 'recording') return undefined;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [status]);

  const value = useMemo<RecorderState>(
    () => ({
      status,
      sessionId: sessionInfo?.sessionId ?? null,
      mahallaId: sessionInfo?.mahallaId ?? null,
      coordinates,
      distanceMeters,
      durationSeconds,
      pointCount,
      lastAccuracy,
      weakGps: lastAccuracy != null && lastAccuracy > WEAK_ACCURACY_M,
      online,
      syncing,
      hasUnsynced,
      start,
      stop,
      discard,
      toLineString,
    }),
    [
      status,
      sessionInfo,
      coordinates,
      distanceMeters,
      durationSeconds,
      pointCount,
      lastAccuracy,
      online,
      syncing,
      hasUnsynced,
      start,
      stop,
      discard,
      toLineString,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRecorder(): RecorderState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useRecorder must be used within RecordingProvider');
  return ctx;
}
