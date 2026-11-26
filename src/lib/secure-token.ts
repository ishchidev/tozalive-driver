import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Token storage: expo-secure-store on native (Keychain/Keystore), with an
// AsyncStorage fallback on web (SecureStore is unavailable there). Mirrors the
// citizen app's secure-token pattern.
const KEY = 'tozalive_driver_access_token';
const REFRESH_KEY = 'tozalive_driver_refresh_token';

const isWeb = Platform.OS === 'web';

async function read(key: string): Promise<string | null> {
  try {
    if (isWeb) return await AsyncStorage.getItem(key);
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

/** Xato bo'lsa `undefined` (masalan, telefon qayta yuklangach hali qulfdan ochilmagan
 *  Keychain) — "token yo'q" (`null`) bilan adashtirilmasin. */
async function readStrict(key: string): Promise<string | null | undefined> {
  try {
    if (isWeb) return await AsyncStorage.getItem(key);
    return await SecureStore.getItemAsync(key);
  } catch {
    return undefined;
  }
}

async function write(key: string, value: string): Promise<void> {
  if (isWeb) {
    await AsyncStorage.setItem(key, value);
    return;
  }
  // iOS: ekran qulflangan paytda fon GPS yuborilishi uchun (birinchi ochilishdan keyin).
  await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
}

async function remove(key: string): Promise<void> {
  try {
    if (isWeb) await AsyncStorage.removeItem(key);
    else await SecureStore.deleteItemAsync(key);
  } catch {
    // ignore
  }
}

export const getToken = (): Promise<string | null> => read(KEY);
export const setToken = (token: string): Promise<void> => write(KEY, token);

/** 30 kunlik refresh token — access token (1 kun) tugaganda qayta kirishsiz yangilash uchun. */
export const getRefreshToken = (): Promise<string | null> => read(REFRESH_KEY);
export const setRefreshToken = (token: string): Promise<void> => write(REFRESH_KEY, token);

/** Hisob telefonda bormi: `no` — ikkala token ham aniq yo'q (chiqarilgan);
 *  `unknown` — xotirani o'qib bo'lmadi, shuning uchun hech narsa to'xtatilmaydi. */
export async function sessionPresence(): Promise<'yes' | 'no' | 'unknown'> {
  const [access, refresh] = await Promise.all([readStrict(KEY), readStrict(REFRESH_KEY)]);
  if (access || refresh) return 'yes';
  if (access === undefined || refresh === undefined) return 'unknown';
  return 'no';
}

/** Sessiyani to'liq o'chiradi: access va refresh token birga. */
export async function clearToken(): Promise<void> {
  await Promise.all([remove(KEY), remove(REFRESH_KEY)]);
}
