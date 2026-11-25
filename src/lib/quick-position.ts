import * as Location from 'expo-location';
import { locationPermission } from '@/lib/location-permission';

/** Oxirgi ma'lum joylashuv shu yoshdan eski bo'lmasa — darhol ishlatiladi. */
const FRESH_MS = 2 * 60_000;
/** GPS shuncha kutiladi; topilmasa joylashuvsiz davom etiladi. */
const WAIT_MS = 8_000;

/**
 * Xabarga biriktirish uchun joylashuv — hech qachon cheksiz kutmaydi.
 * `getCurrentPositionAsync` yopiq joyda / GPS o'chiq bo'lsa daqiqalab osilib
 * qoladi; haydovchi "Yuborish"ni bosib aylanayotgan tugmani ko'rib qolmasin.
 * Ruxsat yo'q, GPS topilmadi yoki vaqt tugadi → null.
 */
export async function quickPosition(): Promise<{ lat: number; lng: number } | null> {
  try {
    const perm = await locationPermission();
    if (perm.status !== 'granted') return null;

    const last = await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS }).catch(() => null);
    if (last) return { lat: last.coords.latitude, lng: last.coords.longitude };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), WAIT_MS);
    });
    const pos = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
      timeout,
    ]);
    if (timer) clearTimeout(timer);
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null;
  } catch {
    return null;
  }
}
