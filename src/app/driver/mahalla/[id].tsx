import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { driverKeys, fetchMahallaMap } from '@/api/driver';
import type { LatLng } from '@/api/mapping';
import { MapCanvas } from '@/components/MapCanvas';
import { AppBar, BottomPanel, Chip, DButton, Metric, StateView } from '@/components/drv';
import { useAuth } from '@/lib/auth';
import { useShift } from '@/lib/use-shift';
import { openSessionScreen, useActiveSession } from '@/lib/use-session';
import { useMyLocation } from '@/lib/use-my-location';
import { fmtKm } from '@/lib/format';
import { DEFAULT_CENTER, drv, drvShadow } from '@/theme/tokens';
import { t } from '@/lib/i18n';

/** DRV-03 — topshiriq tafsilotlari: mahalla chegarasi + xizmat ko'chalari +
 *  mashina, pastda metrikalar va "HUDUDGA BORISH". Haftalik marshrutdan
 *  (boshqa kun) ochilsa — faqat ko'rish + tashqi navigatsiya. */
export default function AssignmentDetails() {
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ id: string; plate?: string; name?: string; sid?: string }>();
  const mahallaId = String(params.id);
  const plate = params.plate ? String(params.plate) : '';
  const serviceId = params.sid ? String(params.sid) : undefined;
  const fallbackName = params.name ? String(params.name) : t.mahallaMapTitle;
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const [recenter, setRecenter] = useState(0);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: driverKeys.mahallaMap(mahallaId, plate || undefined),
    queryFn: () => fetchMahallaMap(mahallaId, plate || undefined),
    refetchInterval: focused ? 10000 : false,
    refetchIntervalInBackground: false,
  });
  const shift = useShift(plate, { refetchInterval: 60000 });
  const stop = serviceId ? shift.stops.find((s) => s.mahallaServiceId === serviceId) ?? null : null;
  const { session } = useActiveSession(plate);
  const sessionHere = !!session && session.mahallaServiceId === serviceId;
  const { me } = useMyLocation(focused);

  const vLat = data?.vehicle?.lat;
  const vLng = data?.vehicle?.lng;
  const vehicle = useMemo<LatLng | null>(
    () => (vLat != null && vLng != null ? { latitude: vLat, longitude: vLng } : null),
    [vLat, vLng],
  );
  const center: LatLng = data?.mahalla.center ?? vehicle ?? me ?? DEFAULT_CENTER;
  const streets = useMemo(() => data?.streets ?? [], [data?.streets]);
  const totalKm = stop?.streetKm ?? streets.reduce((sum, s) => sum + (s.lengthMeters || 0), 0) / 1000;
  const streetCount = stop?.streetCount ?? streets.length;
  const name = data?.mahalla.nomi ?? stop?.mahallaName ?? fallbackName;

  const openDirections = () => {
    const c = data?.mahalla.center;
    const dest = c
      ? `${c.latitude},${c.longitude}`
      : encodeURIComponent([name, data?.mahalla.tuman, 'Surxondaryo'].filter(Boolean).join(', '));
    Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`).catch(() => {});
  };

  const chip = sessionHere
    ? { label: t.statusActive, tone: 'amber' as const }
    : stop
      ? stop.done
        ? { label: t.statusDone, tone: 'green' as const }
        : { label: t.statusReady, tone: 'green' as const }
      : null;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={name} sub={t.assignSub} onBack={() => router.back()} />

      <View className="flex-1" style={{ backgroundColor: '#E7EEE7' }}>
        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={drv.brand} size="large" />
          </View>
        ) : isError ? (
          <View className="flex-1 justify-center bg-dbg px-4 pb-6">
            <StateView icon="cloud-offline-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
          </View>
        ) : (
          <>
            <MapCanvas
              center={center}
              live={[]}
              saved={streets}
              boundary={data?.mahalla.boundary ?? []}
              vehicle={vehicle}
              vehicleTone="brand"
              me={me}
              fitKey={`${mahallaId}:${recenter}`}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.recenter}
              onPress={() => setRecenter((n) => n + 1)}
              className="absolute right-3.5 h-12 w-12 items-center justify-center rounded-full bg-white active:opacity-80"
              style={[{ bottom: 36 }, drvShadow.md]}
            >
              <Ionicons name="locate" size={21} color={drv.ink} />
            </Pressable>
          </>
        )}
      </View>

      <BottomPanel>
        <View className="flex-row items-start justify-between">
          <View className="mr-3 flex-1">
            <Text className="font-m800 text-[18px] leading-[23px] text-[#0E1A13]" numberOfLines={2}>
              {name}
            </Text>
            {data?.mahalla.tuman ? (
              <Text className="mt-0.5 font-m600 text-[12.5px] text-ink2" numberOfLines={1}>
                {data.mahalla.tuman}
              </Text>
            ) : null}
          </View>
          {chip ? <Chip label={chip.label} tone={chip.tone} /> : null}
        </View>

        {/* 0 ko'cha / 0 km — mahalla hali xaritalanmagan: nollar o'rniga izoh
            (bosh sahifadagi topshiriq kartasi bilan bir xil). */}
        {streetCount > 0 || totalKm > 0 ? (
          <View className="mt-3 flex-row gap-2.5">
            <Metric value={streetCount} label={t.streetsCap} />
            <Metric value={totalKm > 0 ? fmtKm(totalKm) : '—'} label={t.kmRouteUnit} />
          </View>
        ) : (
          <View className="mt-3 flex-row items-center rounded-dmd bg-dbg px-3.5 py-3">
            <Ionicons name="map-outline" size={18} color={drv.ink2} />
            <Text className="ml-2.5 flex-1 font-m500 text-[13px] leading-[18px] text-ink2">{t.noRouteYet}</Text>
          </View>
        )}

        {!vehicle && !isLoading ? (
          <View className="mt-2.5 flex-row items-center">
            <Ionicons name="alert-circle-outline" size={14} color={drv.ink2} />
            <Text className="ml-1.5 flex-1 font-m600 text-[12px] text-ink2">{t.mapVehicleOffline}</Text>
          </View>
        ) : null}

        <View className="pt-3.5">
          {sessionHere ? (
            <DButton label={t.continueWork} size="xl" icon="play" onPress={openSessionScreen} />
          ) : stop && !stop.done && canEdit && !session ? (
            <DButton
              label={t.goToArea}
              size="xl"
              icon="location"
              onPress={() => router.push({ pathname: '/driver/navigate', params: { sid: stop.mahallaServiceId } })}
            />
          ) : null}
          <DButton label={t.directionsCta} variant="ghost" size="md" icon="navigate-outline" haptic={false} onPress={openDirections} />
        </View>
      </BottomPanel>
    </View>
  );
}
