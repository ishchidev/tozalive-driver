// Ish kuni omborining yagona nusxasi (AsyncStorage + server).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { finishShift, startShift } from '@/api/shift';
import { httpStatus, serverMessage } from '@/api/session';
import { userFromToken } from '@/lib/auth-token';
import { getToken } from '@/lib/secure-token';
import { ShiftStore, type ShiftState } from './shift-store';

const KEY = 'driver_workday_v1';
const listeners = new Set<() => void>();
let onClosed: (id: string) => void = () => {};

export const workday = new ShiftStore({
  load: () => AsyncStorage.getItem(KEY),
  save: (raw) => AsyncStorage.setItem(KEY, raw),
  start: startShift,
  finish: finishShift,
  status: httpStatus,
  message: serverMessage,
  newId: randomUUID,
  userId: async () => {
    const token = await getToken();
    return token ? userFromToken(token, true)?.id ?? null : null;
  },
  now: Date.now,
  changed: () => listeners.forEach((fn) => fn()),
  closed: (id) => onClosed(id),
});

export const getWorkday = (): ShiftState => workday.state;
export function subscribeWorkday(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** Kuzatuvchi (tracker.ts) smena yopilganda to'xtaydi. */
export function setWorkdayClosedHandler(fn: (id: string) => void) {
  onClosed = fn;
}

// Nuqtalar egasi: ish kuni — "shift:<id>", smenasiz sessiya — sessiya id'si.
const PREFIX = 'shift:';
export const shiftOwner = (id: string) => PREFIX + id;
export const shiftIdOf = (owner: string | null): string | null => (owner?.startsWith(PREFIX) ? owner.slice(PREFIX.length) : null);
