import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * "Pastga tortib yangilash" holati — faqat foydalanuvchi o'zi tortganda.
 *
 * `refreshing={isRefetching}` ishlatilmaydi: u fondagi har bir avtomatik
 * so'rovda (refetchInterval, ekranga qaytish) ham `true` bo'ladi va iOS'da
 * spinner chiqib, butun kontent pastga surilib qolardi (tepada bo'sh joy).
 */
export function usePullRefresh(refresh: () => Promise<unknown> | unknown) {
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // xato ekranning o'zida ko'rsatiladi
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  }, [refresh]);

  return { refreshing, onRefresh };
}
