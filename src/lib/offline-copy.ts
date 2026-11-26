import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { serviceDate } from './queue-store';

const PREFIX = 'driver_copy_v1:';

/** Nusxa faqat o'sha xizmat kuni (Toshkent) ichida yaroqli — kechagi sessiya
 *  yoki smena bugun "joriy" bo'lib ko'rinmasin. */
export function isFreshCopy(savedAt: number, now = Date.now()): boolean {
  return Number.isFinite(savedAt) && savedAt <= now && serviceDate(new Date(savedAt)) === serviceDate(new Date(now));
}

let pruned: Promise<void> | null = null;
/** Eski kunlarning nusxalari (har kun yangi kalit: `shift:<raqam>:<sana>`) o'chiriladi.
 *  Aks holda ular yig'ilib, Android'ning 6 MB omborini to'ldirib, GPS nuqtalari
 *  va navbatdagi amallarni yozib bo'lmay qolardi. Ilova ochilganda bir marta. */
export function pruneStaleCopies(now = Date.now()): Promise<void> {
  pruned ??= (async () => {
    try {
      const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
      if (!keys.length) return;
      const stale: string[] = [];
      for (const [key, raw] of await AsyncStorage.multiGet(keys)) {
        let at: unknown;
        try {
          at = raw ? (JSON.parse(raw) as { at?: unknown }).at : undefined;
        } catch {
          at = undefined;
        }
        if (typeof at !== 'number' || !isFreshCopy(at, now)) stale.push(key);
      }
      if (stale.length) await AsyncStorage.multiRemove(stale);
    } catch {
      // Ombor ochilmadi — keyingi ochilishda qayta urinadi.
      pruned = null;
    }
  })();
  return pruned;
}

/**
 * So'rov javobining telefondagi nusxasi. Ilova internetsiz qayta ochilganda
 * (so'rovlar keshi xotirada, yopilganda yo'qoladi) oxirgi ma'lum holat
 * ko'rsatiladi; internet qaytgach oddiy so'rov uni yangilaydi.
 *
 * `name` — telefon ichidagi kalit (null bo'lsa ishlamaydi). Nusxa keshga asl
 * vaqti bilan qo'yiladi, shuning uchun eskirgan hisoblanadi va so'rov baribir
 * yuboriladi.
 */
export function useOfflineCopy<T>(queryKey: QueryKey, name: string | null, data: T | undefined, updatedAt: number): void {
  const qc = useQueryClient();
  const hash = JSON.stringify(queryKey);

  useEffect(() => {
    if (!name) return;
    let active = true;
    void (async () => {
      try {
        await pruneStaleCopies();
        const raw = await AsyncStorage.getItem(PREFIX + name);
        if (!raw || !active) return;
        const saved = JSON.parse(raw) as { at?: unknown; data?: T };
        if (typeof saved.at !== 'number' || !('data' in saved) || !isFreshCopy(saved.at)) return;
        const key = JSON.parse(hash) as QueryKey;
        // Server javobi allaqachon kelgan bo'lsa — u ustun.
        if (qc.getQueryData(key) === undefined) qc.setQueryData(key, saved.data, { updatedAt: saved.at });
      } catch {
        // Buzilgan nusxa — e'tiborsiz.
      }
    })();
    return () => {
      active = false;
    };
  }, [name, hash, qc]);

  useEffect(() => {
    if (!name || data === undefined || !updatedAt) return;
    AsyncStorage.setItem(PREFIX + name, JSON.stringify({ at: updatedAt, data })).catch(() => {});
  }, [name, data, updatedAt]);
}
