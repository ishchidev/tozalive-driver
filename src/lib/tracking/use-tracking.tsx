import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import * as Location from 'expo-location';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useActiveSession } from '@/lib/use-session';
import type { LocationBlock } from '@/lib/use-my-location';
import { flushTrackSoon, getTrackSnapshot, isRejectedOwner, startTracking, stopTracking, subscribeTrack, type TrackSnapshot } from './tracker';
import { locationPermission } from '@/lib/location-permission';
import { quickPosition } from '@/lib/quick-position';
import { getWorkday, shiftOwner, subscribeWorkday, workday } from './workday';
import type { LocalShift, ShiftState } from './shift-store';

interface TrackingState extends TrackSnapshot {
  /** Shu telefonda boshlangan ish kuni (yo'q bo'lsa null). */
  shift: LocalShift | null;
  /** Ish kuni o'zi tugadi — sababi (haydovchi yopguncha ko'rinadi). */
  shiftNotice: ShiftState['notice'];
  /** Ish kuni ma'lumoti diskdan o'qildi. */
  shiftReady: boolean;
  beginShift: () => Promise<void>;
  endShift: () => Promise<void>;
  /** Joylashuv yozilmayapti: sababi. */
  blocked: LocationBlock | null;
  /** Sababni tuzatish: ruxsat so'rash / GPS'ni yoqish / sozlamalarni ochish. */
  fix: () => void;
}

const Ctx = createContext<TrackingState | null>(null);
const RECHECK_MS = 20_000;

/** Android 13+: doimiy "ish davom etmoqda" bildirishnomasi ko'rinishi uchun. Rad
 *  etilsa ham kuzatuv ishlaydi — faqat bildirishnoma ko'rinmaydi. */
async function askNotifications() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
}

/**
 * Ish kuni davomida (yoki smenasiz ish sessiyasida) telefonni GPS treker qiladi.
 * Haydovchi kunda bir marta "Ish kunini boshlash"ni bosadi, qolgani o'zi. Ruxsat
 * yo'q bo'lsa so'raydi; keyin rad etilsa yoki GPS o'chirilsa `blocked` + `fix` beradi.
 */
export function TrackingProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { vehicle } = useSelectedVehicle();
  const active = useActiveSession(vehicle?.plate ?? '');
  const snap = useSyncExternalStore(subscribeTrack, getTrackSnapshot, getTrackSnapshot);
  const [blocked, setBlocked] = useState<LocationBlock | null>(null);
  const blockedRef = useRef(blocked);
  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);
  const [canAsk, setCanAsk] = useState(true);
  const [attempt, setAttempt] = useState(0);
  /** Ruxsat oynasi shu ish uchun ko'rsatilgan: ilovaga qaytganda qayta so'ralmaydi. */
  const askedFor = useRef<string | null>(null);

  const session = active.session;
  const day = useSyncExternalStore(subscribeWorkday, getWorkday, getWorkday);
  useEffect(() => {
    // Kechagi unutilgan kun bugun davom etmasin.
    void workday.expire();
  }, []);
  // Telefonda boshqa hisobning ish kuni qolgan bo'lsa — bu hisob uniki bo'lib yozmaydi.
  const shift = day.current && user && day.current.userId === user.id && user.canDriveEdit ? day.current : null;
  // Ish kuni ochiq bo'lsa butun kun bitta oqim: mahalla ichidagisini server ajratadi.
  const sessionId = shift
    ? shiftOwner(shift.id)
    : session?.status === 'active' && user?.canDriveEdit ? session.id : null;
  // `data === null` — server "faol sessiya yo'q" dedi; undefined — hali noma'lum
  // (oflayn ochilish): noma'lum paytda ishlayotgan kuzatuv to'xtatilmaydi.
  const known = active.data !== undefined && day.ready;

  useEffect(() => {
    if (!sessionId) {
      askedFor.current = null;
      if (known) void stopTracking();
      return;
    }
    let alive = true;
    (async () => {
      try {
        const ask = askedFor.current !== sessionId;
        askedFor.current = sessionId;
        const perm = await locationPermission(ask);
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
        // Faqat shu ega rad etilgan bo'lsa to'xtaymiz: avvalgi sessiya rad etilgani
        // yangi ish kunini (yoki boshqa sessiyani) yozishni to'sib qo'ymasin.
        if (!isRejectedOwner(sessionId)) await startTracking(sessionId);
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
      void workday.expire();
      void workday.sync();
      flushTrackSoon();
      void (async () => {
        try {
          const [perm, on] = await Promise.all([
            Location.getForegroundPermissionsAsync(),
            Location.hasServicesEnabledAsync(),
          ]);
          const next: LocationBlock | null = perm.status !== 'granted' ? 'permission' : on ? null : 'off';
          // Ruxsat qaytdi yoki fon xizmati hali boshlanmagan — qayta urinamiz.
          // (Updater ichida boshqa setState chaqirilmaydi: React uni ikki marta ishga tushirishi mumkin.)
          const cur = blockedRef.current;
          if ((cur && !next) || (!next && getTrackSnapshot().mode === 'foreground')) setAttempt((n) => n + 1);
          setBlocked(next);
        } catch {
          // Tekshirib bo'lmadi — holat o'zgarmaydi.
        }
      })();
    }, RECHECK_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void workday.expire();
        void workday.sync();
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
      askedFor.current = null;
      setAttempt((n) => n + 1);
    })();
  }, [blocked, canAsk]);

  // Tugagan ish kuni hali yuborilmagan bo'lsa (internet yo'q edi) — tarmoq qaytganda yuboriladi.
  const unsent = day.ended.length > 0;
  useEffect(() => {
    if (!unsent || sessionId) return;
    const id = setInterval(() => {
      flushTrackSoon();
      void workday.sync();
    }, RECHECK_MS);
    return () => clearInterval(id);
  }, [unsent, sessionId]);

  const userId = user?.id ?? null;
  const plate = vehicle?.plate ?? null;
  const beginShift = useCallback(async () => {
    if (!userId || !plate) return;
    await askNotifications();
    // Joylashuvni kutib qolmaymiz (bino ichida GPS sekin) — kuzatuvning o'zi ruxsat so'raydi.
    const at = await quickPosition();
    await workday.begin(userId, plate, at);
  }, [userId, plate]);
  const endShift = useCallback(() => workday.end(), []);

  const value = useMemo<TrackingState>(
    () => ({
      ...snap, blocked: sessionId ? blocked : null, fix,
      shift, shiftNotice: day.notice, shiftReady: day.ready, beginShift, endShift,
    }),
    [snap, sessionId, blocked, fix, shift, day.notice, day.ready, beginShift, endShift],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTracking(): TrackingState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTracking must be used within TrackingProvider');
  return ctx;
}
