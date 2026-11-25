import { useCallback, useEffect, useMemo, useState } from 'react';
import { haversineKm, etaMinutes, roadKm, type Pt } from '@/lib/geo';
import { fetchRoadRoutes } from '@/api/road';
import { parseRoutes, roadProgress, type RoadProgress, type RoadRoute } from '@/lib/road-route';
import { useAppearance } from '@/lib/appearance';
import { t } from '@/lib/i18n';

/** Yo'ldan shuncha chetga chiqsa yangi yo'l so'raladi. */
const OFF_ROUTE_M = 150;
/** So'rovlar orasi: chetga chiqqanda / tirbandlikni yangilash / xatodan keyin. */
const REROUTE_MS = 20_000;
const REFRESH_MS = 5 * 60_000;
const RETRY_MS = 30_000;
/** Kalit yo'llarga ochilmagan bo'lsa Google'dan qayta-qayta so'ralmaydi. */
let googleDenied = false;

export interface RoadRequest {
  id: string;
  from: Pt;
  to: Pt;
  engine: 'google' | 'server';
}
/** MapCanvas'ga beriladigan holat (sahifa marshrutni o'zi saqlaydi va chizadi). */
export interface RoadMapState {
  request: RoadRequest;
  selected: number;
  labels: string[];
  /** O'tilgan qism chizilmaydi. */
  cut: { index: number; at: Pt } | null;
  /** Server hisoblagan yo'llar — sahifaga bir marta uzatiladi. */
  given: { id: string; routes: RoadRoute[] } | null;
}

export interface RoadInfo {
  meters: number | null;
  minutes: number | null;
  /** Haqiqiy yo'l bo'yichami (aks holda to'g'ri chiziq taxmini). */
  exact: boolean;
  /** Vaqtda tirbandlik hisobga olinganmi (Google). */
  traffic: boolean;
  loading: boolean;
  progress: RoadProgress | null;
  map: RoadMapState | null;
  onRoutes: (id: string, data: unknown, error: string | null) => void;
  onSelect: (index: number) => void;
}

/** Vaqt yorlig'i: "3 soat 9 daq" / "25 daq". */
export function fmtTrip(minutes: number, sep = ' '): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} ${t.hoursWord}${sep}${m} ${t.minShort}` : `${m} ${t.minShort}`;
}

const samePt = (a: Pt | null, b: Pt | null) => !!a && !!b && a.lat === b.lat && a.lng === b.lng;
let seq = 0;

/** Turgan joydan manzilgacha haqiqiy yo'l; yo'l topilmasa — taxmin. */
export function useRoadRoute(origin: Pt | null, dest: Pt | null, enabled: boolean): RoadInfo {
  useAppearance();
  const [request, setRequest] = useState<(RoadRequest & { at: number }) | null>(null);
  const [result, setResult] = useState<{ id: string; error: string | null; at: number } | null>(null);
  // Qayta hisoblash paytida eski yo'l ekranda qoladi (miltillamasin).
  const [shown, setShown] = useState<{ id: string; to: Pt; routes: RoadRoute[]; engine: 'google' | 'server' } | null>(null);
  const [selected, setSelected] = useState(0);

  const live = !!request && samePt(request.to, dest);
  const answer = live && result?.id === request.id ? result : null;
  const routes = useMemo(() => (shown && samePt(shown.to, dest) ? shown.routes : []), [shown, dest]);
  const route = routes[selected] ?? routes[0] ?? null;
  const progress = useMemo(() => (enabled && route && origin ? roadProgress(route, origin) : null), [enabled, route, origin]);
  const offM = progress?.offM ?? 0;

  useEffect(() => {
    if (!enabled || !origin || !dest) return undefined;
    const ask = () => {
      const now = Date.now();
      if (live && request) {
        const age = now - request.at;
        const moved = haversineKm(origin, request.from);
        if (!answer) {
          // Javob kelmadi (sahifa yuklanmagan / internet yo'q).
          if (age < RETRY_MS) return;
        } else if (answer.error) {
          if (now - answer.at < RETRY_MS) return;
        } else {
          const strayed = offM > OFF_ROUTE_M && age > REROUTE_MS && moved > 0.05;
          if (!strayed && !(age > REFRESH_MS && moved > 0.5)) return;
        }
      }
      seq += 1;
      setRequest({ id: `r${seq}`, from: origin, to: dest, at: now, engine: googleDenied ? 'server' : 'google' });
    };
    const first = setTimeout(ask, 0);
    const timer = setInterval(ask, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, origin, dest, live, answer, request, offM]);

  const onRoutes = useCallback(
    (id: string, data: unknown, error: string | null) => {
      if (!request || request.id !== id || request.engine !== 'google') return;
      const parsed = error ? [] : parseRoutes(data);
      if (!parsed.length) {
        if (error && /DENIED/i.test(error)) googleDenied = true;
        // Google bermadi — o'sha so'rov serverda hisoblanadi.
        setRequest({ ...request, engine: 'server' });
        return;
      }
      setResult({ id, error: null, at: Date.now() });
      setShown({ id, to: request.to, routes: parsed, engine: 'google' });
      setSelected(0);
    },
    [request],
  );

  useEffect(() => {
    if (!request || request.engine !== 'server') return undefined;
    let active = true;
    fetchRoadRoutes(request.from, request.to)
      .then((data) => {
        if (!active) return;
        const parsed = parseRoutes(data);
        setResult({ id: request.id, error: parsed.length ? null : 'EMPTY', at: Date.now() });
        if (!parsed.length) return;
        setShown({ id: request.id, to: request.to, routes: parsed, engine: 'server' });
        setSelected(0);
      })
      .catch(() => {
        if (active) setResult({ id: request.id, error: 'SERVER', at: Date.now() });
      });
    return () => {
      active = false;
    };
  }, [request]);

  // Til almashsa yorliqlar ham yangilanadi.
  const labelText = routes.map((r) => fmtTrip(Math.max(1, Math.round(r.seconds / 60)))).join('|');
  const given = useMemo(
    () => (shown?.engine === 'server' && samePt(shown.to, dest) ? { id: shown.id, routes: shown.routes } : null),
    [shown, dest],
  );
  const map = useMemo<RoadMapState | null>(() => {
    if (!enabled || !request || !samePt(request.to, dest)) return null;
    return {
      request: { id: request.id, from: request.from, to: request.to, engine: request.engine },
      selected,
      labels: labelText ? labelText.split('|') : [],
      cut: progress && progress.offM <= OFF_ROUTE_M ? { index: progress.index, at: progress.at } : null,
      given,
    };
  }, [given, enabled, request, dest, selected, labelText, progress]);

  const guess = origin && dest ? roadKm(haversineKm(origin, dest)) : null;
  return {
    meters: progress ? progress.leftM : guess != null ? guess * 1000 : null,
    minutes: progress ? Math.max(1, Math.round(progress.leftS / 60)) : guess != null ? etaMinutes(guess) : null,
    exact: !!progress,
    traffic: shown?.engine === 'google',
    loading: enabled && !!origin && !!dest && !progress && !answer?.error,
    progress,
    map,
    onRoutes,
    onSelect: setSelected,
  };
}
