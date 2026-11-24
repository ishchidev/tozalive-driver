import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useActiveSession } from '@/lib/use-session';
import type { LocationBlock } from '@/lib/use-my-location';
import { flushTrackSoon, getTrackSnapshot, startTracking, stopTracking, subscribeTrack, type TrackSnapshot } from './tracker';

interface TrackingState extends TrackSnapshot {
  /** Joylashuv yozilmayapti: sababi. */
  blocked: LocationBlock | null;
  /** Sababni tuzatish: ruxsat so'rash / GPS'ni yoqish / sozlamalarni ochish. */
  fix: () => void;
}

const Ctx = createContext<TrackingState | null>(null);
const RECHECK_MS = 20_000;

/**
 * Faol ish sessiyasi bor paytda telefonni GPS treker qiladi. Haydovchi hech narsa
 * bosmaydi: ish boshlandi — yozadi, ish tugadi — to'xtaydi. Ruxsat yo'q bo'lsa
 * so'raydi; keyin rad etilsa yoki GPS o'chirilsa `blocked` + `fix` beradi.
 */
export function TrackingProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { vehicle } = useSelectedVehicle();
  const active = useActiveSession(vehicle?.plate ?? '');
  const snap = useSyncExternalStore(subscribeTrack, getTrackSnapshot, getTrackSnapshot);
  const [blocked, setBlocked] = useState<LocationBlock | null>(null);
  const [canAsk, setCanAsk] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const session = active.session;
  const sessionId = session?.status === 'active' && user?.canDriveEdit ? session.id : null;
  // `data === null` — server "faol sessiya yo'q" dedi; undefined — hali noma'lum
  // (oflayn ochilish): noma'lum paytda ishlayotgan kuzatuv to'xtatilmaydi.
  const known = active.data !== undefined;

  useEffect(() => {
    if (!sessionId) {
      if (known) void stopTracking();
      return;
    }
    let alive = true;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!alive) return;
        setCanAsk(perm.canAskAgain);
        if (perm.status !== 'granted') {
          setBlocked('permission');
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (alive) setBlocked('off');
          return;
        }
        if (!alive) return;
        setBlocked(null);
        if (!getTrackSnapshot().rejected) await startTracking(sessionId);
      } catch {
        // Keyingi tekshiruvda qayta urinadi.
      }
    })();
    return () => {
      alive = false;
    };
  }, [sessionId, known, attempt]);

  // GPS ish paytida o'chirilsa / ruxsat olib qo'yilsa — tez bilib, haydovchiga aytamiz.
  useEffect(() => {
    if (!sessionId) return;
    const id = setInterval(() => {
      flushTrackSoon();
      void (async () => {
        try {
          const [perm, on] = await Promise.all([
            Location.getForegroundPermissionsAsync(),
            Location.hasServicesEnabledAsync(),
          ]);
          const next: LocationBlock | null = perm.status !== 'granted' ? 'permission' : on ? null : 'off';
          setBlocked((cur) => {
            if (cur && !next) setAttempt((n) => n + 1);
            return next;
          });
        } catch {
          // Tekshirib bo'lmadi — holat o'zgarmaydi.
        }
      })();
    }, RECHECK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        flushTrackSoon();
        setAttempt((n) => n + 1);
      }
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [sessionId]);

  const fix = useCallback(() => {
    void (async () => {
      try {
        if (blocked === 'off' && Platform.OS === 'android') await Location.enableNetworkProviderAsync();
        else if (blocked === 'permission' && !canAsk) {
          await Linking.openSettings();
          return;
        }
      } catch {
        // Rad etildi — tugma joyida qoladi.
      }
      setAttempt((n) => n + 1);
    })();
  }, [blocked, canAsk]);

  const value = useMemo<TrackingState>(
    () => ({ ...snap, blocked: sessionId ? blocked : null, fix }),
    [snap, sessionId, blocked, fix],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTracking(): TrackingState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTracking must be used within TrackingProvider');
  return ctx;
}
