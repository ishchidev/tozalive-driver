import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { driverKeys, fetchSchedule, type WeekDay } from '@/api/driver';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { AppBar, Chip, DCard, Metric, StateView } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { fmtPlate } from '@/lib/format';

const WEEK_DAYS: WeekDay[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_SHORT: Record<WeekDay, string> = {
  mon: t.wd_mon, tue: t.wd_tue, wed: t.wd_wed, thu: t.wd_thu, fri: t.wd_fri, sat: t.wd_sat, sun: t.wd_sun,
};
const DAY_FULL: Record<WeekDay, string> = {
  mon: t.df_mon, tue: t.df_tue, wed: t.df_wed, thu: t.df_thu, fri: t.df_fri, sat: t.df_sat, sun: t.df_sun,
};

function todayWeekDay(): WeekDay {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tashkent', weekday: 'short' }).format(new Date());
  const code = wd.slice(0, 3).toLowerCase();
  return (WEEK_DAYS as string[]).includes(code) ? (code as WeekDay) : 'mon';
}

function DriverScheduleScreen() {
  const insets = useSafeAreaInsets();
  const { ready, vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const today = todayWeekDay();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: driverKeys.schedule(plate),
    queryFn: () => fetchSchedule(plate),
    enabled: !!plate,
  });

  const week = useMemo(() => data?.week ?? [], [data?.week]);
  const maxCount = useMemo(() => Math.max(1, ...week.map((w) => w.count)), [week]);
  const servicedDays = week.filter((w) => w.count > 0);
  const restDays = week.filter((w) => w.count === 0);

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-dbg">
        <ActivityIndicator color={drv.brand} />
      </View>
    );
  }
  if (!vehicle) {
    return (
      <View className="flex-1 bg-dbg">
        <AppBar title={t.weeklyRoute} onBack={() => router.back()} />
        <View className="flex-1 justify-center px-4">
          <StateView icon="car-outline" tone="amber" title={t.noVehicleTitle} text={t.noVehicleSub} />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.weeklyRoute} sub={`${t.vehicleLine} ${fmtPlate(plate)}`} onBack={() => router.back()} />

      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={drv.brand} size="large" />
        </View>
      ) : isError ? (
        <View className="flex-1 justify-center px-4">
          <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} text={t.loadFailedHint} action={t.retry} onAction={() => refetch()} />
        </View>
      ) : !data?.matched ? (
        <View className="flex-1 justify-center px-4">
          <StateView icon="calendar-outline" title={t.noSchedule} text={t.noScheduleHint} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }} showsVerticalScrollIndicator={false}>
          <View className="flex-row gap-2.5">
            <Metric value={data.totalStops} label={t.scheduleTotalStops} />
            <Metric value={`${servicedDays.length}/7`} label={t.scheduleActiveDays} accent />
          </View>

          {/* Hafta ko'rinishi — kun bo'yicha to'xtashlar */}
          <DCard className="mt-3 p-4">
            <Text className="mb-3 font-m700 text-[12px] text-ink3">{t.scheduleWeekOverview.toUpperCase()}</Text>
            <View className="flex-row justify-between">
              {week.map((w) => {
                const isToday = w.day === today;
                const active = w.count > 0;
                const ratio = active ? Math.max(0.16, w.count / maxCount) : 0;
                return (
                  <View key={w.day} className="flex-1 items-center" accessibilityLabel={`${DAY_FULL[w.day]}: ${w.count}`}>
                    <Text className="mb-2 font-m800 text-[12px]" style={{ color: active ? drv.ink : drv.line }}>
                      {active ? w.count : '·'}
                    </Text>
                    <View
                      className="w-4 justify-end overflow-hidden rounded-full border border-dline"
                      style={{ height: 60, backgroundColor: drv.bg }}
                    >
                      {active ? (
                        <View
                          className="w-full rounded-full"
                          style={{ height: `${Math.round(ratio * 100)}%`, backgroundColor: isToday ? drv.brand : drv.accent }}
                        />
                      ) : null}
                    </View>
                    <View className="mt-2 rounded-pill px-2 py-0.5" style={isToday ? { backgroundColor: drv.brand } : undefined}>
                      <Text className="font-m700 text-[10.5px]" style={{ color: isToday ? drv.white : active ? drv.ink2 : drv.ink3 }}>
                        {DAY_SHORT[w.day]}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </DCard>

          {servicedDays.length > 0 ? (
            <View className="mb-2.5 mt-6 flex-row items-center">
              <Ionicons name="map-outline" size={14} color={drv.ink3} />
              <Text className="ml-1.5 font-m600 text-[12px] text-ink3">{t.tapForRoute}</Text>
            </View>
          ) : null}

          {servicedDays.map((entry) => {
            const isToday = entry.day === today;
            return (
              <DCard
                key={entry.day}
                className="mb-3 overflow-hidden"
                style={isToday ? { borderColor: drv.brand, borderWidth: 1.5 } : undefined}
              >
                <View
                  className="flex-row items-center justify-between px-4 py-3"
                  style={isToday ? { backgroundColor: drv.accentSoft } : undefined}
                >
                  <View className="flex-row items-center">
                    <Text className="font-m800 text-[15.5px]" style={{ color: isToday ? drv.brand : drv.ink }}>
                      {DAY_FULL[entry.day]}
                    </Text>
                    <Text className="ml-2 font-m600 text-[12.5px] text-ink2">
                      {entry.count} {t.stopsCount}
                    </Text>
                  </View>
                  {isToday ? <Chip label={t.todayLabel} tone="green" small /> : null}
                </View>

                <View className="px-2 pb-1.5">
                  {entry.stops.map((s, i) => (
                    <Pressable
                      key={s.mahallaServiceId}
                      accessibilityRole="button"
                      accessibilityLabel={s.mahallaName}
                      disabled={!s.mahallaId}
                      onPress={() => {
                        if (!s.mahallaId) return;
                        router.push({
                          pathname: '/driver/mahalla/[id]',
                          // Bugungi kun to'xtashi — xaritadan belgilash mumkin.
                          params: { id: s.mahallaId, plate, name: s.mahallaName, ...(isToday ? { sid: s.mahallaServiceId } : {}) },
                        });
                      }}
                      className={`min-h-[52px] flex-row items-center px-2 py-2.5 active:opacity-60 ${
                        i > 0 ? 'border-t border-dline' : ''
                      }`}
                    >
                      <View className="mr-3 h-8 w-8 items-center justify-center rounded-lg bg-accentSoft">
                        <Text className="font-m800 text-[12px] text-brand">{i + 1}</Text>
                      </View>
                      <View className="flex-1 pr-2">
                        <Text className="font-m700 text-[14px] leading-[18px] text-[#0E1A13]" numberOfLines={2}>
                          {s.mahallaName}
                        </Text>
                        {s.tuman ? (
                          <Text className="font-m500 text-[11.5px] text-ink2" numberOfLines={1}>
                            {s.tuman}
                          </Text>
                        ) : null}
                      </View>
                      {s.mahallaId ? <Ionicons name="chevron-forward" size={18} color={drv.ink3} /> : null}
                    </Pressable>
                  ))}
                </View>
              </DCard>
            );
          })}

          {restDays.length > 0 ? (
            <View className="mt-1 flex-row items-center rounded-dmd border border-dline bg-white px-4 py-3.5">
              <Ionicons name="moon-outline" size={16} color={drv.ink3} />
              <Text className="ml-2 font-m700 text-[12px] text-ink3">{t.restDayInline}</Text>
              <Text className="ml-2 flex-1 text-right font-m600 text-[13px] text-ink2">
                {restDays.map((r) => DAY_SHORT[r.day]).join(' · ')}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

export default function DriverSchedule() {
  return <DriverScheduleScreen />;
}
