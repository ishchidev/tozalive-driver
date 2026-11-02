import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useFocusEffect } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  driverKeys,
  fetchVehicles,
  type DriverVehicle,
  type ShiftStop,
} from '@/api/driver';
import type { WorkSession } from '@/api/session';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useAuth } from '@/lib/auth';
import { shortDate, useShift } from '@/lib/use-shift';
import { useActiveSession } from '@/lib/use-session';
import { serviceHours } from '@/lib/geo';
import { fmtKm, fmtPlate, fmtVehicleType, pctOf } from '@/lib/format';
import {
  AppBar,
  BrandLogo,
  Chip,
  DButton,
  DCard,
  ListItem,
  Metric,
  ProgressBar,
  StateView,
} from '@/components/drv';
import { QueueBanner } from '@/components/queue-banner';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

const WEEKDAY_FULL: Record<string, string> = {
  mon: t.df_mon, tue: t.df_tue, wed: t.df_wed, thu: t.df_thu, fri: t.df_fri, sat: t.df_sat, sun: t.df_sun,
};

/** Bosh sahifada Android "orqaga": modul tanlovchi xodim → rejim tanlash,
 *  oddiy haydovchi → ilovadan chiqish (hech qachon "/"ga qaytib, qayta
 *  yo'naltirilib, aylanib qolmaydi). */
function useHomeBackBehavior(canSwitchMode: boolean) {
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (canSwitchMode) router.dismissTo('/modules');
        else BackHandler.exitApp();
        return true;
      });
      return () => sub.remove();
    }, [canSwitchMode]),
  );
}

function openStopDetails(stop: ShiftStop, plate: string) {
  if (stop.mahallaId) {
    router.push({
      pathname: '/driver/mahalla/[id]',
      params: { id: stop.mahallaId, plate, name: stop.mahallaName, sid: stop.mahallaServiceId },
    });
  } else {
    router.push({ pathname: '/driver/navigate', params: { sid: stop.mahallaServiceId } });
  }
}

// ─── Vehicle picker (faqat cheklanmagan xodimlar — dispetcher/admin) ─────────

const VehicleRow = memo(function VehicleRow({
  item,
  onSelect,
}: {
  item: DriverVehicle;
  onSelect: (v: DriverVehicle) => void;
}) {
  const live = item.holat === 'active';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fmtPlate(item.plate)}
      onPress={() => onSelect(item)}
      className="mb-2.5 min-h-[72px] flex-row items-center rounded-dmd border border-dline bg-white px-4 py-3.5 active:bg-[#F5F8F5]"
    >
      <View className="mr-3 h-11 w-11 items-center justify-center rounded-xl bg-accentSoft">
        <Ionicons name="bus" size={20} color={drv.brand} />
      </View>
      <View className="flex-1">
        <Text className="font-m700 text-[15px] text-[#0E1A13]" numberOfLines={1}>
          {fmtPlate(item.plate)}
        </Text>
        <Text className="mt-0.5 font-m500 text-[12.5px] text-ink2" numberOfLines={2}>
          {[fmtVehicleType(item.turi), item.tuman, item.haydovchi].filter(Boolean).join(' · ') || '—'}
        </Text>
      </View>
      <View className="mr-2 h-2.5 w-2.5 rounded-full" style={{ backgroundColor: live ? drv.accent : drv.line }} />
      <Ionicons name="chevron-forward" size={18} color={drv.ink3} />
    </Pressable>
  );
});

function VehiclePicker() {
  const [search, setSearch] = useState('');
  const { select } = useSelectedVehicle();
  const { data, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: driverKeys.vehicles(),
    queryFn: () => fetchVehicles(),
  });

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => (data ?? []).filter((v) => !q || v.plate.toLowerCase().includes(q) || (v.haydovchi ?? '').toLowerCase().includes(q)),
    [data, q],
  );
  const onSelect = useCallback((v: DriverVehicle) => void select(v), [select]);
  const renderItem = useCallback(
    ({ item }: { item: DriverVehicle }) => <VehicleRow item={item} onSelect={onSelect} />,
    [onSelect],
  );

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.chooseVehicle} sub={t.chooseVehicleSub} />
      <View className="px-4 pt-4">
        <View className="h-[54px] flex-row items-center rounded-dmd border-[1.5px] border-dline bg-white px-3.5">
          <Ionicons name="search" size={18} color={drv.brand} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.searchVehicle}
            placeholderTextColor={drv.ink3}
            accessibilityLabel={t.searchVehicle}
            className="ml-2.5 h-full flex-1 font-m600 text-[15px] text-[#0E1A13]"
          />
        </View>
      </View>

      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={drv.brand} size="large" />
        </View>
      ) : isError ? (
        <StateView icon="cloud-offline-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(v) => v.plate}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
          refreshing={isRefetching}
          onRefresh={refetch}
          initialNumToRender={12}
          windowSize={7}
          ListEmptyComponent={<StateView icon="car-outline" title={t.noVehicles} text={t.noVehiclesHint} />}
        />
      )}
    </View>
  );
}

