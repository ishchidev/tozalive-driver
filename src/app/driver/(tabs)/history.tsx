import React, { memo, useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchSessions, sessionKeys, type WorkSessionSummary } from '@/api/session';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { fmtDateLong, fmtPlate, pctText } from '@/lib/format';
import { AppBar, Chip, DCard, PillButton, StateView } from '@/components/drv';
import { QueueBanner } from '@/components/queue-banner';
import { drv } from '@/theme/tokens';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { monthsLong, nameText, t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { useLayout } from '@/components/layout';

const HistoryRow = memo(function HistoryRow({
  item,
  onOpen,
}: {
  item: WorkSessionSummary;
  onOpen: (s: WorkSessionSummary) => void;
}) {
  useAppearance();
  const active = item.status === 'active';
  const pct = pctText(item.progress, item.streetsTotal);
  const date = fmtDateLong(item.serviceDate, monthsLong());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.streetsTotal > 0 ? `${item.mahallaName}, ${date}, ${pct}` : `${item.mahallaName}, ${date}`}
      onPress={() => onOpen(item)}
      className="mb-3 min-h-[76px] flex-1 flex-row items-center rounded-dmd border border-dline bg-surface p-4 active:bg-pressed"
    >
      <View className="mr-[13px] h-12 w-12 items-center justify-center rounded-dsm bg-accentSoft">
        <Ionicons name="location-outline" size={24} color={drv.brandInk} />
      </View>
      <View className="mr-2 flex-1">
        <Text className="font-m700 text-[15px] leading-[21px] text-dink" numberOfLines={2}>
          {nameText(item.mahallaName)}
        </Text>
        <Text className="mt-0.5 font-m500 text-[14px] text-ink2" numberOfLines={2}>
          {item.streetsTotal > 0 ? `${date} · ${item.streetsDone} / ${item.streetsTotal}` : date}
        </Text>
      </View>
      <View className="items-end">
        {/* Ko'chasiz mahallada foiz yo'q — yolg'iz "—" chalkashtiradi. */}
        {item.streetsTotal > 0 ? (
          <Text className="mb-[5px] font-m800 text-[16px]" style={{ color: active ? drv.warnInk : drv.brandInk }}>
            {pct}
          </Text>
        ) : null}
        <View>
          <Chip small label={active ? t.statusActiveShort : t.statusFinished} tone={active ? 'amber' : 'green'} />
        </View>
      </View>
    </Pressable>
  );
});

export default function DriverHistory() {
  useAppearance();
  const { split } = useLayout();
  const { vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: sessionKeys.list(plate),
    queryFn: () => fetchSessions(plate, 50),
    enabled: !!plate,
  });
  // Spinner faqat qo'lda tortilganda (fondagi so'rovlarda kontent surilmasin).
  const pull = usePullRefresh(refetch);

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
      <StatusBar style="light" />
      <AppBar
        maxWidth={split ? 1080 : 760}
        title={t.historyTitle}
        sub={vehicle ? `${t.vehicleLine} ${fmtPlate(vehicle.plate)}` : undefined}
        right={
          <PillButton
            icon="calendar-outline"
            label={t.scheduleShort}
            hint={t.weeklyRoute}
            tone="glass"
            onPress={() => router.push('/driver/schedule')}
            style={{ marginLeft: 8 }}
          />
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
          <ActivityIndicator color={drv.brandInk} size="large" />
        </View>
      ) : isError && !data ? (
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView icon="warning-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
          </DCard>
        </View>
      ) : (
        <FlatList
          // Ustunlar soni almashsa ro'yxat qayta quriladi (FlatList talabi).
          key={split ? 'two' : 'one'}
          numColumns={split ? 2 : 1}
          columnWrapperStyle={split ? { gap: 12 } : undefined}
          data={data ?? []}
          keyExtractor={(s) => s.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 24, flexGrow: 1, width: '100%', maxWidth: split ? 1080 : 760, alignSelf: 'center' }}
          ListHeaderComponent={<QueueBanner stale={isError} />}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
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
