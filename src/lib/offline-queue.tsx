import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { createReport, driverKeys, markCompletion, undoCompletion } from '@/api/driver';
import { httpStatus, markSessionStreet, sessionKeys, sessionLandfillAction } from '@/api/session';
import { queryClient } from './query-client';
import { useAuth, userFromToken } from './auth';
import { getToken } from './secure-token';
import { OfflineQueueStore, type QueueInput, type QueueSnapshot, type EnqueueResult, type EnqueueOutcome, type QueuedAction } from './queue-store';

export type { EnqueueResult, EnqueueOutcome, QueuedAction } from './queue-store';
interface QueueState {
  actions: QueuedAction[];
  pending: number;
  failedCount: number;
  enqueue: (action: QueueInput) => Promise<EnqueueResult>;
  /** enqueue + jonli rad etilganda server xatosi (sessiya amallari uchun). */
  enqueueWithError: (action: QueueInput) => Promise<EnqueueOutcome>;
  flushNow: () => Promise<void>;
  retryFailed: () => Promise<void>;
  /** Yuborilmagan (rad etilgan) amallarni o'chiradi. */
  discardFailed: () => Promise<void>;
  /** Navbatda (hali yuborilmagan) shu sessiyaning amallari bormi — joriy
   *  holatdan o'qiladi (await'dan keyin ham eskirmaydi). */
  hasPendingForSession: (sessionId: string) => boolean;
}
const Ctx = createContext<QueueState | undefined>(undefined);
class StoreLifetime {
  active = false;
  start() { this.active = true; }
  stop() { this.active = false; }
}

export function OfflineQueueProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [state, setState] = useState<QueueSnapshot>({ queue: [], failed: [] });
  // Faqat id va yozish huquqi: token yangilanganda `user` obyekti almashadi,
  // lekin navbat qayta qurilmasligi kerak (yuborilayotgan amal ikki marta ketardi).
  const userId = user?.id ?? null;
  const canEdit = !!user?.canDriveEdit;
  const { store, lifecycle } = useMemo(() => {
    const lifecycle = new StoreLifetime();
    const key = `driver_offline_queue_v3:${userId ?? 'signed-out'}`;
    const store = new OfflineQueueStore({
      load: () => userId ? AsyncStorage.getItem(key) : Promise.resolve(null),
      save: (next) => AsyncStorage.setItem(key, JSON.stringify(next)),
      changed: setState,
      active: () => lifecycle.active && canEdit,
      newReportId: randomUUID,
      send: async (action, ctx) => {
        const token = await getToken();
        // Faqat egasini solishtiramiz (muddatini emas): telefon soati oldinda bo'lsa yangi
        // token ham "eskirgan" ko'rinib, navbat butunlay to'xtab qolardi. Muddatni server tekshiradi.
        if (!lifecycle.active || !token || userFromToken(token, true)?.id !== userId) throw new Error('Session changed');
        if (action.kind === 'completion.mark') await markCompletion(action.payload, token);
        else if (action.kind === 'completion.undo') await undoCompletion(action.payload, token);
        else if (action.kind === 'report.create') await createReport(action.payload, token);
        else {
          try {
            const session = action.kind === 'session.street'
              ? await markSessionStreet(action.payload, token)
              : await sessionLandfillAction(action.payload, token);
            if (session?.id) queryClient.setQueryData(sessionKeys.active(action.plate), session.status === 'active' ? session : null);
          } catch (error) {
            // Faqat QAYTA yuborishda (oflayn navbatdan): 409 = sessiya yakunlangan /
            // bosqich allaqachon o'tgan — server holati haqiqat, amalni tashlaymiz.
            // Jonli bosishda xato chaqiruvchiga qaytadi (server matni ko'rsatiladi).
            if (!ctx.replay || httpStatus(error) !== 409) throw error;
          }
        }
      },
      settled: (action) => {
        const key = action.kind === 'report.create'
          ? driverKeys.reports(action.plate)
          : action.kind === 'session.street' || action.kind === 'session.landfill'
            ? sessionKeys.active(action.plate)
            : ['driver', 'shift', action.plate];
        void queryClient.invalidateQueries({ queryKey: key });
      },
    });
    return { store, lifecycle };
  }, [userId, canEdit]);

  useEffect(() => {
    lifecycle.start();
    void store.ready.then(() => {
      if (lifecycle.active) setState(store.snapshot);
      return store.flush();
    });
    const interval = setInterval(() => void store.flush(), 15000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void store.flush(); });
    return () => { lifecycle.stop(); clearInterval(interval); sub.remove(); };
  }, [store, lifecycle]);

  const value = useMemo<QueueState>(() => ({
    actions: state.queue, pending: state.queue.length, failedCount: state.failed.length,
    enqueue: (action) => store.enqueue(action),
    enqueueWithError: (action) => store.enqueueWithError(action),
    flushNow: () => store.flush(),
    retryFailed: () => store.retryFailed(),
    discardFailed: () => store.discardFailed(),
    hasPendingForSession: (sessionId) => store.snapshot.queue.some(
      (a) => (a.kind === 'session.street' || a.kind === 'session.landfill') && a.payload.sessionId === sessionId,
    ),
  }), [state, store]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOfflineQueue(): QueueState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useOfflineQueue must be used within OfflineQueueProvider');
  return ctx;
}