// ─── Mashina biriktirilmagan (cheklangan haydovchi) ──────────────────────────

function NotAssigned() {
  const { retry } = useSelectedVehicle();
  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar>
        <BrandLogo size="sm" />
      </AppBar>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16 }}>
        <DCard>
          <StateView icon="car-outline" tone="amber" title={t.noVehicleTitle} text={t.noVehicleSub} action={t.retry} onAction={retry} />
        </DCard>
      </ScrollView>
    </View>
  );
}

// ─── Kompakt mahalla qatori ──────────────────────────────────────────────────

const StopRow = memo(function StopRow({
  stop,
  index,
  pending,
  canEdit,
  isCurrent,
  onToggle,
  onOpen,
}: {
  stop: ShiftStop;
  index: number;
  pending: boolean;
  canEdit: boolean;
  isCurrent: boolean;
  onToggle: (s: ShiftStop) => void;
  onOpen: (s: ShiftStop) => void;
}) {
  return (
    <View
      className={`mb-2 flex-row items-center rounded-dmd border bg-white ${isCurrent ? 'border-brand' : 'border-dline'}`}
      style={isCurrent ? { borderWidth: 1.5 } : undefined}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${stop.mahallaName}${stop.done ? `, ${t.done}` : ''}`}
        onPress={() => onOpen(stop)}
        className="min-h-[60px] flex-1 flex-row items-center py-2.5 pl-3.5 pr-2 active:opacity-70"
      >
        <View
          className="mr-3 h-9 w-9 items-center justify-center rounded-[10px]"
          style={{ backgroundColor: stop.done ? drv.brand : drv.accentSoft }}
        >
          {stop.done ? (
            <Ionicons name="checkmark" size={19} color={drv.white} />
          ) : (
            <Text className="font-m800 text-[14px] text-brand">{index + 1}</Text>
          )}
        </View>
        <View className="flex-1">
          <Text
            className="font-m700 text-[14px] leading-[18px]"
            style={{ color: stop.done ? drv.ink2 : drv.ink }}
            numberOfLines={2}
          >
            {stop.mahallaName}
          </Text>
          <Text className="mt-0.5 font-m500 text-[12px] text-ink2" numberOfLines={1}>
            {[stop.tuman, stop.streetCount != null ? `${stop.streetCount} ${t.streetsUnit}` : null]
              .filter(Boolean)
              .join(' · ') || '—'}
          </Text>
        </View>
      </Pressable>
      <View className="pr-2">
        {canEdit ? (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: stop.done, busy: pending }}
            accessibilityLabel={stop.done ? t.undoDone : t.markDone}
            onPress={() => onToggle(stop)}
            disabled={pending}
            className="h-12 w-12 items-center justify-center rounded-full active:opacity-70"
          >
            {pending ? (
              <ActivityIndicator color={drv.brand} size="small" />
            ) : (
              <Ionicons
                name={stop.done ? 'checkmark-circle' : 'ellipse-outline'}
                size={26}
                color={stop.done ? drv.brand : drv.ink3}
              />
            )}
          </Pressable>
        ) : stop.done ? (
          <View className="h-12 w-12 items-center justify-center">
            <Ionicons name="checkmark-circle" size={24} color={drv.brand} />
          </View>
        ) : null}
      </View>
    </View>
  );
});

// ─── Topshiriq kartasi (maketdagi #home-assign) ──────────────────────────────

function AssignmentCard({
  name,
  tuman,
  chip,
  streetCount,
  streetKm,
  progress,
  onPress,
}: {
  name: string;
  tuman: string | null | undefined;
  chip: { label: string; tone: 'green' | 'amber' | 'gray' };
  streetCount: number | null;
  streetKm: number | null;
  progress?: number | null;
  onPress?: () => void;
}) {
  const hours = streetKm != null ? serviceHours(streetKm) : null;
  // 0 ko'cha / 0 km — xato emas, mahalla hali xaritalanmagan: nollar o'rniga izoh.
  const hasRoute = (streetCount ?? 0) > 0 || (streetKm ?? 0) > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${chip.label}`}
      accessibilityHint={t.assignSub}
      disabled={!onPress}
      onPress={onPress}
      className="active:opacity-95"
    >
      <DCard className="p-[18px]">
        <View className="flex-row items-start justify-between">
          <View className="mr-3 flex-1">
            <Text className="font-m800 text-[20px] leading-[25px] text-[#0E1A13]" style={{ letterSpacing: -0.3 }} numberOfLines={3}>
              {name}
            </Text>
            {tuman ? (
              <Text className="mt-[3px] font-m600 text-[13px] text-ink2" numberOfLines={1}>
                {tuman}
              </Text>
            ) : null}
          </View>
          <Chip label={chip.label} tone={chip.tone} />
        </View>
        {hasRoute ? (
          <View className="mt-4 flex-row gap-2.5">
            <Metric value={streetCount ?? '—'} label={t.streetsUnit} />
            <Metric value={streetKm != null ? fmtKm(streetKm) : '—'} label={t.kmRouteUnit} />
            <Metric value={hours != null ? `~${hours}` : '—'} label={t.hoursEstUnit} />
          </View>
        ) : (
          <View className="mt-4 flex-row items-center rounded-dmd bg-dbg px-3.5 py-3">
            <Ionicons name="map-outline" size={18} color={drv.ink2} />
            <Text className="ml-2.5 flex-1 font-m500 text-[13px] leading-[18px] text-ink2">{t.noRouteYet}</Text>
          </View>
        )}
        {progress != null ? (
          <View className="mt-3.5">
            <View className="mb-1.5 flex-row items-center justify-between">
              <Text className="font-m800 text-[15px] text-[#0E1A13]">{pctOf(progress)}%</Text>
              <Text className="font-m700 text-[11.5px] text-ink2">{t.doneWord}</Text>
            </View>
            <ProgressBar value={progress} height={10} />
          </View>
        ) : null}
      </DCard>
    </Pressable>
  );
}

