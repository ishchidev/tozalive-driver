import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { driverKeys, fetchDriverMe, type DriverMe, type DriverVehicle } from '@/api/driver';
import { useAuth } from './auth';

const STORAGE_KEY = 'driver_selected_vehicle_v1';
// Oxirgi /driver/me javobi — ilova oflayn ochilganda ham cheklov saqlanadi.
const ME_KEY = 'driver_me_v1';

interface SelectedVehicleState {
  ready: boolean;
  vehicle: DriverVehicle | null;
  /** Akkaunt bitta mashinaga biriktirilgan — tanlash/almashtirish yo'q. */
  locked: boolean;
  /** Akkaunt doirasi (biriktirilgan mashina bor-yo'qligi) noma'lum: /driver/me
   *  javob bermadi va saqlangan nusxa yo'q. Mashina tanlash ko'rsatilmaydi. */
  scopeUnknown: boolean;
  /** Haydovchi profili (ism, telefon) — /driver/me dan. */
  profile: { fullName: string | null; phone: string | null } | null;
  /** /driver/me ni qayta so'rash (mas. admin hozirgina mashina biriktirdi). */
  retry: () => void;
  select: (v: DriverVehicle) => Promise<void>;
  clear: () => Promise<void>;
}

const Ctx = createContext<SelectedVehicleState | undefined>(undefined);

/** Haydovchining mashinasi. Admin akkauntga mashina biriktirgan bo'lsa
 *  (`/driver/me` → locked) — FAQAT o'sha mashina, tanlash imkoni yo'q. Aks holda
 *  (dispetcher/admin) tanlangan mashina qurilmada saqlanadi — ilova qayta
 *  ochilganda smena avtomatik shu mashina bo'yicha yuklanadi. */
export function SelectedVehicleProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const storageKey = `${STORAGE_KEY}:${user?.id ?? 'signed-out'}`;
  const [storageReady, setStorageReady] = useState(false);
  const [stored, setStored] = useState<DriverVehicle | null>(null);
  const [cachedMe, setCachedMe] = useState<DriverMe | null>(null);
  const meKey = `${ME_KEY}:${user?.id ?? 'signed-out'}`;

  const me = useQuery({
    queryKey: [...driverKeys.me, user?.id ?? ''],
    queryFn: fetchDriverMe,
    enabled: !!user?.canDrive,
    staleTime: 60_000,
    // Javob kelmagan bo'lsa (internet yo'q) o'zi qayta urinadi — haydovchi
    // ilovani yopib-ochishi shart emas.
    refetchInterval: (query) => (query.state.status === 'error' ? 5000 : false),
  });

  useEffect(() => {
    (async () => {
      try {
        const [raw, rawMe] = user
          ? await Promise.all([AsyncStorage.getItem(storageKey), AsyncStorage.getItem(meKey)])
          : [null, null];
        if (raw) setStored(JSON.parse(raw) as DriverVehicle);
        if (rawMe) setCachedMe(JSON.parse(rawMe) as DriverMe);
      } catch {
        // corrupt / unavailable storage — start unselected.
      } finally {
        setStorageReady(true);
      }
    })();
  }, [storageKey, meKey, user]);

  // Server javobini keyingi oflayn start uchun saqlaymiz (state `me.data`dan olinadi).
  useEffect(() => {
    if (!me.data) return;
    AsyncStorage.setItem(meKey, JSON.stringify(me.data)).catch(() => {});
  }, [me.data, meKey]);

  // Server javobi bo'lmasa (oflayn) — oxirgi ma'lum doira.
  const scope = me.data ?? cachedMe;
  // `haydovchi` roli doim bitta mashinaga biriktirilgan — server javobisiz ham ma'lum.
  const locked = scope?.locked ?? user?.role === 'haydovchi';
  const scopeUnknown = !!user?.canDrive && !scope && me.isError;

  const select = useCallback(async (v: DriverVehicle) => {
    if (locked) return;
    setStored(v);
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(v));
    } catch {
      // best-effort persistence.
    }
  }, [storageKey, locked]);

  const clear = useCallback(async () => {
    if (locked) return;
    setStored(null);
    try {
      await AsyncStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey, locked]);

  const retry = useCallback(() => void me.refetch(), [me]);

  const value = useMemo<SelectedVehicleState>(() => {
    // Kesh bor bo'lsa server javobini kutmaymiz (oflayn start tez ochiladi).
    const meSettled = !user?.canDrive || me.isSuccess || me.isError || !!cachedMe;
    return {
      ready: storageReady && meSettled,
      vehicle: locked ? scope?.vehicle ?? null : scopeUnknown ? null : stored,
      locked,
      scopeUnknown,
      profile: scope?.driver ?? null,
      retry,
      select,
      clear,
    };
  }, [user?.canDrive, me.isSuccess, me.isError, cachedMe, scope, storageReady, locked, scopeUnknown, stored, retry, select, clear]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSelectedVehicle(): SelectedVehicleState {
  const ctx = useContext(Ctx);
  if (!ctx) {
    throw new Error('useSelectedVehicle must be used within SelectedVehicleProvider');
  }
  return ctx;
}
