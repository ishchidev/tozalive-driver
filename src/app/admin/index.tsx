// Boshqaruv bosh sahifasi: bugungi kun holati (viloyat yoki o'z tumani),
// yangi xabar yozgan haydovchilar va bo'limlar.
import React, { useCallback } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { adminKeys, fetchManagedVehicles, fetchSummary, tashkentDate } from '@/api/admin';
import { useAuth } from '@/lib/auth';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { AppBar, BrandLogo, ProgressBar } from '@/components/drv';
import { ActionTile, StatTile, VehicleRow } from '@/components/admin-ui';
import { drv } from '@/theme/tokens';
import { t, tf, weekdayFull } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function HeaderButton({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-12 w-12 items-center justify-center rounded-xl bg-white/15 active:opacity-70"
    >
      <Ionicons name={icon} size={22} color={drv.white} />
    </Pressable>
  );
}

export default function AdminHome() {
  useAppearance();
  const { user, signOut } = useAuth();
  const date = tashkentDate();
  const summary = useQuery({ queryKey: adminKeys.summary(date), queryFn: () => fetchSummary(date), refetchInterval: 30_000 });
  const vehicles = useQuery({ queryKey: adminKeys.vehicles(''), queryFn: () => fetchManagedVehicles(''), refetchInterval: 20_000 });
  const pull = usePullRefresh(useCallback(() => Promise.all([summary.refetch(), vehicles.refetch()]), [summary, vehicles]));

  const s = summary.data;
  const unreadTotal = (vehicles.data ?? []).reduce((n, v) => n + v.unread, 0);
  const waiting = (vehicles.data ?? []).filter((v) => v.unread > 0).slice(0, 5);
  const multi = [user?.canDrive, user?.canMap, user?.canManage].filter(Boolean).length > 1;
  const day = new Date(`${date}T12:00:00Z`);

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        right={
          <View className="flex-row gap-2">
            {multi ? <HeaderButton icon="apps" label={t.chooseModule} onPress={() => router.replace('/modules')} /> : null}
            <HeaderButton icon="settings-outline" label={t.settingsTitle} onPress={() => router.push('/settings')} />
            <HeaderButton icon="log-out-outline" label={t.signOut} onPress={signOut} />
          </View>
        }
      >
        <BrandLogo size="sm" />
      </AppBar>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} colors={[drv.brandInk]} tintColor={drv.accent} />}
      >
        <Text className="font-m600 text-[14px] text-ink2">
          {weekdayFull(WEEK[day.getUTCDay()])}, {date.split('-').reverse().join('.')}
        </Text>
        <Text accessibilityRole="header" className="mb-3 mt-0.5 font-m800 text-[22px] text-dink">
          {t.adminTitle}
        </Text>

        {summary.isLoading && !s ? (
          <ActivityIndicator color={drv.brandInk} style={{ marginVertical: 24 }} />
        ) : summary.isError && !s ? (
          <Pressable onPress={() => summary.refetch()} className="mb-3 rounded-dmd bg-dangerSoft px-4 py-3">
            <Text className="font-m700 text-[14px] text-dangerInk">{t.loadFailed} · {t.retry}</Text>
          </Pressable>
        ) : s ? (
          <>
            <View className="mb-2.5 rounded-dmd border border-dline bg-surface p-3.5">
              <View className="mb-2 flex-row items-end justify-between">
                <Text className="font-m700 text-[15px] text-dink">{t.adminStopsDone}</Text>
                <Text className="font-m800 text-[20px] text-brandInk">
                  {s.doneStops}/{s.plannedStops}
                </Text>
              </View>
              <ProgressBar value={s.plannedStops ? s.doneStops / s.plannedStops : 0} height={10} />
            </View>
            <View className="mb-2.5 flex-row gap-2.5">
              <StatTile icon="play-circle" value={s.activeSessions} label={t.adminActive} tone="green" />
              <StatTile icon="flag" value={s.finishedSessions} label={t.adminFinished} tone="blue" />
              <StatTile icon="trash" value={s.landfillTrips} label={t.adminTrips} tone="gray" />
            </View>
            <View className="mb-4 flex-row gap-2.5">
              <StatTile icon="warning" value={s.openReports} label={t.adminReports} tone={s.openReports ? 'red' : 'gray'} />
              <StatTile icon="cellular" value={s.vehiclesNoSignal} label={t.adminNoSignal} tone={s.vehiclesNoSignal ? 'amber' : 'gray'} />
              <StatTile icon="phone-portrait" value={s.phoneGps} label={t.adminPhoneGps} tone="gray" />
            </View>
          </>
        ) : null}

        <ActionTile
          icon="bus"
          title={t.adminVehicles}
          sub={t.adminVehiclesSub}
          badge={unreadTotal}
          onPress={() => router.push('/admin/vehicles')}
        />
        {user?.canSvod ? (
          <ActionTile icon="document-text" title={t.adminSvod} sub={t.adminSvodSub} onPress={() => router.push('/admin/svod')} />
        ) : null}
        {user?.canMap ? (
          <ActionTile icon="map" title={t.mapperCardTitle} sub={t.mapperCardSub} onPress={() => router.push('/mapper')} />
        ) : null}
        {user?.canDrive ? (
          <ActionTile icon="speedometer" title={t.adminDriverMode} sub={t.adminDriverModeSub} onPress={() => router.push('/driver')} />
        ) : null}

        {waiting.length > 0 ? (
          <>
            <Text accessibilityRole="header" className="mb-2 mt-4 font-m800 text-[17px] text-dink">
              {tf('adminWaiting', { n: waiting.length })}
            </Text>
            {waiting.map((v) => (
              <VehicleRow key={v.plate} v={v} onPress={() => router.push({ pathname: '/admin/vehicle/[plate]', params: { plate: v.plate } })} />
            ))}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
