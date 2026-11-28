// Boshqaruv bosh sahifasi. Bir qarashda ikki savolga javob beradi:
// 1) bugun ish qanchalik bajarildi (to'q yashil tepa qism, "bo'yalayotgan yo'l"),
// 2) kimga mening yordamim kerak (faqat noldan farqli muammolar).
// Bo'limlar pastda bitta guruh ro'yxatda.
import React, { useCallback } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { adminKeys, fetchManagedVehicles, fetchSummary, tashkentDate, type DispatchSummary } from '@/api/admin';
import { useAuth } from '@/lib/auth';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { BrandLogo, HazardBand } from '@/components/drv';
import { AttentionRow, PaintedRoad, SectionRow, VehicleRow } from '@/components/admin-ui';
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
      hitSlop={4}
      className="h-12 w-12 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
    >
      <Ionicons name={icon} size={22} color={drv.white} />
    </Pressable>
  );
}

function HeroFigure({ value, label, last }: { value: number; label: string; last?: boolean }) {
  useAppearance();
  return (
    <View className={`flex-1 ${last ? '' : 'border-r border-white/15'} pr-3`} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text className="font-m800 text-[22px] leading-[26px] text-white">{value}</Text>
      <Text className="mt-0.5 font-m600 text-[13px] leading-[17px] text-white/70" numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

function DayHero({ s }: { s: DispatchSummary }) {
  useAppearance();
  const pct = s.plannedStops ? Math.round((s.doneStops / s.plannedStops) * 100) : 0;
  return (
    <>
      <View className="flex-row items-end justify-between">
        <View
          className="flex-row items-baseline"
          accessible
          accessibilityLabel={`${t.adminStopsDone}: ${s.doneStops} / ${s.plannedStops}`}
        >
          <Text className="font-m800 text-[56px] leading-[60px] text-white" style={{ letterSpacing: -1.5 }}>
            {s.doneStops}
          </Text>
          <Text className="ml-2 font-m700 text-[22px] text-white/60">{tf('adminOfTotal', { n: s.plannedStops })}</Text>
        </View>
        <Text className="mb-2 font-m800 text-[20px]" style={{ color: drv.accent }}>
          {pct}%
        </Text>
      </View>
      <Text className="mb-3 font-m600 text-[15px] text-white/80">{t.adminStopsDone}</Text>
      <PaintedRoad value={s.plannedStops ? s.doneStops / s.plannedStops : 0} />
      <View className="mt-5 flex-row gap-3">
        <HeroFigure value={s.activeSessions} label={t.adminActive} />
        <HeroFigure value={s.finishedSessions} label={t.adminFinished} />
        <HeroFigure value={s.landfillTrips} label={t.adminTrips} last />
      </View>
    </>
  );
}

export default function AdminHome() {
  useAppearance();
  const insets = useSafeAreaInsets();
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
  const openVehicles = () => router.push('/admin/vehicles');
  const calm = s && !s.openReports && !s.vehiclesNoSignal && waiting.length === 0;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      {/* Tepadan tortilganda ochiladigan joy ham to'q yashil bo'lsin. */}
      <View pointerEvents="none" className="absolute left-0 right-0 top-0 bg-dark" style={{ height: '45%' }} />
      <ScrollView
        style={{ backgroundColor: 'transparent' }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24, backgroundColor: drv.bg }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} colors={[drv.brandInk]} tintColor={drv.accent} />}
      >
        <View className="bg-dark px-4 pb-7" style={{ paddingTop: insets.top + 12 }}>
          <View className="w-full self-center" style={{ maxWidth: 728 }}>
            <View className="mb-6 flex-row items-center">
              <View className="flex-1">
                <BrandLogo size="sm" />
              </View>
              <View className="flex-row gap-2">
                {multi ? <HeaderButton icon="apps" label={t.chooseModule} onPress={() => router.replace('/modules')} /> : null}
                <HeaderButton icon="settings-outline" label={t.settingsTitle} onPress={() => router.push('/settings')} />
                <HeaderButton icon="log-out-outline" label={t.signOut} onPress={signOut} />
              </View>
            </View>

            <Text className="font-m600 text-[14px] text-white/70">
              {weekdayFull(WEEK[day.getUTCDay()])}, {date.split('-').reverse().join('.')}
            </Text>
            <Text accessibilityRole="header" className="mb-4 mt-0.5 font-m800 text-[24px] leading-[30px] text-white">
              {t.adminTitle}
            </Text>

            {summary.isLoading && !s ? (
              <ActivityIndicator color={drv.accent} style={{ marginVertical: 32 }} />
            ) : summary.isError && !s ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => summary.refetch()}
                className="flex-row items-center rounded-dmd bg-white/10 px-4 py-3.5 active:bg-white/20"
              >
                <Ionicons name="cloud-offline-outline" size={22} color={drv.white} />
                <Text className="ml-2.5 flex-1 font-m700 text-[15px] text-white">{t.loadFailed}</Text>
                <Text className="font-m800 text-[15px]" style={{ color: drv.accent }}>
                  {t.retry}
                </Text>
              </Pressable>
            ) : s ? (
              <DayHero s={s} />
            ) : null}
          </View>
        </View>
        <HazardBand />

        <View className="w-full self-center px-4 pt-6" style={{ maxWidth: 760 }}>
          {s ? (
            <>
              <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[18px] text-dink">
                {t.adminAttention}
              </Text>
              {calm ? (
                <>
                  <AttentionRow icon="checkmark-circle" tone="green" text={t.adminAllClear} />
                  {s.phoneGps > 0 ? (
                    <AttentionRow icon="phone-portrait-outline" tone="blue" text={tf('adminPhoneGpsRow', { n: s.phoneGps })} />
                  ) : null}
                </>
              ) : (
                <>
                  {s.openReports > 0 ? (
                    <AttentionRow icon="warning" tone="red" text={tf('adminReportsRow', { n: s.openReports })} />
                  ) : null}
                  {s.vehiclesNoSignal > 0 ? (
                    <AttentionRow
                      icon="cellular-outline"
                      tone="amber"
                      text={tf('adminNoSignalRow', { n: s.vehiclesNoSignal })}
                      onPress={openVehicles}
                    />
                  ) : null}
                  {s.phoneGps > 0 ? (
                    <AttentionRow icon="phone-portrait-outline" tone="blue" text={tf('adminPhoneGpsRow', { n: s.phoneGps })} />
                  ) : null}
                  {waiting.length > 0 ? (
                    <>
                      <Text className="mb-2 mt-2 font-m700 text-[15px] text-ink2">{tf('adminWaiting', { n: waiting.length })}</Text>
                      {waiting.map((v) => (
                        <VehicleRow key={v.plate} v={v} onPress={() => router.push({ pathname: '/admin/vehicle/[plate]', params: { plate: v.plate } })} />
                      ))}
                    </>
                  ) : null}
                </>
              )}
            </>
          ) : null}

          <Text accessibilityRole="header" className="mb-2.5 mt-6 font-m800 text-[18px] text-dink">
            {t.adminSections}
          </Text>
          <View className="overflow-hidden rounded-dlg border border-dline bg-surface">
            <SectionRow first icon="bus-outline" title={t.adminVehicles} sub={t.adminVehiclesSub} badge={unreadTotal} onPress={openVehicles} />
            {user?.canSvod ? (
              <SectionRow icon="document-text-outline" title={t.adminSvod} sub={t.adminSvodSub} onPress={() => router.push('/admin/svod')} />
            ) : null}
            {user?.canMap ? (
              <SectionRow icon="map-outline" title={t.mapperCardTitle} sub={t.mapperCardSub} onPress={() => router.push('/mapper')} />
            ) : null}
            {user?.canDrive ? (
              <SectionRow icon="speedometer-outline" title={t.adminDriverMode} sub={t.adminDriverModeSub} onPress={() => router.push('/driver')} />
            ) : null}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
