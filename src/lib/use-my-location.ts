import { useEffect, useState } from 'react';
import * as Location from 'expo-location';
import type { LatLng } from '@/api/mapping';

/** Haydovchi telefonining joylashuvi — faqat ekran ochiq paytida (foreground).
 *  Ruxsat berilmasa `null` qoladi; xarita mashina GPS'i bilan ishlayveradi. */
export function useMyLocation(enabled = true): { me: LatLng | null; denied: boolean } {
  const [me, setMe] = useState<LatLng | null>(null);
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!active) return;
        if (perm.status !== 'granted') {
          setDenied(true);
          return;
        }
        const s = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 5000 },
          (pos) => {
            if (active) setMe({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          },
        );
        if (!active) s.remove();
        else sub = s;
      } catch {
        // Lokatsiya ixtiyoriy.
      }
    })();
    return () => {
      active = false;
      sub?.remove();
      // Ekran fokusdan chiqsa eski nuqta saqlanmaydi: qaytganda "hududdasiz"
      // eski joylashuv bilan noto'g'ri aniqlanmasin — yangi fix kutiladi.
      setMe(null);
    };
  }, [enabled]);

  return { me, denied };
}
