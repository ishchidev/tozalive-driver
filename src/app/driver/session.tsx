import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { driverKeys, fetchMahallaMap } from '@/api/driver';
import {
  fetchLandfills,
  finishSession,
  httpStatus,
  serverMessage,
  sessionKeys,
  type FinishReason,
  type WorkSession,
} from '@/api/session';
import type { LngLat } from '@/api/mapping';
import { MapCanvas, type MapSessionStreet } from '@/components/MapCanvas';
import { RoadMetrics, TurnCard, turnDistance } from '@/components/road';
import { useRoadRoute } from '@/lib/use-road-route';
import { useStreetGuide } from '@/lib/use-street-guide';
import { createAnnouncer } from '@/lib/nav-voice';
import { sayCue, setVoiceEnabled, stopVoice, useVoiceEnabled } from '@/lib/nav-voice-player';
import {
  AppBar,
  BusyLine,
  DButton,
  DCard,
  MapCard,
  Metric,
  PopIcon,
  ProgressBar,
  Sheet,
  PillButton,
  StateView,
  SumRow,
  useToast,
} from '@/components/drv';
import { QueueBanner } from '@/components/queue-banner';
import { TruckLink } from '@/components/truck-link';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useOfflineQueue } from '@/lib/offline-queue';
import { useActiveSession, type ActOutcome } from '@/lib/use-session';
import { useMyLocation } from '@/lib/use-my-location';
import { useTracking } from '@/lib/tracking/use-tracking';
import { flushTrack } from '@/lib/tracking/tracker';
import { linkState } from '@/lib/tracking/link-state';
import { haversineKm, pointInRings, ringsCenter, toLatLng, toPt, useStablePt, validPt, type Pt } from '@/lib/geo';
import { fmtPlate, pctOf, pctText } from '@/lib/format';
import { DEFAULT_CENTER, drv } from '@/theme/tokens';
import { nameText, t, tf } from '@/lib/i18n';
import { baseLang, getAppearance, useAppearance } from '@/lib/appearance';
import { Pulse } from '@/components/pulse';
import { useLayout } from '@/components/layout';

/** Qisqa ekran (masalan 360×640): panel ixchamlashadi. */
const COMPACT_H = 700;
/** Chiqindixona qadamidan keyin tugmalar shuncha vaqt band turadi (ikki marta bosishdan himoya). */
const STEP_HOLD_MS = 800;
/** Yakunlashdan oldin navbatni yuborishga ko'pi bilan shuncha kutiladi (oflayn aylanib qolmasin). */
const FINISH_FLUSH_MS = 5_000;
const KEEP_AWAKE_TAG = 'driver-session';

/** Ko'chalar qolganda yakunlash sabablari — ikonka + so'z, bitta bosishda tanlanadi. */
const FINISH_REASONS: { key: FinishReason; icon: React.ComponentProps<typeof Ionicons>['name']; label: string }[] = [
  { key: 'road_closed', icon: 'close-circle-outline', get label() { return t.reasonRoadClosed; } },
  { key: 'no_access', icon: 'remove-circle-outline', get label() { return t.reasonNoAccess; } },
  { key: 'vehicle_broken', icon: 'construct-outline', get label() { return t.reasonVehicleBroken; } },
  { key: 'other', icon: 'ellipsis-horizontal-circle-outline', get label() { return t.reasonOther; } },
];

function ErrorLine({ text }: { text: string | null }) {
  useAppearance();
  if (!text) return null;
  return (
    <View accessibilityRole="alert" className="mt-2.5 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-2.5">
      <Ionicons name="alert-circle" size={17} color={drv.danger} />
      <Text className="ml-2 flex-1 font-m600 text-[14px] text-dangerInk">{text}</Text>
    </View>
  );
}

function PanelHero({ icon, title, sub, compact }: { icon: 'location' | 'checkmark'; title: string; sub: string; compact: boolean }) {
  useAppearance();
  return (
    <View className="items-center pt-1">
      <PopIcon icon={icon} size={compact ? 44 : 56} bg={drv.accentSoft} color={drv.brandInk} />
      <Text accessibilityRole="header" className="mt-3 text-center font-m800 text-[20px] leading-[26px] text-dink">
        {title}
      </Text>
      <Text className="mb-1 mt-1 text-center font-m600 text-[14px] text-ink2">{sub}</Text>
    </View>
  );
}

type SheetKind = null | 'full' | 'finish' | 'finishEarly' | 'returned' | 'streets' | { street: string; done: boolean };

