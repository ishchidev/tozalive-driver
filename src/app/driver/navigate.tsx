import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { driverKeys, fetchMahallaMap } from '@/api/driver';
import { httpStatus, serverMessage, sessionKeys, startSession } from '@/api/session';
import { MapCanvas } from '@/components/MapCanvas';
import {
  BottomPanel,
  BusyLine,
  DButton,
  DCard,
  GpsPill,
  MapCard,
  Metric,
  Sheet,
  PillButton,
  StateView,
} from '@/components/drv';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useShift } from '@/lib/use-shift';
import { openSessionScreen, useActiveSession } from '@/lib/use-session';
import { useMyLocation } from '@/lib/use-my-location';
import {
  clockAfter,
  etaMinutes,
  haversineKm,
  metersToRings,
  pointInRings,
  ringsCenter,
  roadKm,
  toLatLng,
  toPt,
  useStablePt,
  validPt,
  type Pt,
} from '@/lib/geo';
import { fmtKm } from '@/lib/format';
import { DEFAULT_CENTER, drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

/** Chegara bo'lmasa — markazdan shu radius ichida "hududga kirdi" deb olinadi. */
const ARRIVE_RADIUS_KM = 0.3;
/** Server bilan bir xil: chegaradan shu masofagacha ishni boshlash mumkin. */
const ON_SITE_BUFFER_M = 150;

export default function NavigateToArea() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ sid: string }>();
  const sid = String(params.sid ?? '');
  const { vehicle: selected } = useSelectedVehicle();
  const plate = selected?.plate ?? '';
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;

  const shift = useShift(plate, { refetchInterval: 60000 });
  const stop = shift.stops.find((s) => s.mahallaServiceId === sid) ?? null;
  const mahallaId = stop?.mahallaId ?? null;

  const map = useQuery({
    queryKey: driverKeys.mahallaMap(mahallaId ?? '', plate),
    queryFn: () => fetchMahallaMap(mahallaId as string, plate),
    enabled: !!mahallaId && !!plate,
    refetchInterval: focused ? 10000 : false,
    refetchIntervalInBackground: false,
  });
  const { me, blocked: gpsBlocked, fix: fixGps } = useMyLocation(focused);

  const boundary = useMemo(() => map.data?.mahalla.boundary ?? [], [map.data?.mahalla.boundary]);
  const name = stop?.mahallaName ?? map.data?.mahalla.nomi ?? '';

  // Manzil: smena to'xtashi markazi → mahalla markazi → chegara o'rtasi.
  const fallback = ringsCenter(boundary);
  const dLat = stop?.center?.lat ?? map.data?.mahalla.center?.latitude ?? fallback?.lat;
  const dLng = stop?.center?.lng ?? map.data?.mahalla.center?.longitude ?? fallback?.lng;
  const dest = useStablePt(dLat, dLng);

  const vehiclePt = useStablePt(map.data?.vehicle?.lat, map.data?.vehicle?.lng);
  const mePt = useMemo<Pt | null>(() => (me ? toPt(me) : null), [me]);
  const phonePt = validPt(mePt) ? mePt : null;
  // Masofa/vaqt: haydovchi telefoni ustun (u qayerda bo'lsa — o'sha), bo'lmasa mashina GPS'i.
  const origin = useMemo<Pt | null>(
    () => phonePt ?? (validPt(vehiclePt) ? vehiclePt : null),
    [phonePt, vehiclePt],
  );

  const straightKm = origin && dest ? haversineKm(origin, dest) : null;
  const km = straightKm != null ? roadKm(straightKm) : null;
  const minutes = km != null ? etaMinutes(km) : null;

  // "Hududdasiz" FAQAT telefon joylashuvi bo'yicha: mashina hududda turib,
  // haydovchi boshqa joydan ishni boshlay olmasin (server ham tekshiradi).
  const phoneKm = phonePt && dest ? haversineKm(phonePt, dest) : null;
  const inside = !phonePt
    ? false
    : boundary.length
      ? pointInRings(phonePt, boundary)
      : phoneKm != null && phoneKm <= ARRIVE_RADIUS_KM;
  // Server chegaradan ON_SITE_BUFFER_M ichida ham boshlatadi (chegara ko'chasi,
  // GPS xatosi) — tugma ham shu qoidaga amal qiladi, aks holda haydovchi
  // joyida turib rad etiladi.
  const awayM = phonePt && boundary.length ? metersToRings(phonePt, boundary) : null;
  /** Telefon hududdan aniq uzoqda (chegara bor) — boshlash tugmasi xira. */
  const awayFromArea = awayM != null && awayM > ON_SITE_BUFFER_M;
  /** Chegara bor, lekin telefon joylashuvi yo'q — GPS yoqish kerak. */
  const needPhoneGps = !phonePt && boundary.length > 0;
  const [awayNote, setAwayNote] = useState(false);
  /** Xizmat qatori xaritadagi mahallaga bog'lanmagan yoki chegarasi yo'q —
   *  hududni tekshirib bo'lmaydi, server ishni boshlatmaydi. */
  const unmapped = !mahallaId || (map.isSuccess && boundary.length === 0);

  // "Hududga kirdingiz" — GPS aniqlaganda bir marta avtomatik, yoki qo'lda.
  const [sheet, setSheet] = useState<null | 'gps' | 'manual'>(null);
  const autoShown = useRef(false);
  useEffect(() => {
    if (inside && !unmapped && !autoShown.current && focused) {
      autoShown.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSheet('gps');
    }
  }, [inside, unmapped, focused]);

  const [error, setError] = useState<string | null>(null);
  /** 409 — boshqa mahallada faol sessiya bor: xabar + "davom ettirish" taklifi. */
  const [conflict, setConflict] = useState(false);
  // Boshqa mahallada ochiq ish bo'lsa — "Boshlash" o'rniga darhol "Faol ishni
  // ochish" (aks holda haydovchi bosadi va 409 xatosini ko'radi).
  const { session: openSession } = useActiveSession(plate);
  const busyElsewhere = !!openSession && openSession.mahallaServiceId !== sid;
  const showConflict = conflict || busyElsewhere;
  const start = useMutation({
    mutationFn: () =>
      startSession({
        plate,
        mahallaServiceId: sid,
        // Faqat telefon joylashuvi — server shu nuqtani mahalla chegarasi bilan solishtiradi.
        ...(phonePt ? { lat: phonePt.lat, lng: phonePt.lng } : {}),
      }),
    onSuccess: (session) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      qc.setQueryData(sessionKeys.active(plate), session);
      void qc.invalidateQueries({ queryKey: ['driver', 'shift', plate] });
      void qc.invalidateQueries({ queryKey: sessionKeys.list(plate) });
      setSheet(null);
      openSessionScreen();
    },
    onError: (err) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const status = httpStatus(err);
      setConflict(status === 409);
      if (status === 409) void qc.invalidateQueries({ queryKey: sessionKeys.active(plate) });
      setError(status ? serverMessage(err) ?? t.serverErrSub : t.needsOnline);
    },
  });

  const openExternal = () => {
    if (!dest) return;
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}&travelmode=driving`).catch(() => {});
  };

  const target = useMemo(() => (dest ? { ...dest, tone: 'brand' as const } : null), [dest]);
  const route = useMemo(() => (origin && dest ? [origin, dest] : null), [origin, dest]);
  const vehicleLL = useMemo(() => (vehiclePt ? toLatLng(vehiclePt) : null), [vehiclePt]);
  const center = dest ? toLatLng(dest) : origin ? toLatLng(origin) : DEFAULT_CENTER;

  if (!shift.data && shift.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-dbg">
        <ActivityIndicator color={drv.brand} size="large" />
      </View>
    );
  }
  if (!stop) {
    return (
      <View className="flex-1 justify-center bg-dbg p-4" style={{ paddingTop: insets.top }}>
        <DCard>
          <StateView
            icon="search-outline"
            title={shift.isError ? t.serverErrTitle : t.taskNotFoundTitle}
            text={shift.isError ? t.serverErrSub : t.taskNotFoundSub}
            action={t.toHome}
            actionIcon="home"
            onAction={() => router.back()}
          />
        </DCard>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <View className="bg-dark" style={{ height: insets.top }} />

      <View className="flex-1" style={{ backgroundColor: '#E7EEE7' }}>
        <MapCanvas
          center={center}
          live={[]}
          saved={[]}
          boundary={boundary}
          vehicle={vehicleLL}
          vehicleTone="brand"
          me={me}
          target={target}
          route={route}
          fitKey={`${sid}:${dest ? 1 : 0}:${origin ? 1 : 0}`}
        />
        <View pointerEvents="box-none" className="absolute left-3.5 right-3.5 top-3.5 flex-row items-start justify-between">
          <MapCard eyebrow={t.mapTarget} title={name} />
          <GpsPill label={vehiclePt ? t.mapGpsLive : t.mapGpsNone} live={!!vehiclePt} />
        </View>
        {dest ? (
          <PillButton
            icon="navigate"
            label={t.showRoute}
            hint={t.openInGoogleMaps}
            onPress={openExternal}
            style={{ position: 'absolute', right: 14, bottom: 36 }}
          />
        ) : null}
      </View>

      <BottomPanel>
        <View className="flex-row gap-2.5">
          <Metric center accent value={km != null ? fmtKm(km) : '—'} label={t.kmLeft} />
          <Metric center value={minutes ?? '—'} label={t.minutesUnit} />
          <Metric center value={minutes != null ? clockAfter(minutes) : '—'} label={t.arriveAt} />
        </View>
        {dest ? (
          <>
            <BusyLine text={`${name} ${t.headingToSuffix}`} />
            <Text className="-mt-1.5 text-center font-m600 text-[14px] text-ink2">{t.estNote}</Text>
          </>
        ) : (
          <Text className="py-3 text-center font-m600 text-[15px] text-ink2">{t.locationUnknown}</Text>
        )}
        {canEdit && unmapped ? (
          <View accessibilityRole="alert" className="mt-3 flex-row items-center rounded-dmd bg-warnSoft px-3.5 py-3">
            <Ionicons name="map-outline" size={20} color={drv.warnInk} />
            <Text className="ml-2.5 flex-1 font-m700 text-[15px] leading-[21px]" style={{ color: drv.warnInk }}>
              {t.unmappedArea}
            </Text>
          </View>
        ) : canEdit && gpsBlocked && !phonePt ? (
          // Joylashuvsiz server ishni boshlatmaydi — sabab va bitta tuzatish tugmasi.
          <View className="mt-3">
            <View accessibilityRole="alert" className="mb-2.5 flex-row items-center rounded-dmd bg-warnSoft px-3.5 py-3">
              <Ionicons name="location-outline" size={22} color={drv.warnInk} />
              <Text className="ml-2.5 flex-1 font-m700 text-[15px] leading-[21px]" style={{ color: drv.warnInk }}>
                {gpsBlocked === 'off' ? t.gpsOffNote : t.gpsPermissionNote}
              </Text>
            </View>
            <DButton
              label={gpsBlocked === 'off' ? t.gpsTurnOn : t.gpsAllow}
              size="xl"
              icon="location"
              onPress={fixGps}
            />
          </View>
        ) : canEdit ? (
          <View className="mt-3">
            <DButton
              label={t.arrivedManual}
              size="xl"
              icon="flag"
              dimmed={awayFromArea}
              onPress={() => {
                if (awayFromArea) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                  setAwayNote(true);
                  return;
                }
                setSheet('manual');
              }}
            />
            {awayFromArea && awayNote ? (
              <Text accessibilityRole="alert" className="mt-2 text-center font-m700 text-[15px] leading-[21px]" style={{ color: drv.dangerInk }}>
                {t.notInAreaPrefix} {awayM != null ? `${fmtKm(roadKm(awayM / 1000))} km` : ''} {t.notInAreaSuffix}
              </Text>
            ) : needPhoneGps ? (
              <Text className="mt-2 text-center font-m600 text-[14px] leading-[20px] text-ink2">{t.gettingLocation}</Text>
            ) : null}
          </View>
        ) : null}
        <DButton label={t.cancelRoute} variant="ghost" size="md" haptic={false} onPress={() => router.back()} />
      </BottomPanel>

      <Sheet
        open={!!sheet}
        onClose={() => {
          setSheet(null);
          setError(null);
          setConflict(false);
        }}
        icon="location"
        tone="green"
        title={`${name} ${t.enteredSuffix}`}
      >
        <Text className="mb-0.5 mt-2 text-center font-m600 text-[15px] text-ink2">
          {sheet === 'gps' ? t.enteredSubGps : t.enteredSubManual}
        </Text>
        <View className="mt-4 flex-row gap-2.5">
          <Metric value={stop.streetCount ?? '—'} label={t.streetsUnit} />
          <Metric value={stop.streetKm != null ? fmtKm(stop.streetKm) : '—'} label={t.kmRouteUnit} />
        </View>
        {error ? (
          <View accessibilityRole="alert" className="mt-3 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-3">
            <Ionicons name="alert-circle" size={17} color={drv.danger} />
            <Text className="ml-2 flex-1 font-m600 text-[15px] text-[#B02A2A]">{error}</Text>
          </View>
        ) : null}
        <View className="pt-4">
          {busyElsewhere && !error ? (
            <Text className="mb-2.5 text-center font-m600 text-[15px] leading-[21px]" style={{ color: drv.warnInk }}>
              {openSession?.mahallaName} — {t.statusActive}
            </Text>
          ) : null}
          {showConflict ? (
            <DButton
              label={t.openActiveSession}
              size="xl"
              icon="play"
              onPress={() => {
                setSheet(null);
                setConflict(false);
                setError(null);
                openSessionScreen();
              }}
            />
          ) : canEdit ? (
            <>
            <View className="mb-3 flex-row items-start rounded-dmd px-3.5 py-3" style={{ backgroundColor: drv.infoSoft }}>
              <Ionicons name="location" size={20} color={drv.info} style={{ marginTop: 1 }} />
              <Text className="ml-2.5 flex-1 font-m600 text-[15px] leading-[21px]" style={{ color: drv.infoInk }}>
                {t.trackConsent}
              </Text>
            </View>
            <DButton
              label={t.startWork}
              size="xl"
              icon="play"
              loading={start.isPending}
              onPress={() => {
                setError(null);
                setConflict(false);
                start.mutate();
              }}
            />
            </>
          ) : (
            <Text className="text-center font-m600 text-[15px] text-ink2">{t.viewOnly}</Text>
          )}
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
