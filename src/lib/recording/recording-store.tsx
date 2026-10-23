import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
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
import { evaluateFix, toPayload, WEAK_ACCURACY_M, type RawFix } from './gps';
import { useAuth, userFromToken } from '../auth';
import { getToken } from '../secure-token';

const JOURNAL_KEY = 'driver_active_session_v1';
const BATCH_MAX = 200; // points per HTTP batch
const FLUSH_EVERY_MS = 5000; // periodic sync cadence

export type RecordingStatus = 'idle' | 'recording' | 'finished';

interface Journal {
  sessionId: string;
  mahallaId: string;
  startedAt: number;
  seq: number;
  points: GpsPointPayload[];
  syncedSeq: number;
  distanceMeters: number;
}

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
  start: (mahallaId: string) => Promise<{ ok: boolean; error?: string }>;
  stop: () => Promise<void>;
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
    if (!active.current || !token || !user?.canRecord || userFromToken(token)?.id !== user.id) throw new Error('Session changed');
    return token;
  }, [user]);
  const journal = useRef<Journal | null>(null);
  const watcher = useRef<Location.LocationSubscription | null>(null);
  const flushTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const durationTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const flushing = useRef(false);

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

  const flush = useCallback(async () => {
    const j = journal.current;
    if (!j || flushing.current) return;
    const pending = j.points.filter((p) => p.seq > j.syncedSeq);
    if (pending.length === 0) return;
    flushing.current = true;
    setSyncing(true);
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
      flushing.current = false;
      setSyncing(false);
      refreshUnsynced();
    }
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
      const last =
        j.points.length > 0
          ? {
              latitude: j.points[j.points.length - 1].lat,
              longitude: j.points[j.points.length - 1].lng,
            }
          : null;
      const verdict = evaluateFix(raw, last);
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

  const stopTimers = useCallback(() => {
    if (flushTimer.current) clearInterval(flushTimer.current);
    if (durationTimer.current) clearInterval(durationTimer.current);
    flushTimer.current = null;
    durationTimer.current = null;
  }, []);

  const start = useCallback(
    async (mahallaId: string) => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        return { ok: false, error: 'GPS ruxsati berilmadi' };
      }
      let session;
      try {
        session = await startSession(mahallaId, await ownerToken());
        if (!active.current) return { ok: false, error: 'Session changed' };
      } catch {
        return { ok: false, error: 'Sessiya ochilmadi (server bilan aloqa yo‘q)' };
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

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          distanceInterval: 2,
          timeInterval: 1000,
        },
        onFix,
      );

      if (!active.current) { subscription.remove(); return { ok: false, error: 'Session changed' }; }
      watcher.current = subscription;

      durationTimer.current = setInterval(() => {
        const j = journal.current;
        if (j) setDuration(Math.floor((Date.now() - j.startedAt) / 1000));
      }, 1000);
      flushTimer.current = setInterval(() => void flush(), FLUSH_EVERY_MS);
      return { ok: true };
    },
    [flush, onFix, persist, ownerToken],
  );

  const stop = useCallback(async () => {
    if (watcher.current) {
      watcher.current.remove();
      watcher.current = null;
    }
    stopTimers();
    const j = journal.current;
    if (j) {
      await flush();
      try {
        await finishSession(j.sessionId, j.distanceMeters, Math.floor((Date.now() - j.startedAt) / 1000), await ownerToken());
      } catch {
        setOnline(false);
      }
    }
    setStatus('finished');
  }, [flush, stopTimers, ownerToken]);

  const discard = useCallback(async () => {
    if (watcher.current) {
      watcher.current.remove();
      watcher.current = null;
    }
    stopTimers();
    journal.current = null;
    setSessionInfo(null);
    await AsyncStorage.removeItem(storageKey);
    setStatus('idle');
    setCoordinates([]);
    setDistance(0);
    setDuration(0);
    setPointCount(0);
    setLastAccuracy(null);
    setHasUnsynced(false);
  }, [stopTimers, storageKey]);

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
        if (!j?.points?.length) return;
        journal.current = j;
        setSessionInfo({ sessionId: j.sessionId, mahallaId: j.mahallaId });
        setCoordinates(payloadsToLatLng(j.points));
        setDistance(j.distanceMeters);
        setPointCount(j.points.length);
        setDuration(Math.floor((Date.now() - j.startedAt) / 1000));
        setStatus('finished');
        refreshUnsynced();
      } catch {
        // ignore corrupt journal
      }
    })();
    return () => {
      active.current = false;
      if (watcher.current) watcher.current.remove();
      stopTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