// ─── Bosh sahifa (smena) ─────────────────────────────────────────────────────

function sessionKm(s: WorkSession, stops: ShiftStop[]): number | null {
  const stop = stops.find((x) => x.mahallaServiceId === s.mahallaServiceId);
  if (stop?.streetKm != null) return stop.streetKm;
  const m = s.streets.reduce((sum, st) => sum + (st.lengthMeters || 0), 0);
  return m > 0 ? m / 1000 : null;
}

function ShiftView({ vehicle }: { vehicle: DriverVehicle }) {
  const insets = useSafeAreaInsets();
  const { clear, locked, profile } = useSelectedVehicle();
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const plate = vehicle.plate;
  const shift = useShift(plate);
  const active = useActiveSession(plate);
  const { data, isLoading, isError, refetch, isRefetching, stops, doneCount, totalCount, remainingCount, nextStop, sending, toggle } = shift;
  const session = active.session;

  const onToggle = useCallback((s: ShiftStop) => void toggle(s), [toggle]);
  const onOpen = useCallback((s: ShiftStop) => openStopDetails(s, plate), [plate]);
  const onRefresh = useCallback(() => {
    void refetch();
    void active.refetch();
  }, [refetch, active]);

  const driverName = profile?.fullName || vehicle.haydovchi || t.driver;
  const allDone = totalCount > 0 && remainingCount === 0;
  const currentSid = session?.mahallaServiceId ?? nextStop?.mahallaServiceId ?? null;

  let body: React.ReactNode;
  if (isLoading && !data) {
    body = (
      <DCard className="items-center p-10">
        <ActivityIndicator color={drv.brand} />
      </DCard>
    );
  } else if (isError && !data) {
    body = (
      <DCard>
        <StateView icon="warning-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
      </DCard>
    );
  } else if (!session && totalCount === 0) {
    const rest = data?.isServiceDay === false;
    body = (
      <DCard>
        <StateView
          icon={rest ? 'cafe-outline' : 'file-tray-outline'}
          tone="gray"
          title={rest ? t.restTitle : t.noTaskTitle}
          text={rest ? t.restSub : t.noTaskSub}
          action={rest ? t.seeRoute : t.retry}
          onAction={rest ? () => router.push('/driver/schedule') : () => refetch()}
        />
      </DCard>
    );
  } else {
    body = (
      <>
        {session ? (
          <AssignmentCard
            name={session.mahallaName}
            tuman={session.tuman}
            chip={{ label: t.statusActive, tone: 'amber' }}
            streetCount={session.streetsTotal}
            streetKm={sessionKm(session, stops)}
            progress={session.progress}
            onPress={() => router.push('/driver/session')}
          />
        ) : allDone || !nextStop ? (
          <DCard className="p-[18px]">
            <View className="flex-row items-start justify-between">
              <View className="mr-3 flex-1">
                <Text className="font-m800 text-[20px] leading-[25px] text-[#0E1A13]" numberOfLines={2}>
                  {t.allDoneTitle}
                </Text>
                <Text className="mt-[3px] font-m600 text-[13px] text-ink2">{t.allDoneSub}</Text>
              </View>
              <Chip label={t.statusDone} tone="green" />
            </View>
            <View className="mt-4 flex-row gap-2.5">
              <Metric value={doneCount} label={t.mahallasUnit} accent />
              <Metric value={`${doneCount}/${totalCount}`} label={t.doneUnit} />
            </View>
          </DCard>
        ) : (
          <AssignmentCard
            name={nextStop.mahallaName}
            tuman={nextStop.tuman ?? vehicle.tuman}
            chip={{ label: t.statusReady, tone: 'green' }}
            streetCount={nextStop.streetCount ?? null}
            streetKm={nextStop.streetKm ?? null}
            onPress={() => onOpen(nextStop)}
          />
        )}

        {session ? (
          <View className="mt-3">
            <DButton label={t.continueWork} icon="play" size="xl" onPress={() => router.push('/driver/session')} />
          </View>
        ) : nextStop && !allDone ? (
          <View className="mt-3">
            <DButton
              label={t.goToArea}
              icon="location"
              size="xl"
              onPress={() => router.push({ pathname: '/driver/navigate', params: { sid: nextStop.mahallaServiceId } })}
            />
          </View>
        ) : null}
      </>
    );
  }

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        right={
          <View className="ml-3 max-w-[55%] flex-shrink items-end">
            <Text className="font-m700 text-[14px] text-white" numberOfLines={1}>
              {driverName}
            </Text>
            {locked ? (
              <Text className="mt-0.5 font-m500 text-[12px] text-white/80" numberOfLines={1}>
                {t.vehicleLine} {fmtPlate(plate)}
              </Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.changeVehicle}
                onPress={() => void clear()}
                className="-my-2.5 min-h-[44px] flex-row items-center pl-3 active:opacity-70"
              >
                <Text className="font-m600 text-[12px] text-white/80" numberOfLines={1}>
                  {t.vehicleLine} {fmtPlate(plate)}
                </Text>
                <Ionicons name="swap-horizontal" size={13} color="rgba(255,255,255,0.8)" style={{ marginLeft: 4 }} />
              </Pressable>
            )}
          </View>
        }
      >
        <BrandLogo size="sm" />
      </AppBar>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom > 0 ? 16 : 24 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} colors={[drv.brand]} tintColor={drv.brand} />}
      >
        <QueueBanner stale={isError && !!data} />

        <View className="mb-3 mt-0.5 flex-row items-center justify-between">
          <Text accessibilityRole="header" className="mr-2 flex-shrink font-m700 text-[19px] text-[#0E1A13]" style={{ letterSpacing: -0.2 }}>
            {t.todayTask}
          </Text>
          {data ? (
            <Text className="font-m700 text-[11.5px] text-ink2" numberOfLines={1}>
              {shortDate(data.date)}, {WEEKDAY_FULL[data.weekDay] ?? ''}
            </Text>
          ) : null}
        </View>

        {body}

        <View className="mt-3">
          <ListItem
            icon="calendar-outline"
            title={t.weeklyRoute}
            sub={t.weeklyRouteRowSub}
            chevron
            onPress={() => router.push('/driver/schedule')}
          />
        </View>

        {stops.length > 0 ? (
          <>
            <View className="mb-2 mt-6 flex-row items-center justify-between">
              <Text accessibilityRole="header" className="font-m700 text-[13px] text-ink2">{t.otherStopsHeading}</Text>
              <Text className="font-m700 text-[12px] text-ink2">
                {doneCount}/{totalCount}
              </Text>
            </View>
            {stops.map((stop, i) => (
              <StopRow
                key={stop.mahallaServiceId}
                stop={stop}
                index={i}
                pending={sending.has(stop.mahallaServiceId)}
                canEdit={canEdit}
                isCurrent={currentSid === stop.mahallaServiceId}
                onToggle={onToggle}
                onOpen={onOpen}
              />
            ))}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ─── Entry ───────────────────────────────────────────────────────────────────

export default function DriverHome() {
  const { ready, vehicle, locked } = useSelectedVehicle();
  const { user } = useAuth();
  useHomeBackBehavior(!!(user?.canMap && user?.canDrive));

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-dark">
        <StatusBar style="light" />
        <BrandLogo />
        <ActivityIndicator color={drv.accent} style={{ marginTop: 22 }} />
      </View>
    );
  }

  // Cheklangan haydovchi mashinasiz — kutish ekrani; cheklanmagan xodim —
  // mashina tanlash; aks holda bugungi smena.
  if (!vehicle && locked) return <NotAssigned />;
  if (!vehicle) return <VehiclePicker />;
  return <ShiftView key={vehicle.plate} vehicle={vehicle} />;
}
