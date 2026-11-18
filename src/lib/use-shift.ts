import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { driverKeys, fetchShiftToday, type ShiftStop } from '@/api/driver';
import { serverMessage } from '@/api/session';
import { useOfflineQueue } from './offline-queue';
import { quickPosition } from './quick-position';
import { t } from './i18n';
import { useServiceDate } from './service-date';
import { useOfflineCopy } from './offline-copy';

/** Bugungi smena + "bajarildi" belgisi — bosh sahifa va mahalla xaritasi uchun
 *  umumiy. Navbatdagi (hali yuborilmagan) mark/undo amallari SERVER ma'lumoti
 *  USTIGA qo'yiladi, shuning uchun oflayn belgi refetch'da orqaga qaytmaydi. */
export function useShift(plate: string, opts?: { refetchInterval?: number }) {
  const qc = useQueryClient();
  const date = useServiceDate();
  const { enqueueWithError, actions } = useOfflineQueue();
  const busy = useRef(new Set<string>());
  const [sending, setSending] = useState(new Set<string>());

  const query = useQuery({
    queryKey: driverKeys.shift(plate, date),
    queryFn: () => fetchShiftToday(plate, date),
    enabled: !!plate,
    refetchInterval: opts?.refetchInterval ?? 30000,
  });
  // Internetsiz ochilganda bugungi ro'yxat oxirgi ma'lum holatda ko'rinadi.
  useOfflineCopy(driverKeys.shift(plate, date), plate ? `shift:${plate}:${date}` : null, query.data, query.dataUpdatedAt);

  const pendingDone = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const a of actions) {
      if (a.plate !== plate || (a.kind !== 'completion.mark' && a.kind !== 'completion.undo')) continue;
      if (a.payload.date !== date) continue;
      const id = a.payload.mahallaServiceId;
      if (!id) continue;
      if (a.kind === 'completion.mark') map.set(id, true);
      else if (a.kind === 'completion.undo') map.set(id, false);
    }
    return map;
  }, [actions, plate, date]);

  const stops: ShiftStop[] = useMemo(
    () =>
      (query.data?.stops ?? []).map((s) =>
        pendingDone.has(s.mahallaServiceId)
          ? { ...s, done: pendingDone.get(s.mahallaServiceId)! }
          : s,
      ),
    [query.data?.stops, pendingDone],
  );

  const doneCount = stops.filter((s) => s.done).length;
  const totalCount = stops.length;

  // toggle barqaror bo'lsin (StopRow memo'si har renderda buzilmasin);
  // query.data structural sharing tufayli faqat haqiqiy o'zgarishda yangilanadi.
  const shiftData = query.data;

  /** Belgilash/bekor qilish. `force` berilsa o'sha holatga o'tkazadi.
   *  Server rad etsa (masalan haydovchi mahallada emas) — sababi matn bo'lib
   *  qaytadi, aks holda null. */
  const toggle = useCallback(async (stop: ShiftStop, force?: boolean): Promise<string | null> => {
    const data = shiftData;
    if (!data || busy.current.has(stop.mahallaServiceId)) return null;
    const nextDone = force ?? !stop.done;
    if (nextDone === stop.done) return null;
    busy.current.add(stop.mahallaServiceId);
    setSending(new Set(busy.current));
    try {
      // "Bajarildi" faqat joyida qo'yiladi: server telefon joylashuvini mahalla
      // chegarasi bilan solishtiradi. Nuqta bosilgan paytda olinadi — oflayn
      // navbatdan keyinroq yuborilsa ham o'sha joy tekshiriladi.
      const at = nextDone ? await quickPosition() : null;
      const { result, error } = await enqueueWithError({
        kind: nextDone ? 'completion.mark' : 'completion.undo',
        plate,
        payload: {
          plate,
          date: data.date,
          mahallaServiceId: stop.mahallaServiceId,
          mahallaId: stop.mahallaId ?? undefined,
          mahallaName: stop.mahallaName,
          tuman: stop.tuman ?? undefined,
          ...(at ? { lat: at.lat, lng: at.lng } : {}),
        },
      });
      // Doimiy xato (masalan ruxsat yo'q): navbatga tushmaydi — server haqiqati
      // bilan qayta yuklaymiz (yolg'on "bajarildi" qolmaydi).
      if (result === 'failed') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        qc.invalidateQueries({ queryKey: driverKeys.shift(plate, date) });
        return serverMessage(error) ?? t.saveFailed;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      return null;
    } finally {
      busy.current.delete(stop.mahallaServiceId);
      setSending(new Set(busy.current));
    }
  }, [shiftData, enqueueWithError, plate, qc, date]);

  return {
    ...query,
    date,
    stops,
    doneCount,
    totalCount,
    remainingCount: totalCount - doneCount,
    nextStop: stops.find((s) => !s.done) ?? null,
    sending,
    toggle,
  };
}

const MONTHS_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];

/** "2026-09-24" → "24 Sen" (Toshkent sanasi, backend `date` maydonidan). */
export function shortDate(iso: string | undefined): string {
  if (!iso) return '';
  const [, m, d] = iso.split('-').map(Number);
  if (!m || !d) return iso;
  return `${d} ${MONTHS_SHORT[m - 1] ?? ''}`;
}