function SessionView({ session, plate }: { session: WorkSession; plate: string }) {
  useAppearance();
  const insets = useSafeAreaInsets();
  const { height, split, sideWidth } = useLayout();
  const compact = height < COMPACT_H;
  const focused = useIsFocused();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const { flushNow, hasPendingForSession } = useOfflineQueue();
  const active = useActiveSession(plate, { poll: true });
  const { dumped, act, markStreet, refetch: refetchActive } = active;
  const s = active.session ?? session;
  const phase = s.phase;
  // Ko'chalarda ishlayotganda — har soniyada (ovozli ko'rsatma va ko'cha hisobi kechikmasin).
  const { me, motion } = useMyLocation(focused, phase === 'working');
  const track = useTracking();
  // Ish kuni oqimida javob faqat SHU sessiyaniki bo'lsa ishlatiladi.
  const ack = track.owner === s.id || track.ack?.sessionId === s.id ? track.ack : null;
  const link = linkState(s.gps, ack, track.blocked);

  // Faol sessiya ekrani ochiq — ekran o'chmasin (ovozli ko'rsatma to'xtamasin).
  useEffect(() => {
    if (!focused) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    return () => {
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    };
  }, [focused]);

  const [sheet, setSheet] = useState<SheetKind>(null);
  const [error, setError] = useState<string | null>(null);
  const [recenter, setRecenter] = useState(0);
  // Pastki panel balandligi — xarita, "markazlash" tugmasi va toast shunga moslanadi.
  const [panelH, setPanelH] = useState(compact ? 260 : 330);
  const toast = useToast(split ? 24 : panelH + 14);
  const mapRight = split ? sideWidth + insets.right : 0;

  // Mahalla chegarasi (statik) — xarita va "qaytdingiz" aniqlash uchun.
  const mahalla = useQuery({
    queryKey: driverKeys.mahallaMap(s.mahallaId ?? '', plate),
    queryFn: () => fetchMahallaMap(s.mahallaId as string, plate),
    enabled: !!s.mahallaId,
    staleTime: 10 * 60_000,
  });
  // Poligon zonasi (halqa/radius) — faqat poligon bosqichlarida.
  const landfills = useQuery({
    queryKey: sessionKeys.landfills(plate),
    queryFn: () => fetchLandfills(plate),
    enabled: phase !== 'working',
    staleTime: 5 * 60_000,
  });

  const boundary = useMemo<LngLat[][]>(() => mahalla.data?.mahalla.boundary ?? [], [mahalla.data?.mahalla.boundary]);
  const vehiclePt = useMemo<Pt | null>(
    () => (s.vehicle && validPt(s.vehicle) ? { lat: s.vehicle.lat, lng: s.vehicle.lng } : null),
    [s.vehicle],
  );
  const vehicleLL = useMemo(() => (vehiclePt ? toLatLng(vehiclePt) : null), [vehiclePt]);
  const phonePt = useMemo<Pt | null>(() => (me ? toPt(me) : null), [me]);
  // Ko'chalarda — telefon (har soniya), yo'lda — mashina trekeri ustun.
  const origin = useMemo<Pt | null>(
    () => (phase === 'working' ? phonePt ?? vehiclePt : vehiclePt ?? phonePt),
    [phase, vehiclePt, phonePt],
  );

  // Keyingi ko'cha, qolib ketganlari va ovozli ogohlantirishlar.
  const guide = useStreetGuide(s.id, s.streets, origin, phonePt ? motion?.accuracy ?? null : null, phase === 'working' && focused);
  const guideStreet = guide?.targetId ? s.streets.find((x) => x.id === guide.targetId) ?? null : null;
  /** Keyingi ko'chaga yo'l kerak (hali unga yetmagan). */
  const toStreet = phase === 'working' && !!guide?.entry && !guide.onTarget;

  const mahallaCenter = useMemo<Pt | null>(() => {
    const c = mahalla.data?.mahalla.center;
    if (c) return { lat: c.latitude, lng: c.longitude };
    return ringsCenter(boundary) ?? ringsCenter(s.streets.map((st) => st.coordinates));
  }, [mahalla.data?.mahalla.center, boundary, s.streets]);

  const skippedKey = guide?.skipped.join(',') ?? '';
  const streets = useMemo<MapSessionStreet[]>(() => {
    const skipped = new Set(skippedKey ? skippedKey.split(',') : []);
    return s.streets.map((st) => ({
      id: st.id,
      path: st.coordinates,
      done: st.done && st.verified !== false,
      mark: st.id === guide?.targetId ? 'next' : skipped.has(st.id) ? 'skipped' : null,
    }));
  }, [s.streets, guide?.targetId, skippedKey]);

  const lf = s.landfill;
  const lfZone = useMemo(() => {
    if (!lf) return null;
    const full = landfills.data?.find((x) => x.id === lf.id);
    return { center: lf.center, radiusM: full?.radiusM ?? null, boundary: full?.boundary ?? null };
  }, [lf, landfills.data]);

  const pct = pctOf(s.progress);
  const remaining = Math.max(0, s.streetsTotal - s.streetsDone);
  /** Qo'lda belgilangan, mashina izi hali tasdiqlamagan. */
  const unverified = s.streets.filter((st) => st.done && st.verified === false).length;
  // Maket: 100% bo'lmaguncha yakunlash o'chiq. Istisno — ko'chasi yo'q mahalla.
  const canFinish = s.streetsTotal === 0 || remaining === 0;

  // ── Avtomatik takliflar (bir marta, bosqich almashganda qayta) ───────────
  const returnedShown = useRef(false);
  useEffect(() => {
    if (phase !== 'returning') returnedShown.current = false;
  }, [phase]);
  const backInside =
    phase === 'returning' &&
    (s.insideMahalla === true || (!!vehiclePt && boundary.length > 0 && pointInRings(vehiclePt, boundary)));
  useEffect(() => {
    if (backInside && !returnedShown.current && focused && canEdit) {
      returnedShown.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSheet('returned');
    }
  }, [backInside, focused, canEdit]);

  // ── Amallar ──────────────────────────────────────────────────────────────
  const showToast = toast.show;
  /** Sessiya amali: jonli rad etilsa server matni (masalan "Avval chiqindi
   *  to'kilganini belgilang") toast bilan ko'rsatiladi. */
  const run = useCallback(
    async (fn: () => Promise<ActOutcome>) => {
      const out = await fn();
      if (out.result === 'failed') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        showToast(out.message ?? t.saveFailed);
        void refetchActive();
      }
      return out;
    },
    [showToast, refetchActive],
  );

  const markOne = useCallback(
    async (id: string) => {
      const out = await run(() => markStreet(id, true));
      const now = qc.getQueryData<WorkSession | null>(sessionKeys.active(plate));
      if (out.result === 'sent' && now?.streets.find((x) => x.id === id)?.verified === false) {
        showToast(t.streetUnverifiedToast, 5000);
      }
    },
    [run, markStreet, plate, qc, showToast],
  );

  // Chiqindixona qadamlari qaytarib bo'lmaydi va panel darhol keyingi tugmaga
  // almashadi: ikkinchi bosish o'sha joydagi KEYINGI amalga tushmasligi uchun
  // qadam tugaguncha (kamida STEP_HOLD_MS) tugmalar band turadi.
  const stepLock = useRef(false);
  const [stepBusy, setStepBusy] = useState(false);
  const runStep = useCallback(
    async (fn: () => Promise<ActOutcome>) => {
      if (stepLock.current) return;
      stepLock.current = true;
      setStepBusy(true);
      try {
        await Promise.all([run(fn), new Promise((resolve) => setTimeout(resolve, STEP_HOLD_MS))]);
      } finally {
        stepLock.current = false;
        setStepBusy(false);
      }
    },
    [run],
  );

  const onStreetPress = useCallback(
    (id: string) => {
      const st = s.streets.find((x) => x.id === id);
      if (!st) return;
      if (!st.done) void markOne(id);
      else setSheet({ street: id, done: false });
    },
    [s.streets, markOne],
  );

  const [reason, setReason] = useState<FinishReason | null>(null);
  const finish = useMutation({
    mutationFn: async (why: FinishReason | undefined) => {
      // Navbatdagi ko'cha belgilari avval yuborilsin (yakunlangan sessiyaga 409 bo'lmasin).
      let cap: ReturnType<typeof setTimeout> | undefined;
      await Promise.all([
        Promise.race([
          flushNow().catch(() => {}),
          new Promise<void>((resolve) => {
            cap = setTimeout(resolve, FINISH_FLUSH_MS);
          }),
        ]),
        flushTrack(),
      ]);
      if (cap) clearTimeout(cap);
      // Navbat bo'shamadi (tarmoq yo'q / server xatosi): yakunlasak, kechroq
      // yuborilgan ko'cha belgilari 409 bilan jim yo'qolardi.
      if (hasPendingForSession(s.id)) throw new Error('queued-actions');
      return finishSession(s.id, why);
    },
    onSuccess: (done) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      qc.setQueryData(sessionKeys.detail(done.id), done);
      qc.setQueryData(sessionKeys.active(plate), null);
      void qc.invalidateQueries({ queryKey: ['driver', 'shift', plate] });
      void qc.invalidateQueries({ queryKey: sessionKeys.list(plate) });
      setSheet(null);
      router.replace({ pathname: '/driver/sessions/[id]', params: { id: done.id, done: '1' } });
    },
    onError: (err) => {
      // 409 = sessiya allaqachon yakunlangan (kontrakt: finish idempotent emas)
      // — xato emas, xulosa ekraniga o'tamiz.
      if (httpStatus(err) === 409) {
        qc.setQueryData(sessionKeys.active(plate), null);
        void qc.invalidateQueries({ queryKey: ['driver', 'shift', plate] });
        void qc.invalidateQueries({ queryKey: sessionKeys.list(plate) });
        setSheet(null);
        router.replace({ pathname: '/driver/sessions/[id]', params: { id: s.id, done: '1' } });
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(httpStatus(err) ? serverMessage(err) ?? t.serverErrSub : t.needsOnline);
    },
  });

  // ── Xarita holati bosqichga qarab ────────────────────────────────────────
  const onLandfillLeg = phase === 'to_landfill' || phase === 'at_landfill';
  const streetEntry = toStreet ? guide?.entry ?? null : null;
  const target = useMemo(() => {
    if (phase === 'to_landfill' && lf) return { ...lf.center, tone: 'amber' as const };
    if (phase === 'returning' && mahallaCenter) return { ...mahallaCenter, tone: 'brand' as const };
    if (streetEntry) return { ...streetEntry, tone: 'brand' as const };
    return null;
  }, [phase, lf, mahallaCenter, streetEntry]);
  const route = useMemo(
    () => (target && origin && phase !== 'at_landfill' ? [origin, { lat: target.lat, lng: target.lng }] : null),
    [target, origin, phase],
  );
  const center = mahallaCenter ? toLatLng(mahallaCenter) : vehicleLL ?? DEFAULT_CENTER;
  const fitPadding = useMemo(() => ({ top: insets.top + 120, right: 40, bottom: 40, left: 40 }), [insets.top]);

  // Poligonga va qaytishda — haqiqiy yo'l, ilovaning o'z xaritasida.
  const roadDest = useStablePt(target?.lat, target?.lng);
  const road = useRoadRoute(origin, roadDest, focused, phonePt ? motion?.accuracy ?? null : null);

  // Burilishlar ovozi — poligonga, qaytishda va keyingi ko'chaga borishda.
  const voiceOn = useVoiceEnabled();
  const announcer = useRef(createAnnouncer());
  useEffect(() => {
    if (!focused || !road.exact || !road.progress || !road.routeKey) return;
    const cue = announcer.current({
      routeId: road.routeKey,
      leftM: road.progress.leftM,
      next: road.progress.next,
      speed: motion?.speed ?? null,
      off: road.off,
      now: Date.now(),
    });
    if (cue) sayCue(cue, baseLang(getAppearance().lang));
  }, [focused, road.exact, road.progress, road.routeKey, road.off, motion?.speed]);
  useEffect(() => {
    if (!focused) stopVoice();
    return () => stopVoice();
  }, [focused]);
  const guideKm = toStreet && origin && guide?.entry ? (road.progress ? road.progress.leftM : haversineKm(origin, guide.entry) * 1000) : null;
  // Asosiy tugmalar doim 'lg' (54) — keksa haydovchi uchun; joy ixcham ekranda
  // ko'cha soni shriftidan (30) olinadi.
  const btnSize = 'lg';
  const heroSize = compact ? 'lg' : 'xl';

  // ── Pastki panel mazmuni ─────────────────────────────────────────────────
  let panel: React.ReactNode;
  if (phase === 'working') {
    panel = (
      <>
        {guide?.skipped.length ? (
          <View accessibilityRole="alert" className="mb-2 flex-row items-center rounded-dmd bg-warnSoft px-3 py-2">
            <Ionicons name="alert-circle" size={18} color={drv.warnInk} />
            <Text className="ml-2 flex-1 font-m700 text-[14px]" style={{ color: drv.warnInk }} numberOfLines={1}>
              {tf('skippedStreets', { n: guide.skipped.length })}
            </Text>
          </View>
        ) : null}
        {guideStreet ? (
          <View className="mb-2 flex-row items-center">
            <Ionicons name={guide?.onTarget ? 'arrow-up-circle' : 'navigate-circle'} size={22} color={drv.brandInk} />
            <Text className="ml-2 flex-1 font-m700 text-[15px] text-dink" numberOfLines={1}>
              {guideStreet.name}
            </Text>
            {guideKm != null ? <Text className="ml-2 font-m800 text-[15px] text-brandInk">{turnDistance(guideKm)}</Text> : null}
          </View>
        ) : guide?.allDone && s.streetsTotal > 0 ? (
          <View className="mb-2 flex-row items-center">
            <Ionicons name="checkmark-circle" size={22} color={drv.brandInk} />
            <Text className="ml-2 flex-1 font-m700 text-[15px] text-brandInk">{t.allStreetsPassed}</Text>
          </View>
        ) : null}
        {/* Bitta savolga javob: nechta ko'cha qoldi. */}
        {s.streetsTotal > 0 ? (
          <>
            <View className="flex-row items-baseline">
              <Text className="font-m800 text-brandInk" style={{ fontSize: compact ? 30 : 38, lineHeight: compact ? 36 : 44 }}>
                {s.streetsDone}
              </Text>
              <Text className="ml-2 font-m700 text-[17px] text-dink">
                / {s.streetsTotal} {t.streetsDoneOf}
              </Text>
            </View>
            <View className="mt-2">
              <ProgressBar value={s.progress} height={12} />
            </View>
          </>
        ) : null}
        {s.streetsTotal === 0 || !canEdit ? (
          <Text className="mt-1 text-center font-m600 text-[14px] leading-[19px] text-ink2">
            {s.streetsTotal === 0 ? t.noStreetsSession : t.viewOnly}
          </Text>
        ) : null}
        {canEdit ? (
          <>
            {/* Asosiy tugma bitta: ko'cha qolgan bo'lsa — belgilash, tugagan bo'lsa — yakunlash. */}
            {s.streets.length > 0 ? (
              <View className="mt-3">
                <Pulse active={!canFinish}>
                <DButton
                  label={t.streetListBtn}
                  variant={canFinish ? 'outline' : undefined}
                  size={btnSize}
                  icon="checkmark-circle-outline"
                  haptic={false}
                  onPress={() => setSheet('streets')}
                />
                </Pulse>
              </View>
            ) : null}
            <View className="mt-2.5 flex-row gap-2.5">
              <View className="flex-1">
                <DButton label={t.vehicleFullShort} variant="warnOutline" size={btnSize} icon="bus-outline" onPress={() => setSheet('full')} />
              </View>
              <View className="flex-1">
                <DButton
                  label={t.breakdownBtn}
                  variant="dangerOutline"
                  size={btnSize}
                  icon="warning-outline"
                  onPress={() => router.push({ pathname: '/driver/report', params: { mode: 'breakdown' } })}
                />
              </View>
            </View>
            <View className="mt-2.5">
              <Pulse active={canFinish}>
              <DButton
                label={t.finishWork}
                variant={canFinish ? undefined : 'outline'}
                size={btnSize}
                icon="flag-outline"
                onPress={() => {
                  setError(null);
                  setReason(null);
                  // Ko'cha qolgan bo'lsa — avval sabab so'raladi (yopiq ko'cha
                  // uchun yolg'on belgilashga majburlamaslik).
                  setSheet(canFinish ? 'finish' : 'finishEarly');
                }}
              />
              </Pulse>
            </View>
          </>
        ) : null}
      </>
    );
  } else if ((phase === 'to_landfill' && lf?.inside) || phase === 'at_landfill') {
    const arrived = phase === 'at_landfill';
    panel = dumped ? (
      <>
        <PanelHero compact={compact} icon="checkmark" title={t.dumpedTitle} sub={t.dumpedSub} />
        {canEdit ? (
          <View className="pt-3">
            <Pulse active={!stepBusy}><DButton label={t.returnBtn} size={heroSize} icon="arrow-undo" loading={stepBusy} onPress={() => void runStep(() => act('return'))} /></Pulse>
          </View>
        ) : null}
      </>
    ) : (
      <>
        <PanelHero compact={compact} icon="location" title={t.atLandfillTitle} sub={t.atLandfillSub} />
        {canEdit ? (
          <View className="pt-3">
            <Pulse active={!stepBusy}>
            <DButton
              label={t.dumpedBtn}
              size={heroSize}
              icon="trash-outline"
              loading={stepBusy}
              onPress={() =>
                void runStep(async () => {
                  if (!arrived) {
                    const r = await act('arrive');
                    if (r.result === 'failed') return r;
                  }
                  return act('dumped');
                })
              }
            />
            </Pulse>
          </View>
        ) : null}
      </>
    );
  } else if (phase === 'to_landfill') {
    panel = (
      <>
        <RoadMetrics road={road} />
        <BusyLine text={t.headingLandfill} />
        <Text className="-mt-1.5 text-center font-m600 text-[14px] text-ink2" numberOfLines={2}>
          {t.progressKept}
        </Text>
        {canEdit ? (
          <View className="mt-2.5">
            <Pulse active={!stepBusy}><DButton label={t.arrivedLandfillBtn} size={btnSize} icon="flag-outline" loading={stepBusy} onPress={() => void runStep(() => act('arrive'))} /></Pulse>
          </View>
        ) : null}
      </>
    );
  } else {
    panel = (
      <>
        <RoadMetrics road={road} />
        <BusyLine text={tf('returningTo', { name: nameText(s.mahallaName) })} />
        {canEdit ? (
          <View className="mt-1">
            <Pulse><DButton label={t.arrivedAreaBtn} size={btnSize} icon="flag-outline" onPress={() => setSheet('returned')} /></Pulse>
          </View>
        ) : null}
      </>
    );
  }

  // Tepada bitta karta: qayerdaman / qayerga ketyapman. Foiz pastki panelda.
  const card = onLandfillLeg
    ? { eyebrow: t.mapTarget, color: drv.warn, title: lf?.name ?? t.headingLandfill }
    : phase === 'returning'
      ? { eyebrow: t.mapTarget, color: drv.brandInk, title: nameText(s.mahallaName) }
      : guideStreet && guide
        ? {
            eyebrow: guide.onTarget ? t.onStreet : guide.skipped.includes(guideStreet.id) ? t.returnStreet : t.nextStreet,
            color: guide.onTarget ? drv.brandInk : drv.warnInk,
            title: guideStreet.name,
          }
        : { eyebrow: fmtPlate(s.plate), color: drv.ink2, title: nameText(s.mahallaName) };

  const streetSheet = sheet && typeof sheet === 'object' ? sheet : null;
  const streetName = streetSheet ? s.streets.find((x) => x.id === streetSheet.street)?.name ?? '' : '';

  return (
    <View className="flex-1" style={{ backgroundColor: drv.track }}>
      <StatusBar style="light" />

      {/* Xarita — to'liq ekran; pastki panel USTIGA (absolute) chiqadi. Xarita
          panelning yumaloq burchagi ostigacha cho'ziladi, Google logotipi
          ko'rinib turadi. */}
      <View className="absolute left-0 top-0" style={{ right: mapRight, bottom: split ? 0 : Math.max(0, panelH - 24) }}>
        <MapCanvas
          center={center}
          live={[]}
          saved={[]}
          boundary={phase === 'at_landfill' ? [] : boundary}
          streets={onLandfillLeg ? [] : streets}
          onStreetPress={phase === 'working' && canEdit ? onStreetPress : undefined}
          vehicle={vehicleLL}
          vehicleTone={onLandfillLeg ? 'amber' : 'brand'}
          me={me}
          target={target}
          route={route}
          road={road.map}
          onRoutes={road.onRoutes}
          onRouteSelect={road.onSelect}
          zone={onLandfillLeg ? lfZone : null}
          zoomControl={false}
          fitPadding={fitPadding}
          fitKey={`${s.id}:${phase}:${recenter}:${vehiclePt ? 1 : 0}:${boundary.length}:${lfZone?.boundary ? 1 : 0}:${road.exact ? 1 : 0}`}
        />
      </View>

      {/* Status bar foni (maketdagi to'q sysbar) */}
      <View className="absolute left-0 right-0 top-0 bg-dark" style={{ height: insets.top }} />

      {/* Tepa: bosh sahifa + faol hudud kartasi + mashina pill, ostida banner */}
      <View pointerEvents="box-none" className="absolute left-3.5" style={{ top: insets.top + 10, right: mapRight + 14 }}>
        <View pointerEvents="box-none" className="flex-row items-start">
          <PillButton
            icon="chevron-back"
            label={t.back}
            hint={t.goHome}
            onPress={() => router.dismissTo('/driver')}
            style={{ marginRight: 8 }}
          />
          <View pointerEvents="box-none" className="flex-1 flex-row">
            {road.progress && road.exact && road.progress.next.meters < 1500 ? (
              <TurnCard progress={road.progress} />
            ) : (
              <MapCard eyebrow={card.eyebrow} eyebrowColor={card.color} title={card.title} />
            )}
          </View>
        </View>
        <View pointerEvents="box-none" className="mt-2">
          <QueueBanner floating stale={active.isError} />
        </View>
      </View>

      {/* Markazlash — panel ustida, o'ngda (Google zoom tugmalari o'chirilgan) */}
      <PillButton
        icon="locate"
        label={t.recenterShort}
        hint={t.recenter}
        onPress={() => setRecenter((n) => n + 1)}
        style={{ position: 'absolute', right: mapRight + 14, bottom: (split ? insets.bottom : panelH) + 12 }}
      />

      {/* Ovoz — chapda, markazlash tugmasi qarshisida */}
      <PillButton
        icon={voiceOn ? 'volume-high' : 'volume-mute'}
        label={voiceOn ? t.voiceOn : t.voiceOff}
        hint={voiceOn ? t.voiceHintOn : t.voiceHintOff}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setVoiceEnabled(!voiceOn);
        }}
        style={{ position: 'absolute', left: 14, bottom: (split ? insets.bottom : panelH) + 12 }}
      />

      {/* Pastki panel (maketdagi .actionbar.map-actions > .bottom-panel) */}
      {split ? (
        // Yotiq planshet: xarita chapda, amallar o'ngda (xaritani yopmaydi).
        <View className="absolute bottom-0 right-0 top-0 border-l border-dline bg-surface" style={{ width: mapRight, paddingTop: insets.top }}>
          <ScrollView
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', padding: 20, paddingRight: 20 + insets.right, paddingBottom: insets.bottom + 20 }}
            showsVerticalScrollIndicator={false}
          >
            <View className="mb-4">
              <TruckLink state={link} discountedKm={s.gps?.discountedKm} onFix={track.fix} />
            </View>
            {panel}
          </ScrollView>
        </View>
      ) : (
      <View
        onLayout={(e) => setPanelH(Math.round(e.nativeEvent.layout.height))}
        className={`absolute bottom-0 left-0 right-0 rounded-t-[24px] bg-surface px-4 ${compact ? 'pt-2.5' : 'pt-3.5'}`}
        style={{
          paddingBottom: insets.bottom + (compact ? 10 : 14),
          shadowColor: drv.dark,
          shadowOpacity: 0.14,
          shadowRadius: 30,
          shadowOffset: { width: 0, height: -8 },
          elevation: 12,
        }}
      >
        <View className="w-full self-center" style={{ maxWidth: 680 }}>
        <View className={compact ? 'mb-2' : 'mb-3'}>
          <TruckLink state={link} discountedKm={s.gps?.discountedKm} compact={compact} onFix={track.fix} />
        </View>
        {panel}
        </View>
      </View>
      )}

      {toast.node}

      {/* Mashina to'ldi → poligonga */}
      <Sheet open={sheet === 'full'} onClose={() => setSheet(null)} icon="bus-outline" tone="amber" title={t.fullTitle}>
        <View className="mt-3.5 rounded-dlg border border-warnLine bg-warnSoft p-4">
          <Text className="font-m600 text-[14px] leading-[20px] text-warnInk">{t.fullNote}</Text>
        </View>
        <View className="mt-3.5 flex-row items-center justify-between px-1">
          <Text className="mr-3 flex-1 font-m600 text-[15px] text-ink2" numberOfLines={2}>
            {nameText(s.mahallaName)}
          </Text>
          <Text className="font-m800 text-[15px] text-brandInk">
            {s.streetsTotal > 0 ? tf('pctDone', { n: pct }) : ''}
          </Text>
        </View>
        <View className="pt-4">
          <DButton
            label={t.goLandfill}
            size="xl"
            icon="navigate"
            onPress={() => {
              setSheet(null);
              void runStep(() => act('depart', lf?.id));
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>

      {/* Ishni yakunlash (faqat 100% yoki ko'chasiz mahalla) */}
      <Sheet open={sheet === 'finish'} onClose={() => setSheet(null)} icon="checkmark" tone="green" title={t.finishTitle}>
        <DCard className="mt-3.5 px-[18px] py-1">
          <SumRow k={t.areaRow} v={nameText(s.mahallaName)} />
          <SumRow k={t.streetsRow} v={`${s.streetsDone} / ${s.streetsTotal}`} />
          <SumRow k={t.progress} v={pctText(s.progress, s.streetsTotal)} accent last />
        </DCard>
        <ErrorLine text={error} />
        <View className="pt-4">
          <DButton label={t.finishYes} size="xl" loading={finish.isPending} onPress={() => finish.mutate(undefined)} />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>

      {/* Ko'chalar ro'yxati — xaritasiz belgilash */}
      <Sheet open={sheet === 'streets'} onClose={() => setSheet(null)} icon="list" tone="green" title={t.streetListTitle}>
        <Text className="mb-1 mt-2 text-center font-m600 text-[14px] leading-[20px] text-ink2">
          {s.streetsDone} / {s.streetsTotal} · {t.streetListHint}
        </Text>
        <View className="mt-2 gap-2">
          {[...s.streets]
            // Joyi o'zgarmaydi: bosilgan ko'cha pastga "qochib" ketmasin. 2, 10 — raqam tartibida.
            .sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }))
            .map((st) => {
              const checking = st.done && st.verified === false;
              return (
              <Pressable
                key={st.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: st.done }}
                accessibilityLabel={st.name}
                onPress={() => {
                  if (st.done) setSheet({ street: st.id, done: false });
                  else void markOne(st.id);
                }}
                className="min-h-[58px] flex-row items-center rounded-dmd border-[1.5px] px-4 py-2 active:opacity-80"
                style={{
                  borderColor: checking ? drv.warn : st.done ? drv.brandInk : drv.line,
                  backgroundColor: checking ? drv.warnSoft : st.done ? drv.accentSoft : drv.surface,
                }}
              >
                <Ionicons
                  name={checking ? 'time' : st.done ? 'checkmark-circle' : 'ellipse-outline'}
                  size={26}
                  color={checking ? drv.warn : st.done ? drv.brandInk : drv.ink3}
                />
                <Text
                  className="ml-3 flex-1 font-m700 text-[16px] leading-[20px]"
                  style={{ color: checking ? drv.warnInk : st.done ? drv.accentInk : drv.ink }}
                  numberOfLines={2}
                >
                  {st.name}
                </Text>
                {st.done ? (
                  <Text className="ml-2 font-m700 text-[14px]" style={{ color: checking ? drv.warnInk : drv.accentInk }}>
                    {checking ? t.streetCheckWord : t.streetDoneWord}
                  </Text>
                ) : null}
              </Pressable>
              );
            })}
        </View>
        <View className="pt-4">
          <DButton label={t.close} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
        </View>
      </Sheet>

      {/* Ko'chalar qoldi → sabab tanlab yakunlash */}
      <Sheet
        open={sheet === 'finishEarly'}
        onClose={() => setSheet(null)}
        icon="alert"
        tone="amber"
        title={tf('finishLeft', { n: remaining })}
      >
        {unverified > 0 ? (
          <View className="mt-3 flex-row items-center rounded-dmd px-3.5 py-3" style={{ backgroundColor: drv.warnSoft }}>
            <Ionicons name="time" size={22} color={drv.warn} />
            <Text className="ml-2.5 flex-1 font-m700 text-[14px] leading-[20px]" style={{ color: drv.warnInk }}>
              {tf('unverifiedLeft', { n: unverified })}
            </Text>
          </View>
        ) : null}
        <Text className="mb-1 mt-2 text-center font-m700 text-[16px] text-ink">{t.finishEarlyAsk}</Text>
        <View accessibilityRole="radiogroup" className="mt-2 gap-2">
          {FINISH_REASONS.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable
                key={r.key}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={r.label}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setReason(r.key);
                }}
                className="min-h-[58px] flex-row items-center rounded-dmd border-[1.5px] px-4 active:opacity-80"
                style={{
                  borderColor: on ? drv.brandInk : drv.line,
                  backgroundColor: on ? drv.accentSoft : drv.surface,
                }}
              >
                <Ionicons name={r.icon} size={24} color={on ? drv.brandInk : drv.ink2} />
                <Text className="ml-3 flex-1 font-m700 text-[16px]" style={{ color: on ? drv.accentInk : drv.ink }}>
                  {r.label}
                </Text>
                {on ? <Ionicons name="checkmark-circle" size={24} color={drv.brandInk} /> : null}
              </Pressable>
            );
          })}
        </View>
        <ErrorLine text={error} />
        <View className="pt-4">
          <DButton
            label={t.finishWork}
            size="xl"
            icon="checkmark"
            dimmed={!reason}
            loading={finish.isPending}
            onPress={() => {
              if (!reason) {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                setError(t.finishEarlyPick);
                return;
              }
              setError(null);
              finish.mutate(reason);
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.continueWork} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>

      {/* Hududga qaytdingiz → davom ettirish */}
      <Sheet open={sheet === 'returned'} onClose={() => setSheet(null)} icon="location" tone="green" title={t.returnedTitle}>
        <Text className="mb-0.5 mt-2 text-center font-m600 text-[14px] text-ink2">{t.returnedSub}</Text>
        <View className="mt-4 flex-row gap-2.5">
          <Metric value={pctText(s.progress, s.streetsTotal)} label={t.savedWord} accent />
          <Metric value={`${s.streetsDone} / ${s.streetsTotal}`} label={t.streetWord} />
        </View>
        <View className="pt-4">
          <DButton
            label={t.continueWork}
            size="xl"
            icon="play"
            onPress={() => {
              setSheet(null);
              void runStep(() => act('resume'));
            }}
          />
        </View>
      </Sheet>

      {/* Bajarilgan ko'cha belgisini bekor qilish */}
      <Sheet open={!!streetSheet} onClose={() => setSheet(null)} icon="arrow-undo" tone="amber" title={t.unmarkTitle}>
        {streetName ? (
          <Text className="mt-2 text-center font-m700 text-[15px] text-ink2" numberOfLines={2}>
            {streetName}
          </Text>
        ) : null}
        <View className="pt-4">
          <DButton
            label={t.unmarkYes}
            variant="warnOutline"
            size="lg"
            onPress={() => {
              const target2 = streetSheet;
              setSheet(null);
              if (target2) void run(() => markStreet(target2.street, target2.done));
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

export default function SessionScreen() {
  const { scheme } = useAppearance();
  const { vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const q = useActiveSession(plate, { poll: true });
  const session = q.session;

  // Boshqa qurilmada / dispetcher yakunlagan bo'lsa — xulosa ekraniga.
  useEffect(() => {
    if (session?.status === 'finished') {
      router.replace({ pathname: '/driver/sessions/[id]', params: { id: session.id, done: '1' } });
    }
  }, [session?.status, session?.id]);

  if (q.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-dbg">
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <ActivityIndicator color={drv.brandInk} size="large" />
      </View>
    );
  }
  if (!session || session.status !== 'active') {
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style="light" />
        <AppBar title={t.noActiveTitle} onBack={() => router.dismissTo('/driver')} />
        <View className="flex-1 justify-center p-4">
        <DCard>
          {q.isError ? (
            <StateView icon="warning-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => q.refetch()} />
          ) : (
            <StateView icon="play-circle-outline" tone="gray" title={t.noActiveTitle} text={t.noActiveSub} />
          )}
          <View className="px-6 pb-6">
            <DButton label={t.toHome} variant="outline" size="lg" icon="home-outline" haptic={false} onPress={() => router.dismissTo('/driver')} />
          </View>
        </DCard>
        </View>
      </View>
    );
  }
  return <SessionView key={session.id} session={session} plate={plate} />;
}
