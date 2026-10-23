import React, { memo, useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchSessions, sessionKeys, type WorkSessionSummary } from '@/api/session';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { fmtDateLong, fmtPlate, pctOf } from '@/lib/format';
import { AppBar, Chip, DCard, StateView } from '@/components/drv';
import { QueueBanner } from '@/components/queue-banner';
import { drv } from '@/theme/tokens';
import { MONTHS_LONG as MONTHS, t } from '@/lib/i18n';

const HistoryRow = memo(function HistoryRow({
  item,
  onOpen,
}: {
  item: WorkSessionSummary;
  onOpen: (s: WorkSessionSummary) => void;
}) {
  const active = item.status === 'active';
  const pct = pctOf(item.progress);
  const date = fmtDateLong(item.serviceDate, MONTHS);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.mahallaName}, ${date}, ${pct}%`}
      onPress={() => onOpen(item)}
      className="mb-3 min-h-[76px] flex-row items-center rounded-dmd border border-dline bg-white p-4 active:bg-[#F5F8F5]"
    >
      <View className="mr-[13px] h-11 w-11 items-center justify-center rounded-xl bg-accentSoft">
        <Ionicons name="location-outline" size={20} color={drv.brand} />
      </View>
      <View className="mr-2 flex-1">
        <Text className="font-m700 text-[14.5px] leading-[19px] text-[#0E1A13]" numberOfLines={2}>
          {item.mahallaName}
        </Text>
        <Text className="mt-0.5 font-m500 text-[12.5px] text-ink2" numberOfLines={1}>
          {date} · {item.streetsDone} / {item.streetsTotal}
        </Text>
      </View>
      <View className="items-end">
        <Text className="font-m800 text-[15px]" style={{ color: active ? drv.warn : drv.brand }}>
          {pct}%
        </Text>
        <View className="mt-[5px]">
          <Chip small label={active ? t.statusActiveShort : t.statusFinished} tone={active ? 'amber' : 'green'} />
        </View>
      </View>
    </Pressable>
  );
});

export default function DriverHistory() {
  const { vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: sessionKeys.list(plate),
    queryFn: () => fetchSessions(plate, 50),
    enabled: !!plate,
  });

  const onOpen = useCallback((s: WorkSessionSummary) => {
    if (s.status === 'active') router.push('/driver/session');
    else router.push({ pathname: '/driver/sessions/[id]', params: { id: s.id } });
  }, []);
  const renderItem = useCallback(
    ({ item }: { item: WorkSessionSummary }) => <HistoryRow item={item} onOpen={onOpen} />,
    [onOpen],
  );

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="dark" />
      <AppBar
        tone="plain"
        title={t.historyTitle}
        sub={vehicle ? `${t.vehicleLine} ${fmtPlate(vehicle.plate)}` : undefined}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.weeklyRoute}
            onPress={() => router.push('/driver/schedule')}
            className="ml-2 h-11 w-11 items-center justify-center rounded-xl bg-dbg active:opacity-70"
          >
            <Ionicons name="calendar-outline" size={21} color={drv.brand} />
          </Pressable>
        }
      />
      {!plate ? (
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView icon="car-outline" tone="amber" title={t.noVehicleTitle} text={t.noVehicleSub} />
          </DCard>
        </View>
      ) : isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={drv.brand} size="large" />
        </View>
      ) : isError && !data ? (
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView icon="warning-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
          </DCard>
        </View>
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(s) => s.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 24, flexGrow: 1 }}
          ListHeaderComponent={<QueueBanner stale={isError} />}
          refreshing={isRefetching}
          onRefresh={refetch}
          initialNumToRender={10}
          windowSize={7}
          ListEmptyComponent={
            <DCard>
              <StateView icon="time-outline" tone="gray" title={t.historyEmpty} text={t.historyEmptySub} />
            </DCard>
          }
        />
      )}
    </View>
  );
}
