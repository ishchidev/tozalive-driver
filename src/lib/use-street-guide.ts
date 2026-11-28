import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Pt } from '@/lib/geo';
import type { SessionStreet } from '@/api/session';
import { createStreetGuide, isGuideSnapshot, type GuideState } from '@/lib/street-guide';
import { sayCue } from '@/lib/nav-voice-player';
import { baseLang, getAppearance } from '@/lib/appearance';

/** Har sessiya o'z kaliti bilan; boshqa sessiyalarniki o'chiriladi. */
const PREFIX = 'driver_street_guide_v1:';
/** O'tilgan namunalar shuncha vaqtda bir saqlanadi (maqsad/qoldi o'zgarsa — darhol). */
const SAVE_MS = 15_000;

/**
 * Mahalla ichida ko'chalar bo'yicha yo'l ko'rsatish holati + ovoz.
 * Holat telefonda saqlanadi: ilova yopilib ochilsa ham qolib ketgan ko'chalar
 * va o'tilgan qismlar yo'qolmaydi.
 * Ovoz holat o'zgarishidan chiqariladi (hodisadan emas) — qayta hisoblash
 * (masalan React'ning ikki marta chaqirishi) gapni takrorlamaydi va yo'qotmaydi.
 */
export function useStreetGuide(
  sessionId: string,
  streets: SessionStreet[],
  pos: Pt | null,
  accuracy: number | null,
  enabled: boolean,
): GuideState | null {
  // Yangi sessiya — hisob boshidan.
  const run = useMemo(() => (sessionId ? createStreetGuide() : createStreetGuide()), [sessionId]);
  const key = PREFIX + sessionId;

  // Saqlangan holat GPS hisobidan OLDIN tiklanadi (aks holda boshqa maqsad tanlanib, soxta gap aytilardi).
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (!alive) return;
        try {
          const snap: unknown = raw ? JSON.parse(raw) : null;
          if (isGuideSnapshot(snap)) run.restore(snap);
        } catch {
          // Buzilgan yozuv — hisob boshidan.
        }
        setLoaded(key);
      })
      .catch(() => {
        if (alive) setLoaded(key);
      });
    AsyncStorage.getAllKeys()
      .then((keys) => AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX) && k !== key)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [run, key]);
  const ready = loaded === key;

  const state = useMemo(
    () => (enabled && ready ? run(streets, pos, accuracy).state : null),
    [run, enabled, ready, streets, pos, accuracy],
  );

  // Saqlash: muhim o'zgarishda darhol, aks holda SAVE_MS da bir; fonga o'tganda va yopilganda ham.
  const saved = useRef({ at: 0, sig: '' });
  useEffect(() => {
    if (!ready) return undefined;
    const save = () => {
      saved.current.at = Date.now();
      AsyncStorage.setItem(key, JSON.stringify(run.snapshot())).catch(() => {});
    };
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') save();
    });
    return () => {
      sub.remove();
      save();
    };
  }, [ready, run, key]);
  useEffect(() => {
    if (!ready || !state) return;
    const sig = JSON.stringify([state.targetId, state.onTarget, state.skipped, state.passed, state.allDone]);
    if (sig === saved.current.sig && Date.now() - saved.current.at < SAVE_MS) return;
    saved.current = { at: Date.now(), sig };
    AsyncStorage.setItem(key, JSON.stringify(run.snapshot())).catch(() => {});
  }, [ready, state, run, key]);

  const prev = useRef<GuideState | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = state;
    if (!state || !before) return;
    const lang = baseLang(getAppearance().lang);
    if (state.allDone) {
      if (!before.allDone) sayCue({ kind: 'streets_done' }, lang);
      return;
    }
    const newSkip = state.skipped.some((id) => !before.skipped.includes(id));
    if (newSkip) {
      sayCue({ kind: 'street_skipped' }, lang);
      return;
    }
    if (state.targetId && state.targetId !== before.targetId) {
      sayCue({ kind: before.skipped.includes(state.targetId) ? 'street_return' : 'street_done' }, lang);
      return;
    }
    if (state.onTarget && !before.onTarget && state.targetId === before.targetId) {
      sayCue({ kind: 'street_enter' }, lang);
    }
  }, [state]);

  return state;
}
