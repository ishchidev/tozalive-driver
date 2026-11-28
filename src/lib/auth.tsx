import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, refreshSession, setRefreshedHandler, setUnauthorizedHandler } from './api';
import { clearToken, getRefreshToken, getToken, sessionPresence, setRefreshToken, setToken } from './secure-token';
import { flushTrack, stopTracking } from './tracking/tracker';
import { workday } from './tracking/workday';
import { queryClient } from './query-client';

import { userFromToken, type AuthUser } from './auth-token';
export { userFromToken, type AuthUser } from './auth-token';

/** O'zbek telefon raqamini kanonik `+998XXXXXXXXX` ga keltiradi; telefon
 *  bo'lmasa (username) null. "90 123 45 67", "998901234567", "+998 90…" qabul. */
export function normalizePhone(value: string): string | null {
  // Harfli qiymat — username/email; ichidagi raqamlar telefon deb olinmasin.
  if (/[a-z@]/i.test(value)) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  return null;
}

interface AuthState {
  ready: boolean;
  user: AuthUser | null;
  /** `login` — username YOKI telefon (+998…). Telefon bo'lsa `{phone}` yuboriladi. */
  signIn: (login: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Hisob serverda o'chirildi: telefondagi izlari ham o'chadi (serverga so'rov yo'q). */
  forgetAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

/** Chiqishda o'chadigan ko'rinish nusxalari: profil, tanlangan mashina, oflayn
 *  nusxalar, yozilmagan chat matni, ko'cha tartibi. Yuborilmagan GPS / navbat /
 *  ish kuni jurnallari QOLADI — ular keyingi kirishda serverga yetkaziladi. */
export const PERSONAL_COPY_KEY = /^driver_(copy_v1:|me_v1|selected_vehicle_v1|chat_unsent_v1|street_guide_v1:)/;

async function clearPersonalCopies(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const mine = keys.filter((k) => PERSONAL_COPY_KEY.test(k));
    if (mine.length) await AsyncStorage.multiRemove(mine);
  } catch {
    // Ombor ochilmadi — token baribir o'chirilgan.
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const signOut = useCallback(async () => {
    // Kuzatuv shu hisobga tegishli: to'xtaydi, qolgan nuqtalar va ish kunining tugashi
    // token bor paytda yuboriladi (internet bo'lmasa 2 soniyadan ortiq kutmaydi).
    await stopTracking().catch(() => {});
    await workday.end().catch(() => {});
    await Promise.all([
      flushTrack(2_000).catch(() => {}),
      Promise.race([workday.sync().catch(() => {}), new Promise((r) => setTimeout(r, 2_000))]),
    ]);
    const token = await getToken().catch(() => null);
    setUser(null);
    queryClient.clear();
    await clearToken();
    // Telefon boshqa odamga o'tsa yoki yo'qolsa — oldingi haydovchining nusxalari qolmasin.
    await clearPersonalCopies();
    // Serverda ham bekor qilinadi: telefon yo'qolsa yoki boshqa odamga o'tsa,
    // eski token ishlamasin. Internet bo'lmasa jim o'tadi — chiqish to'xtamaydi.
    if (token) {
      void api
        .post('/auth/logout', undefined, { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 })
        .catch(() => {});
    }
  }, []);

  const forgetAccount = useCallback(async () => {
    const id = user?.id;
    await stopTracking().catch(() => {});
    await workday.forget().catch(() => {});
    await clearToken();
    // Telefondagi nusxalar (profil, smena, sessiya, navbat, yozishma) — shaxsiy ma'lumot.
    try {
      const keys = await AsyncStorage.getAllKeys();
      await AsyncStorage.multiRemove(
        keys.filter((k) => (id && k.includes(id)) || /^driver_(copy|track|workday|me|selected|chat|queue)/.test(k)),
      );
    } catch {
      // Ombor ochilmadi — token baribir o'chirilgan.
    }
    queryClient.clear();
    setUser(null);
  }, [user?.id]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Server chiqarib yubordi (hisob bloklandi/o'chirildi): telefon yozishni
      // ham to'xtatadi — hisobsiz odamning joyi kuzatilmasin.
      void stopTracking().catch(() => {});
      void workday.forget().catch(() => {});
      setUser(null);
      queryClient.clear();
      void clearPersonalCopies();
    });
    setRefreshedHandler((token) => {
      const next = userFromToken(token);
      if (next) setUser(next);
    });
    (async () => {
      const token = await getToken();
      if (token) {
        // Access token tugagan, lekin refresh token bor — haydovchi ichkarida
        // qoladi; birinchi so'rov tokenni o'zi yangilaydi (internetsiz ham ochiladi).
        const restored =
          userFromToken(token) ?? ((await getRefreshToken()) ? userFromToken(token, true) : null);
        if (restored) setUser(restored);
        else await clearToken();
        if (!restored) await stopTracking().catch(() => {});
      } else if ((await sessionPresence()) === 'no') {
        // Ilova yopiq paytda hisobdan chiqarilgan: qolib ketgan fon GPS xizmati to'xtaydi.
        await stopTracking().catch(() => {});
      }
      setReady(true);
    })();
    return () => {
      setUnauthorizedHandler(null);
      setRefreshedHandler(null);
    };
  }, []);

  const signIn = useCallback(async (login: string, password: string) => {
    const phone = normalizePhone(login);
    const body = phone
      ? { phone, password }
      : { username: login.trim(), password };
    const res = await api.post('/auth/login', body);
    const token: string | undefined = res.data?.accessToken;
    const refreshToken: string | undefined = res.data?.refreshToken;
    if (!token) throw new Error('no token');
    const next = userFromToken(token);
    if (!next) throw new Error('bad token');
    queryClient.clear();
    await clearToken();
    await setToken(token);
    if (refreshToken) await setRefreshToken(refreshToken);
    setUser(next);
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const checkExpiry = async () => {
      const token = await getToken();
      if (!active) return;
      if (!token) {
        // Xotirani o'qishdagi vaqtinchalik xato ish kunini yopib yubormasin.
        if ((await sessionPresence()) === 'no') await signOut();
        return;
      }
      if (userFromToken(token)) return;
      // Muddati tugadi: avval jimgina yangilanadi; faqat server rad etsa chiqariladi.
      const result = await refreshSession();
      if (active && result === 'rejected') await signOut();
    };
    const timer = setInterval(() => void checkExpiry(), 30000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void checkExpiry(); });
    return () => { active = false; clearInterval(timer); sub.remove(); };
  }, [user, signOut]);

  const value = useMemo<AuthState>(
    () => ({ ready, user, signIn, signOut, forgetAccount }),
    [ready, user, signIn, signOut, forgetAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
