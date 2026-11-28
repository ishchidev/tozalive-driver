import { create, AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { baseLang, getAppearance } from './appearance';
import { tokenExpiresAt } from './auth-token';
import { setClockOffset } from './queue-store';
import { clearToken, getRefreshToken, getToken, setToken } from './secure-token';

/**
 * Resolve the gateway base URL (…/api/v1).
 * Order:
 *  1. EXPO_PUBLIC_API_URL (staging/prod, set at build time).
 *  2. Dev: the Metro host IP (so a REAL phone on the same Wi-Fi reaches the
 *     dev gateway on :3000) — read from expo-constants hostUri.
 *  3. Web dev: window hostname.
 *  4. Fallbacks (Android emulator 10.0.2.2 / localhost).
 */
function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  // Telefon uchun release build: token va GPS faqat https orqali ketadi. Manzil
  // berilmagan yoki http bo'lsa — dev manzilga (ochiq http) jim tushib qolmaymiz.
  // (Web static eksport — video qo'llanmalar — lokal http bilan ishlaydi, unga tegmaydi.)
  if (!__DEV__ && Platform.OS !== 'web' && !/^https:\/\//i.test(fromEnv ?? '')) {
    throw new Error('EXPO_PUBLIC_API_URL must be an https URL in release builds');
  }
  if (fromEnv) return fromEnv;

  const hostUri = Constants.expoConfig?.hostUri ?? '';
  const host = typeof hostUri === 'string' ? hostUri.split(':')[0] : '';

  if (host) return `http://${host}:3000/api/v1`;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `http://${window.location.hostname}:3000/api/v1`;
  }
  return Platform.OS === 'android'
    ? 'http://10.0.2.2:3000/api/v1'
    : 'http://localhost:3000/api/v1';
}

export const API_BASE_URL = resolveApiBaseUrl();

export const api: AxiosInstance = create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

let onRefreshed: ((token: string) => void) | null = null;
/** Yangi access token olinganda chaqiriladi (huquqlar o'zgargan bo'lishi mumkin). */
export function setRefreshedHandler(fn: ((token: string) => void) | null) {
  onRefreshed = fn;
}

/** `ok` — yangi token saqlandi; `rejected` — server sessiyani tan olmadi (qayta
 *  kirish kerak); `unavailable` — tarmoq/server xatosi, sessiya saqlanib qoladi. */
export type RefreshResult = 'ok' | 'rejected' | 'unavailable';

// Interceptorsiz alohida mijoz: refresh so'rovi o'zini o'zi qayta chaqirmasin.
const bare = create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

async function doRefresh(): Promise<RefreshResult> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return 'rejected';
  try {
    const res = await bare.post('/auth/refresh', { refreshToken });
    const token: unknown = res.data?.accessToken;
    if (typeof token !== 'string' || !token) return 'unavailable';
    // Shu orada chiqib ketilgan yoki boshqa hisobga kirilgan — eski javob yozilmaydi.
    if ((await getRefreshToken()) !== refreshToken) return 'unavailable';
    await setToken(token);
    onRefreshed?.(token);
    return 'ok';
  } catch (e) {
    const status = (e as AxiosError).response?.status;
    return status && status >= 400 && status < 500 && status !== 408 && status !== 429
      ? 'rejected'
      : 'unavailable';
  }
}

let refreshing: Promise<RefreshResult> | null = null;
/** Access tokenni yangilaydi. Bir vaqtda kelgan chaqiruvlar bitta so'rovga birlashadi. */
export function refreshSession(): Promise<RefreshResult> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

const isAuthUrl = (url?: string) => !!url && /\/auth\/(login|refresh)$/.test(url);
/** Token muddatiga shuncha qolganda so'rovdan oldin yangilanadi. */
const REFRESH_AHEAD_MS = 60_000;

api.interceptors.request.use(async (config) => {
  // Server kodli xatolarni ilova tilida qaytaradi.
  config.headers.set('Accept-Language', baseLang(getAppearance().lang));
  if (config.headers.get?.('Authorization')) return config;
  let token = await getToken();
  if (token && !isAuthUrl(config.url)) {
    const exp = tokenExpiresAt(token);
    if (exp != null && exp - Date.now() < REFRESH_AHEAD_MS && (await refreshSession()) === 'ok') {
      token = await getToken();
    }
  }
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

/** Har javobdagi `Date` sarlavhasidan server soatini o'qiydi. */
function syncClock(headers: unknown): void {
  const raw = (headers as { date?: unknown } | undefined)?.date;
  const at = typeof raw === 'string' ? Date.parse(raw) : NaN;
  if (Number.isFinite(at)) setClockOffset(at);
}

api.interceptors.response.use(
  (r) => {
    syncClock(r.headers);
    return r;
  },
  async (error: AxiosError) => {
    syncClock(error.response?.headers);
    const config = error.config as RetriableConfig | undefined;
    if (error.response?.status === 401 && config && !isAuthUrl(config.url)) {
      // An old request (or a rejected login) must not sign out a new session.
      const token = await getToken();
      if (token && config.headers.get('Authorization') === `Bearer ${token}`) {
        if (!config._retried) {
          const result = await refreshSession();
          if (result === 'ok') {
            config._retried = true;
            config.headers.set('Authorization', `Bearer ${await getToken()}`);
            return api.request(config);
          }
          // Internet yo'q: haydovchi tizimda qoladi, so'rov keyin qayta yuboriladi.
          if (result === 'unavailable') return Promise.reject(error);
        }
        await clearToken();
        onUnauthorized?.();
      }
    }
    return Promise.reject(error);
  },
);
