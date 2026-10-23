import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { api, setUnauthorizedHandler } from './api';
import { clearToken, getToken, setToken } from './secure-token';
import { queryClient } from './query-client';

import { userFromToken, type AuthUser } from './auth-token';
export { userFromToken, type AuthUser } from './auth-token';

/** O'zbek telefon raqamini kanonik `+998XXXXXXXXX` ga keltiradi; telefon
 *  bo'lmasa (email) null. "90 123 45 67", "998901234567", "+998 90…" qabul. */
export function normalizePhone(value: string): string | null {
  if (value.includes('@')) return null;
  const digits = value.replace(/\D/g, '');
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  return null;
}

interface AuthState {
  ready: boolean;
  user: AuthUser | null;
  /** `login` — email YOKI telefon (+998…). Telefon bo'lsa `{phone}` yuboriladi. */
  signIn: (login: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  const signOut = useCallback(async () => {
    setUser(null);
    queryClient.clear();
    await clearToken();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      queryClient.clear();
    });
    (async () => {
      const token = await getToken();
      if (token) {
        const restored = userFromToken(token);
        if (restored) setUser(restored);
        else await clearToken();
      }
      setReady(true);
    })();
    return () => setUnauthorizedHandler(null);
  }, []);

  const signIn = useCallback(async (login: string, password: string) => {
    const phone = normalizePhone(login);
    const body = phone
      ? { phone, password }
      : { email: login.trim().toLowerCase(), password };
    const res = await api.post('/auth/login', body);
    const token: string | undefined = res.data?.accessToken;
    if (!token) throw new Error('no token');
    const next = userFromToken(token);
    if (!next) throw new Error('bad token');
    queryClient.clear();
    await setToken(token);
    setUser(next);
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const checkExpiry = async () => {
      const token = await getToken();
      if (active && (!token || !userFromToken(token))) await signOut();
    };
    const timer = setInterval(() => void checkExpiry(), 30000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void checkExpiry(); });
    return () => { active = false; clearInterval(timer); sub.remove(); };
  }, [user, signOut]);

  const value = useMemo<AuthState>(
    () => ({ ready, user, signIn, signOut }),
    [ready, user, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
