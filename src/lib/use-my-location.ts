import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import type { LatLng } from '@/api/mapping';
import { locationPermission } from '@/lib/location-permission';

/** Joylashuv nega kelmayapti: ruxsat berilmagan yoki telefonda GPS o'chiq. */
export type LocationBlock = 'permission' | 'off';

/** Harakat: tezlik (m/s) va aniqlik (m); telefon bermasa null. */
export interface Motion {
  speed: number | null;
  accuracy: number | null;
  at: number;
}

/** Haydovchi telefonining joylashuvi — faqat ekran ochiq paytida (foreground).
 *  Ruxsat berilmasa `me` null qoladi; `blocked` sababini, `fix` esa uni
 *  tuzatish yo'lini (ruxsat so'rash / sozlamalarni ochish) beradi. */
export function useMyLocation(
  enabled = true,
  /** Yo'l ko'rsatish: har soniyada, eng aniq rejimda (batareya ko'proq ketadi). */
  fast = false,
): {
  me: LatLng | null;
  motion: Motion | null;
  blocked: LocationBlock | null;
  fix: () => void;
} {
  const [me, setMe] = useState<LatLng | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  const [blocked, setBlocked] = useState<LocationBlock | null>(null);
  /** Oshirilsa — ruxsat va GPS qayta tekshiriladi. */
  const [attempt, setAttempt] = useState(0);
  const canAskAgain = useRef(true);
  /** Ruxsat oynasi: birinchi marta va tugma bosilganda; ilovaga qaytganda faqat tekshiriladi. */
  const ask = useRef(true);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        const askNow = ask.current;
        ask.current = false;
        const perm = await locationPermission(askNow);
        if (!active) return;
        canAskAgain.current = perm.canAskAgain;
        if (perm.status !== 'granted') {
          setBlocked('permission');
          return;
        }
        if (!(await Location.hasServicesEnabledAsync())) {
          if (active) setBlocked('off');
          return;
        }
        if (!active) return;
        setBlocked(null);
        const s = await Location.watchPositionAsync(
          fast
            ? { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3, timeInterval: 1000 }
            : { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 5000 },
          (pos) => {
            if (!active) return;
            const { speed, accuracy } = pos.coords;
            setMe({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
            setMotion({
              speed: speed != null && speed >= 0 && speed < 70 ? speed : null,
              accuracy: accuracy != null && accuracy >= 0 ? accuracy : null,
              at: pos.timestamp || Date.now(),
            });
          },
        );
        if (!active) s.remove();
        else sub = s;
      } catch {
        // Joylashuv kelmasa ekran "aniqlanmoqda" holatida qoladi.
      }
    })();
    return () => {
      active = false;
      sub?.remove();
      // Ekran fokusdan chiqsa eski nuqta saqlanmaydi: qaytganda "hududdasiz"
      // eski joylashuv bilan noto'g'ri aniqlanmasin — yangi fix kutiladi.
      setMe(null);
      setMotion(null);
    };
  }, [enabled, attempt, fast]);

  // Sozlamalardan qaytganda o'zi qayta tekshiradi — haydovchi hech narsa bosmaydi.
  useEffect(() => {
    if (!enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && blocked) setAttempt((n) => n + 1);
    });
    return () => sub.remove();
  }, [enabled, blocked]);

  const fix = useCallback(() => {
    void (async () => {
      try {
        if (blocked === 'off' && Platform.OS === 'android') {
          // Tizim oynasi: "Joylashuvni yoqish" — sozlamalarga kirmasdan.
          await Location.enableNetworkProviderAsync();
        } else if (blocked === 'permission' && !canAskAgain.current) {
          // Android endi so'ramaydi — faqat ilova sozlamalaridan beriladi.
          await Linking.openSettings();
          return;
        }
      } catch {
        // Rad etildi — holat o'zgarmaydi, tugma joyida qoladi.
      }
      ask.current = true;
      setAttempt((n) => n + 1);
    })();
  }, [blocked]);

  return { me, motion, blocked, fix };
}
