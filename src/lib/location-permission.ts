import * as Location from 'expo-location';

/**
 * Joylashuv ruxsati — avval tekshiriladi, faqat kerak bo'lsa so'raladi.
 * Android'da `request…` ruxsat berilgan bo'lsa ham tizim oynasini ochib-yopadi:
 * ilova bir lahza "orqaga" o'tadi, AppState `active` qaytadi. Qaytishda yana
 * so'ralsa — cheksiz aylanish, fon xizmati esa hech qachon boshlanmaydi.
 * `ask = false` — faqat tekshiradi (ilovaga qaytganda).
 */
export async function locationPermission(ask = true): Promise<Location.LocationPermissionResponse> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.status === 'granted' || !ask || !current.canAskAgain) return current;
  return Location.requestForegroundPermissionsAsync();
}
