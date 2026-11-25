import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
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
import { RoadMetrics } from '@/components/road';
import { useRoadRoute } from '@/lib/use-road-route';
import {
  AppBar,
  BusyLine,
  DButton,
  DCard,
  GpsPill,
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
import { useActiveSession, useLiveSeconds, type ActOutcome } from '@/lib/use-session';
import { useMyLocation } from '@/lib/use-my-location';
import { useTracking } from '@/lib/tracking/use-tracking';
import { flushTrack } from '@/lib/tracking/tracker';
import { isNotCounting, linkState } from '@/lib/tracking/link-state';
import { pointInRings, ringsCenter, toLatLng, useStablePt, validPt, type Pt } from '@/lib/geo';
import { fmtKm, fmtPlate, fmtWork, pctOf, pctText } from '@/lib/format';
import { DEFAULT_CENTER, drv } from '@/theme/tokens';
import { t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { useLayout } from '@/components/layout';

/** Qisqa ekran (masalan 360×640): panel ixchamlashadi. */
const COMPACT_H = 700;
/** Chiqindixona qadamidan keyin tugmalar shuncha vaqt band turadi (ikki marta bosishdan himoya). */
const STEP_HOLD_MS = 800;

/** Ko'chalar qolganda yakunlash sabablari — ikonka + so'z, bitta bosishda tanlanadi. */
const FINISH_REASONS: { key: FinishReason; icon: React.ComponentProps<typeof Ionicons>['name']; label: string }[] = [
  { key: 'road_closed', icon: 'close-circle-outline', get label() { return t.reasonRoadClosed; } },
  { key: 'no_access', icon: 'remove-circle-outline', get label() { return t.reasonNoAccess; } },
  { key: 'vehicle_broken', icon: 'construct-outline', get label() { return t.reasonVehicleBroken; } },
  { key: 'other', icon: 'ellipsis-horizontal-circle-outline', get label() { return t.reasonOther; } },
];

/** km + jonli ish vaqti bitta qatorda — faqat shu kichik komponent har soniyada qayta chiziladi. */
function InlineStats({ km, base, baseAt, running }: { km: number; base: number; baseAt: number; running: boolean }) {
  useAppearance();
  const secs = useLiveSeconds(base, baseAt, running);
  return (
    <Text className="mt-2 text-center font-m700 text-[14px] text-ink2" numberOfLines={1}>
      <Text className="text-dink">{fmtKm(km)}</Text> {t.kmTravelled} · <Text className="text-dink">{fmtWork(secs, { h: t.hoursWord, m: t.minShort })}</Text>
    </Text>
  );
}

function ErrorLine({ text }: { text: string | null }) {
  useAppearance();
  if (!text) return null;
  return (
    <View accessibilityRole="alert" className="mt-2.5 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-2.5">
      <Ionicons name="alert-circle" size={17} color={drv.danger} />
      <Text className="ml-2 flex-1 font-m600 text-[15px] text-dangerInk">{text}</Text>
    </View>
  );
}

function PanelHero({ icon, title, sub, compact }: { icon: 'location' | 'checkmark'; title: string; sub: string; compact: boolean }) {
  useAppearance();
  return (
    <View className="items-center pt-1">
      <PopIcon icon={icon} size={compact ? 44 : 56} bg={drv.accentSoft} color={drv.brandInk} />
      <Text accessibilityRole="header" className="mt-3 text-center font-m800 text-[21px] leading-[28px] text-dink">
        {title}
      </Text>
      <Text className="mb-1 mt-1 text-center font-m600 text-[15px] text-ink2">{sub}</Text>
    </View>
  );
}

type SheetKind = null | 'full' | 'finish' | 'finishEarly' | 'returned' | 'streets' | { street: string; done: boolean };

function SessionView({ session, plate }: { session: WorkSession; plate: string }) {
  useAppearance();
  const insets = useSafeAreaInsets();
  const { height, width, split, sideWidth } = useLayout();
  const compact = height < COMPACT_H;
  const focused = useIsFocused();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const { flushNow, hasPendingForSession } = useOfflineQueue();
  const active = useActiveSession(plate, { poll: true });
  const { dumped, act, markStreet, dataUpdatedAt, refetch: refetchActive } = active;
  const s = active.session ?? session;
  const phase = s.phase;
  const { me } = useMyLocation(focused);
  const track = useTracking();
  // Ish kuni oqimida javob faqat SHU sessiyaniki bo'lsa ishlatiladi.
  const ack = track.owner === s.id || track.ack?.sessionId === s.id ? track.ack : null;
  const link = linkState(s.gps, ack, track.blocked);
  const alarm = isNotCounting(link);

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
  const origin = useMemo<Pt | null>(
    () => vehiclePt ?? (me ? { lat: me.latitude, lng: me.longitude } : null),
    [vehiclePt, me],
  );

  const mahallaCenter = useMemo<Pt | null>(() => {
    const c = mahalla.data?.mahalla.center;
    if (c) return { lat: c.latitude, lng: c.longitude };
    return ringsCenter(boundary) ?? ringsCenter(s.streets.map((st) => st.coordinates));
  }, [mahalla.data?.mahalla.center, boundary, s.streets]);

  const streets = useMemo<MapSessionStreet[]>(
    () => s.streets.map((st) => ({ id: st.id, path: st.coordinates, done: st.done && st.verified !== false })),
    [s.streets],
  );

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
      await Promise.all([flushNow(), flushTrack()]);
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
  const target = useMemo(() => {
    if (phase === 'to_landfill' && lf) return { ...lf.center, tone: 'amber' as const };
    if (phase === 'returning' && mahallaCenter) return { ...mahallaCenter, tone: 'brand' as const };
    return null;
  }, [phase, lf, mahallaCenter]);
  const route = useMemo(
    () => (target && origin && phase !== 'at_landfill' ? [origin, { lat: target.lat, lng: target.lng }] : null),
    [target, origin, phase],
  );
  const center = mahallaCenter ? toLatLng(mahallaCenter) : vehicleLL ?? DEFAULT_CENTER;
  const fitPadding = useMemo(() => ({ top: insets.top + 120, right: 40, bottom: 40, left: 40 }), [insets.top]);

  // Poligonga va qaytishda — haqiqiy yo'l, ilovaning o'z xaritasida.
  const roadDest = useStablePt(target?.lat, target?.lng);
  const road = useRoadRoute(origin, roadDest, focused);
  const btnSize = compact ? 'md' : 'lg';
  const heroSize = compact ? 'lg' : 'xl';

  // ── Pastki panel mazmuni ─────────────────────────────────────────────────
  let panel: React.ReactNode;
  if (phase === 'working') {
    panel = (
      <>
        <View className="flex-row items-end justify-between">
          <Text
            className="font-m800 text-dink"
            style={{ fontSize: compact ? 28 : 36, lineHeight: compact ? 34 : 42, letterSpacing: -0.5 }}
          >
            {pctText(s.progress, s.streetsTotal)}
          </Text>
          <Text className="mb-1 font-m700 text-[17px] text-dink">
            <Text className="text-brandInk">{s.streetsDone}</Text> / {s.streetsTotal} {t.streetWord}
          </Text>
        </View>
        <View className={compact ? 'mt-1.5' : 'mt-2'}>
          <ProgressBar value={s.progress} height={compact ? 10 : 12} />
        </View>
        <InlineStats km={s.distanceKm} base={s.workSeconds} baseAt={dataUpdatedAt} running={s.status === 'active'} />
        {alarm || (compact && link !== 'truck' && link !== 'phone') ? null : (
        <Text
          className={`${compact ? 'mt-1.5' : 'mt-2.5'} text-center font-m600 text-[14px] leading-[19px] text-ink2`}
          numberOfLines={compact ? 1 : 2}
        >
          {s.streetsTotal === 0 ? t.noStreetsSession : canEdit ? t.tapStreetHint : t.viewOnly}
        </Text>
        )}
        {canEdit ? (
          <>
            {s.streets.length > 0 ? (
              // Xarita ochilmasa yoki chiziqni bosish qiyin bo'lsa — ro'yxatdan belgilanadi.
              <View className={compact ? 'mt-2' : 'mt-2.5'}>
                <DButton label={t.streetListBtn} variant="outline" size={btnSize} icon="list" haptic={false} onPress={() => setSheet('streets')} />
              </View>
            ) : null}
            <View className={`${compact ? 'mt-2' : 'mt-2.5'} flex-row gap-[9px]`}>
              <View className="flex-1">
                <DButton label={t.vehicleFull} variant="warnOutline" size={btnSize} icon="bus-outline" onPress={() => setSheet('full')} />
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
            <View className="mt-[9px]">
              <DButton
                label={t.finishWork}
                                size={btnSize}
                icon="checkmark"
                onPress={() => {
                  setError(null);
                  setReason(null);
                  // Ko'cha qolgan bo'lsa — avval sabab so'raladi (yopiq ko'cha
                  // uchun yolg'on belgilashga majburlamaslik).
                  setSheet(canFinish ? 'finish' : 'finishEarly');
                }}
              />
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
            <DButton label={t.returnBtn} size={heroSize} icon="arrow-undo" loading={stepBusy} onPress={() => void runStep(() => act('return'))} />
          </View>
        ) : null}
      </>
    ) : (
      <>
        <PanelHero compact={compact} icon="location" title={t.atLandfillTitle} sub={t.atLandfillSub} />
        {canEdit ? (
          <View className="pt-3">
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
          </View>
        ) : null}
      </>
    );
  } else if (phase === 'to_landfill') {
    panel = (
      <>
        <RoadMetrics road={road} kmLabel={t.kmToLandfill} />
        <BusyLine text={t.headingLandfill} />
        <Text className="-mt-1.5 text-center font-m600 text-[14px] text-ink2" numberOfLines={2}>
          {t.progressKept}
        </Text>
        {canEdit ? (
          <View className="mt-2.5">
            <DButton label={t.arrivedLandfillBtn} variant="outline" size={btnSize} icon="flag-outline" loading={stepBusy} onPress={() => void runStep(() => act('arrive'))} />
          </View>
        ) : null}
      </>
    );
  } else {
    panel = (
      <>
        <RoadMetrics road={road} />
        <BusyLine text={tf('returningTo', { name: s.mahallaName })} />
        {canEdit ? (
          <View className="mt-1">
            <DButton label={t.arrivedAreaBtn} variant="outline" size={btnSize} icon="flag-outline" onPress={() => setSheet('returned')} />
          </View>
        ) : null}
      </>
    );
  }

  const cardEyebrow =
    phase === 'working'
      ? { text: t.activeArea, color: drv.ink2 }
      : phase === 'returning'
        ? { text: t.progressSaved, color: drv.brandInk }
        : { text: t.pausedLabel, color: drv.warn };
  const cardTitle =
    phase === 'working'
      ? s.mahallaName
      : phase === 'returning'
        ? s.streetsTotal > 0 ? `${pct}% · ${s.streetsDone}/${s.streetsTotal} ${t.streetWord}` : s.mahallaName
        : s.streetsTotal > 0 ? `${s.mahallaName} · ${tf('pctSaved', { n: pct })}` : s.mahallaName;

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
          <View pointerEvents="box-none" className="flex-1 flex-row items-start justify-between">
            <MapCard eyebrow={cardEyebrow.text} eyebrowColor={cardEyebrow.color} title={cardTitle} />
            {/* Tor ekranda mahalla nomi muhimroq; GPS holati pastdagi panelda. */}
            {width >= 380 ? <GpsPill label={fmtPlate(s.plate)} live={!alarm && (link === 'truck' || link === 'phone')} /> : null}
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
          <Text className="font-m600 text-[15px] leading-[22px] text-warnInk">{t.fullNote}</Text>
        </View>
        <View className="mt-3.5 flex-row items-center justify-between px-1">
          <Text className="mr-3 flex-1 font-m600 text-[16px] text-ink2" numberOfLines={2}>
            {s.mahallaName}
          </Text>
          <Text className="font-m800 text-[16px] text-brandInk">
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
          <SumRow k={t.areaRow} v={s.mahallaName} />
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
        <Text className="mb-1 mt-2 text-center font-m600 text-[15px] leading-[21px] text-ink2">
          {s.streetsDone} / {s.streetsTotal} · {t.streetListHint}
        </Text>
        <View className="mt-2 gap-2">
          {[...s.streets]
            .sort((x, y) => Number(x.done) - Number(y.done))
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
                  className="ml-3 flex-1 font-m700 text-[17px] leading-[22px]"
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
            <Text className="ml-2.5 flex-1 font-m700 text-[15px] leading-[21px]" style={{ color: drv.warnInk }}>
              {tf('unverifiedLeft', { n: unverified })}
            </Text>
          </View>
        ) : null}
        <Text className="mb-1 mt-2 text-center font-m700 text-[17px] text-ink">{t.finishEarlyAsk}</Text>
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
                <Text className="ml-3 flex-1 font-m700 text-[17px]" style={{ color: on ? drv.accentInk : drv.ink }}>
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
        <Text className="mb-0.5 mt-2 text-center font-m600 text-[15px] text-ink2">{t.returnedSub}</Text>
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
          <Text className="mt-2 text-center font-m700 text-[16px] text-ink2" numberOfLines={2}>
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
  useAppearance();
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
