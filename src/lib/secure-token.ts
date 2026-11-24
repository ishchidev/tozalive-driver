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

/** Sessiyani to'liq o'chiradi: access va refresh token birga. */
export async function clearToken(): Promise<void> {
  await Promise.all([remove(KEY), remove(REFRESH_KEY)]);
}
