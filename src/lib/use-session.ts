import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  fetchActiveSession,
  serverMessage,
  sessionKeys,
  type LandfillAction,
  type SessionPhase,
  type WorkSession,
} from '@/api/session';
import { useOfflineQueue, type EnqueueResult, type QueuedAction } from './offline-queue';
import { canSkipGeometry, mergeGeometry } from './session-geometry';
import { useOfflineCopy } from './offline-copy';
import { quickPosition } from './quick-position';

const NEXT_PHASE: Record<LandfillAction, SessionPhase> = {
  depart: 'to_landfill',
  arrive: 'at_landfill',
  dumped: 'at_landfill',
  return: 'returning',
  resume: 'working',
};

type SessionAction = Extract<QueuedAction, { kind: 'session.street' | 'session.landfill' }>;

function isSessionAction(a: QueuedAction): a is SessionAction {
  return a.kind === 'session.street' || a.kind === 'session.landfill';
}

/** Navbatdagi (hali yuborilmagan) amallarni server holati USTIGA qo'yadi —
 *  oflayn belgilangan ko'cha / bosqich 10 s'lik so'rovda orqaga qaytmaydi. */
function overlay(server: WorkSession | null, actions: QueuedAction[]): WorkSession | null {
  if (!server) return null;
  const pending = actions.filter(isSessionAction).filter((a) => a.payload.sessionId === server.id);
  if (!pending.length) return server;

  const streetOver = new Map<string, boolean>();
  let phase = server.phase;
  let dumpedThisVisit = !!server.dumpedThisVisit;
  for (const a of pending) {
    if (a.kind === 'session.street') {
      streetOver.set(a.payload.streetId, a.payload.done);
    } else {
      phase = NEXT_PHASE[a.payload.action];
      // Kontrakt: dumpedThisVisit faqat at_landfill + dumped'dan keyin true.
      dumpedThisVisit = a.payload.action === 'dumped';
    }
  }
  const streets = streetOver.size
    ? server.streets.map((s) => (streetOver.has(s.id) ? { ...s, done: streetOver.get(s.id)!, source: 'manual' as const, verified: false } : s))
    : server.streets;
  const streetsDone = streetOver.size ? streets.filter((s) => s.done && s.verified !== false).length : server.streetsDone;
  const streetsTotal = server.streetsTotal || streets.length;
  return {
    ...server,
    phase,
    dumpedThisVisit,
    streets,
    streetsDone,
    progress: streetsTotal > 0 ? streetsDone / streetsTotal : 0,
  };
}

/** Sessiya amali natijasi: `message` — jonli yuborishda server rad etgan
 *  bo'lsa uning (o'zbekcha) matni. */
export interface ActOutcome {
  result: EnqueueResult;
  message: string | null;
}

/** Faol ish sessiyasi. `poll` = ekran fokusda bo'lsa har 10 s so'rov (kontrakt:
 *  server GPS bo'yicha ko'chalarni avtomatik belgilaydi). */
export function useActiveSession(plate: string, opts?: { poll?: boolean }) {
  const focused = useIsFocused();
  const poll = !!opts?.poll && focused;
  const { enqueueWithError, actions } = useOfflineQueue();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: sessionKeys.active(plate),
    // Ko'cha chiziqlari statik: keshda bo'lsa har 10 s so'rov ularsiz keladi
    // (trafik va server yuki kamayadi), chiziqlar oldingi javobdan olinadi.
    queryFn: async () => {
      const prev = qc.getQueryData<WorkSession | null>(sessionKeys.active(plate));
      if (!canSkipGeometry(prev)) return fetchActiveSession(plate);
      const lite = await fetchActiveSession(plate, { geometry: false });
      if (!lite) return null;
      return mergeGeometry(lite, prev) ?? fetchActiveSession(plate);
    },
    enabled: !!plate,
    refetchInterval: poll ? 10000 : false,
    refetchIntervalInBackground: false,
  });

  // Ilova internetsiz qayta ochilganda ham oxirgi ma'lum sessiya ko'rinadi.
  useOfflineCopy(sessionKeys.active(plate), plate ? `session:${plate}` : null, query.data, query.dataUpdatedAt);

  const session = useMemo(() => overlay(query.data ?? null, actions), [query.data, actions]);
  const dumped = !!session && session.phase === 'at_landfill' && !!session.dumpedThisVisit;

  const act = useCallback(
    async (action: LandfillAction, landfillId?: string): Promise<ActOutcome> => {
      if (!session) return { result: 'failed', message: null };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // "To'kildi" faqat chiqindixonada hisoblanadi: server mashina GPS'i yoki
      // shu nuqtani (bosilgan paytdagi telefon joylashuvi) zona bilan solishtiradi.
      // "Poligonga borish"da ham: mashinasida GPS yo'q haydovchiga o'z poligoni tanlansin.
      const at = action === 'dumped' || action === 'depart' ? await quickPosition() : null;
      const out = await enqueueWithError({
        kind: 'session.landfill',
        plate,
        payload: {
          plate, sessionId: session.id, action,
          ...(landfillId ? { landfillId } : {}),
          ...(at ? { lat: at.lat, lng: at.lng } : {}),
        },
      });
      return { result: out.result, message: out.error ? serverMessage(out.error) : null };
    },
    [session, enqueueWithError, plate],
  );

  const markStreet = useCallback(
    async (streetId: string, done: boolean): Promise<ActOutcome> => {
      if (!session) return { result: 'failed', message: null };
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const out = await enqueueWithError({
        kind: 'session.street',
        plate,
        payload: { plate, sessionId: session.id, streetId, done },
      });
      return { result: out.result, message: out.error ? serverMessage(out.error) : null };
    },
    [session, enqueueWithError, plate],
  );

  return { ...query, session, dumped, act, markStreet };
}

/** Jonli ish vaqti: server `workSeconds` + so'nggi javobdan beri o'tgan vaqt
 *  (qurilma soati farqiga bog'liq emas). */
export function useLiveSeconds(base: number, baseAt: number, running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);
  if (!running || !baseAt) return base;
  return base + Math.max(0, Math.floor((now - baseAt) / 1000));
}

/** Faol sessiya ekranini ochadi, oraliq ekranlarni (tafsilot / yo'nalish)
 *  yopib: stack = tabs → session ("orqaga" bosh sahifaga qaytaradi). */
export function openSessionScreen() {
  router.dismissTo('/driver');
  router.push('/driver/session');
}
