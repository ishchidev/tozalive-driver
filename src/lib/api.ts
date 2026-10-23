import { create, AxiosError, AxiosInstance } from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { clearToken, getToken } from './secure-token';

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

api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token && !config.headers.get?.('Authorization')) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      // An old request (or a rejected login) must not sign out a new session.
      const token = await getToken();
      if (token && error.config?.headers.get('Authorization') === `Bearer ${token}` &&
          !error.config?.url?.endsWith('/auth/login')) {
        await clearToken();
        onUnauthorized?.();
      }
    }
    return Promise.reject(error);
  },
);
