import React, { useCallback } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchSession, sessionKeys, type WorkSession } from '@/api/session';
import { fmtDateLong, fmtKm, fmtPlate, fmtWork, pctOf, pctText } from '@/lib/format';
import { AppBar, Chip, DButton, DCard, StateView, SuccessHero, SumRow } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { MONTHS_LONG, t } from '@/lib/i18n';

const NO_STREETS = t.noStreetsShort.charAt(0).toUpperCase() + t.noStreetsShort.slice(1);

/** Yo'l manbai va hisoblanmagan yo'l — haydovchi dispetcher bilan bir xil raqamni ko'radi. */
function GpsRows({ s }: { s: WorkSession }) {
  if (!s.gps) return null;
  return (
    <>
      {s.gps.source === 'phone' ? <SumRow k={t.gpsSourceRow} v={t.gpsSourcePhone} /> : null}
      {s.gps.discountedKm >= 0.1 ? <SumRow k={t.notCountedRow} v={`${fmtKm(s.gps.discountedKm)} km`} /> : null}
    </>
  );
}

function Rows({ s }: { s: WorkSession }) {
  return (
    <>
      <SumRow k={t.areaRow} v={s.mahallaName} />
      {s.streetsTotal > 0 ? (
        <>
          <SumRow k={t.servicedStreets} v={`${s.streetsDone} / ${s.streetsTotal}`} />
          <SumRow k={t.progress} v={pctText(s.progress, s.streetsTotal)} accent />
        </>
      ) : (
        <SumRow k={t.servicedStreets} v={NO_STREETS} />
      )}
      <SumRow k={t.distanceTravelled} v={`${fmtKm(s.distanceKm)} km`} />
      <SumRow k={t.workTimeRow} v={fmtWork(s.workSeconds, { h: t.hoursWord, m: t.minLong })} />
      <SumRow k={t.landfillTripsRow} v={`${s.landfillTrips} ${t.timesUnit}`} />
      <GpsRows s={s} />
      <SumRow k={t.vehicleLine} v={fmtPlate(s.plate)} last />
    </>
  );
}

export default function SessionDetail() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string; done?: string }>();
  const id = String(params.id ?? '');
  const summary = params.done === '1';

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: sessionKeys.detail(id),
    queryFn: () => fetchSession(id),
    enabled: !!id,
  });

  // Xulosadan "orqaga" = bosh sahifa (yakunlangan sessiya ekraniga qaytmaydi).
  const toHome = useCallback(() => router.dismissTo('/driver'), []);
  useFocusEffect(
    useCallback(() => {
      if (!summary) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        toHome();
        return true;
      });
      return () => sub.remove();
    }, [summary, toHome]),
  );

  if (isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-dbg">
        <ActivityIndicator color={drv.brand} size="large" />
      </View>
    );
  }
  if (isError || !data) {
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style="light" />
        <AppBar title={t.historyTitle} onBack={summary ? toHome : () => router.back()} />
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView
              icon="search-outline"
              tone="gray"
              title={isError ? t.serverErrTitle : t.taskNotFoundTitle}
              text={isError ? t.serverErrSub : t.taskNotFoundSub}
              action={t.retry}
              onAction={() => refetch()}
            />
          </DCard>
        </View>
      </View>
    );
  }

  const pct = pctOf(data.progress);

  if (summary) {
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          <SuccessHero title={t.workFinished} sub={`${data.mahallaName} · ${data.streetsTotal > 0 ? `${pct}${t.pctDoneSuffix}` : t.noStreetsShort}`} />
          <View className="p-4">
            <DCard className="px-[18px] py-1">
              <Rows s={data} />
            </DCard>
            <View className="pt-4">
              <DButton label={t.toHome} size="xl" icon="home" onPress={toHome} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const finished = data.status === 'finished';
  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={data.mahallaName} sub={fmtDateLong(data.serviceDate, MONTHS_LONG)} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
        <DCard className="px-[18px] pb-1 pt-[18px]">
          <View className="mb-1.5 flex-row items-start justify-between">
            <Text className="mr-3 flex-1 font-m700 text-[21px] leading-[28px] text-[#0E1A13]" numberOfLines={3}>
              {data.mahallaName}
            </Text>
            <Chip label={finished ? t.statusFinished : t.statusActiveShort} tone={finished ? 'green' : 'amber'} />
          </View>
          {data.streetsTotal > 0 ? (
            <>
              <SumRow k={t.streetsRow} v={`${data.streetsDone} / ${data.streetsTotal}`} />
              <SumRow k={t.progress} v={pctText(data.progress, data.streetsTotal)} accent />
            </>
          ) : (
            // "0 / 0" va "—" o'rniga — mahalla ko'chalari hali xaritada yo'q.
            <SumRow k={t.streetsRow} v={NO_STREETS} />
          )}
          <SumRow k={t.distanceRow} v={`${fmtKm(data.distanceKm)} km`} />
          <SumRow k={t.workTimeRow} v={fmtWork(data.workSeconds, { h: t.hoursWord, m: t.minLong })} />
          <SumRow k={t.landfillTripsRow} v={`${data.landfillTrips} ${t.timesUnit}`} />
          <GpsRows s={data} />
          <SumRow k={t.vehicleLine} v={fmtPlate(data.plate)} last />
        </DCard>
        {!finished ? (
          <View className="mt-4">
            <DButton label={t.continueWork} size="xl" icon="play" onPress={() => router.replace('/driver/session')} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}
