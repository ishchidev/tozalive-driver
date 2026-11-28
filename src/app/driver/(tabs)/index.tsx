import { searchMatches } from '@/lib/search-fold';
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
  fetchReports,
  fetchVehicles,
  type DriverVehicle,
  type ShiftStop,
} from '@/api/driver';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useAuth } from '@/lib/auth';
import { shortDate, useShift } from '@/lib/use-shift';
import { useActiveSession } from '@/lib/use-session';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { serviceHours } from '@/lib/geo';
import { fmtKm, fmtPlate, fmtVehicle, pctOf } from '@/lib/format';
import {
  AppBar,
  BrandLogo,
  Chip,
  DButton,
  DCard,
  HazardBand,
  PlateBadge,
  ProgressBar,
  Sheet,
  StateView,
  useToast,
  type IconName,
} from '@/components/drv';
import { QueueBanner } from '@/components/queue-banner';
import { WorkDayCard, useWorkDay } from '@/components/work-day';
import { drv } from '@/theme/tokens';
import { nameText, t, tf, weekdayFull } from '@/lib/i18n';
import { Pulse } from '@/components/pulse';
import { useInboxAttention } from '@/lib/use-inbox';
import { useAppearance } from '@/lib/appearance';
import { Page, useLayout } from '@/components/layout';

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
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={fmtPlate(item.plate)}
      onPress={() => onSelect(item)}
      className="mb-2.5 min-h-[88px] flex-row items-center rounded-dmd border border-dline bg-surface px-4 py-3.5 active:bg-pressed"
    >
      <View className="mr-2 flex-1">
        <PlateBadge plate={item.plate} />
        <Text className="mt-2 font-m500 text-[14px] text-ink2" numberOfLines={1}>
          {[item.tuman, fmtVehicle(item)[0]].filter(Boolean).join(' · ') || '—'}
        </Text>
      </View>
      {item.holat === 'active' ? <Chip small label={t.moduleActive} tone="green" /> : null}
      <Ionicons name="chevron-forward" size={22} color={drv.ink2} style={{ marginLeft: 6 }} />
    </Pressable>
  );
});

function VehiclePicker() {
  useAppearance();
  const [search, setSearch] = useState('');
  const { select } = useSelectedVehicle();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: driverKeys.vehicles(),
    queryFn: () => fetchVehicles(),
  });
  // Spinner faqat qo'lda tortilganda (fondagi so'rovlarda kontent surilmasin).
  const pull = usePullRefresh(refetch);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(
    () => (data ?? []).filter((v) => !q || searchMatches(v.plate, q) || searchMatches(v.haydovchi ?? '', q)),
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
        <View className="h-[60px] flex-row items-center rounded-dmd border-[1.5px] border-dlineStrong bg-surface px-4">
          <Ionicons name="search" size={22} color={drv.brandInk} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.searchVehicle}
            placeholderTextColor={drv.ink3}
            accessibilityLabel={t.searchVehicle}
            className="ml-2.5 h-full flex-1 font-m600 text-[17px] text-dink outline-none"
          />
        </View>
      </View>

      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={drv.brandInk} size="large" />
        </View>
      ) : isError ? (
        <StateView icon="cloud-offline-outline" tone="red" title={t.serverErrTitle} text={t.serverErrSub} action={t.retry} onAction={() => refetch()} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(v) => v.plate}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' }}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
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
  useAppearance();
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

/** /driver/me javob bermadi va saqlangan nusxa yo'q: mashina tanlashni
 *  ko'rsatmaymiz (biriktirilgan haydovchi boshqa mashinani tanlab qo'ymasin). */
function ScopeUnknown() {
  useAppearance();
  const { retry } = useSelectedVehicle();
  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar>
        <BrandLogo size="sm" />
      </AppBar>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16 }}>
        <DCard>
          <StateView icon="cloud-offline-outline" tone="amber" title={t.noConnTitle} text={t.noConnSub} action={t.retry} onAction={retry} />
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
  useAppearance();
  return (
    <View
      className={`mb-2 flex-row items-center rounded-dmd border bg-surface ${isCurrent ? 'border-brandInk' : 'border-dline'}`}
      style={isCurrent ? { borderWidth: 1.5 } : undefined}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${stop.mahallaName}${stop.done ? `, ${t.done}` : ''}`}
        onPress={() => onOpen(stop)}
        className="min-h-[76px] flex-1 flex-row items-center py-3 pl-3.5 pr-2 active:opacity-70"
      >
        <View
          className="mr-3 h-12 w-12 items-center justify-center rounded-dsm"
          style={{ backgroundColor: stop.done ? drv.brand : drv.accentSoft }}
        >
          {stop.done ? (
            <Ionicons name="checkmark" size={26} color={drv.white} />
          ) : (
            <Text className="font-m800 text-[18px] text-brandInk">{index + 1}</Text>
          )}
        </View>
        <View className="flex-1">
          <Text
            className="font-m700 text-[15px] leading-[20px]"
            style={{ color: stop.done ? drv.ink2 : drv.ink }}
            numberOfLines={2}
          >
            {nameText(stop.mahallaName)}
          </Text>
          <Text className="mt-0.5 font-m500 text-[14px] text-ink2" numberOfLines={1}>
            {[nameText(stop.tuman), stop.streetCount ? `${stop.streetCount} ${t.streetsUnit}` : null]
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
            className="h-14 w-14 items-center justify-center rounded-full active:opacity-70"
          >
            {pending ? (
              <ActivityIndicator color={drv.brandInk} size="small" />
            ) : (
              <Ionicons
                name={stop.done ? 'checkmark-circle' : 'ellipse-outline'}
                size={34}
                color={stop.done ? drv.brandInk : drv.ink2}
              />
            )}
          </Pressable>
        ) : stop.done ? (
          <View className="h-12 w-12 items-center justify-center">
            <Ionicons name="checkmark-circle" size={24} color={drv.brandInk} />
          </View>
        ) : null}
      </View>
    </View>
  );
});

// ─── Qahramon blok: bugun nima qilish kerak ──────────────────────────────────

const HERO_BUTTON = { minHeight: 66 };

function HeroStat({ value, label }: { value: string | number; label: string }) {
  return (
    <View accessible accessibilityLabel={`${value} ${label}`} className="flex-1">
      <Text className="font-m800 text-[24px] leading-[30px] text-white">{value}</Text>
      <Text className="font-m600 text-[14px] leading-[18px] text-white/80" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function HeroTitle({ eyebrow, title, sub }: { eyebrow?: string; title: string; sub?: string | null }) {
  return (
    <View>
      {eyebrow ? <Text className="mb-1 font-m700 text-[15px] text-accent">{eyebrow}</Text> : null}
      <Text accessibilityRole="header" className="font-m800 text-[32px] leading-[38px] text-white" style={{ letterSpacing: -0.6 }} numberOfLines={2}>
        {nameText(title)}
      </Text>
      {sub ? (
        <Text className="mt-1 font-m600 text-[16px] leading-[21px] text-white/80" numberOfLines={2}>
          {nameText(sub)}
        </Text>
      ) : null}
    </View>
  );
}

function RouteFacts({ streetCount, streetKm }: { streetCount: number | null; streetKm: number | null }) {
  useAppearance();
  const hours = streetKm != null ? serviceHours(streetKm) : null;
  // 0 ko'cha / 0 km — xato emas, mahalla hali xaritalanmagan: nollar o'rniga izoh.
  if ((streetCount ?? 0) === 0 && (streetKm ?? 0) === 0) {
    return (
      <View className="mt-4 flex-row items-center">
        <Ionicons name="map-outline" size={20} color="rgba(255,255,255,0.8)" />
        <Text className="ml-2 flex-1 font-m600 text-[14px] leading-[20px] text-white/80">{t.noRouteYet}</Text>
      </View>
    );
  }
  return (
    <View className="mt-4 flex-row gap-3">
      <HeroStat value={streetCount ?? '—'} label={t.streetsUnit} />
      <HeroStat value={streetKm != null ? fmtKm(streetKm) : '—'} label={t.kmRouteUnit} />
      <HeroStat value={hours != null ? `~${hours}` : '—'} label={t.hoursEstUnit} />
    </View>
  );
}

function QuickTile({
  icon,
  label,
  onPress,
  tone = 'green',
  badge = 0,
  badgeLabel,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'green' | 'red';
  /** Masalan dispetcherning o'qilmagan javoblari soni. */
  badge?: number;
  badgeLabel?: string;
}) {
  useAppearance();
  const red = tone === 'red';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge > 0 && badgeLabel ? `${label}. ${badge} ${badgeLabel}` : label}
      onPress={onPress}
      className={`min-h-[112px] flex-1 justify-between rounded-dmd border bg-surface p-3.5 active:bg-pressed ${
        badge > 0 ? 'border-[1.5px] border-danger' : 'border-dline'
      }`}
    >
      <View className="flex-row items-start justify-between">
        <View className="h-12 w-12 items-center justify-center rounded-dsm" style={{ backgroundColor: red ? drv.dangerSoft : drv.accentSoft }}>
          <Ionicons name={icon} size={26} color={red ? drv.danger : drv.brandInk} />
        </View>
        {badge > 0 ? (
          <View className="h-8 min-w-[32px] items-center justify-center rounded-full bg-danger px-2">
            <Text className="font-m800 text-[15px] text-white">{badge}</Text>
          </View>
        ) : null}
      </View>
      <Text className="mt-2.5 font-m700 text-[15px] leading-[20px] text-dink" numberOfLines={2}>
        {label}
      </Text>
      {badge > 0 && badgeLabel ? (
        <Text className="mt-0.5 font-m700 text-[14px]" style={{ color: drv.dangerInk }} numberOfLines={1}>
          {badge} {badgeLabel}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Dispetcherdan topshiriq/xabar: yangisi bo'lsa sariq, miltillab turadi. */
function InboxCard({ plate }: { plate: string }) {
  useAppearance();
  const { newTasks, openTasks, unread } = useInboxAttention(plate);
  const hot = newTasks + unread > 0;
  const lines = [
    newTasks > 0 ? tf('homeInboxNewTasks', { n: newTasks }) : null,
    unread > 0 ? tf('homeInboxUnread', { n: unread }) : null,
    !hot && openTasks > 0 ? tf('homeInboxOpen', { n: openTasks }) : null,
  ].filter(Boolean) as string[];
  const card = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t.homeInboxTitle, ...lines].join('. ')}
      onPress={() => router.push('/driver/inbox')}
      className={`min-h-[76px] flex-row items-center rounded-dmd border px-3.5 py-3 active:opacity-90 ${hot ? 'border-warn bg-warnSoft' : 'border-dline bg-surface'}`}
    >
      <View className="mr-3 h-12 w-12 items-center justify-center rounded-dsm" style={{ backgroundColor: hot ? drv.warn : drv.accentSoft }}>
        <Ionicons name={hot ? 'notifications' : 'chatbubbles-outline'} size={26} color={hot ? drv.dark : drv.brandInk} />
      </View>
      <View className="flex-1">
        <Text className="font-m800 text-[15px] leading-[20px] text-dink" numberOfLines={1}>
          {t.homeInboxTitle}
        </Text>
        <Text className="mt-0.5 font-m700 text-[14px]" style={{ color: hot ? drv.warnInk : drv.ink2 }} numberOfLines={2}>
          {lines.length ? lines.join(' · ') : t.homeInboxQuiet}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={24} color={hot ? drv.warnInk : drv.ink3} />
    </Pressable>
  );
  return (
    <View className="mb-2.5">
      {hot ? <Pulse color={drv.warn}>{card}</Pulse> : card}
    </View>
  );
}

// ─── Bosh sahifa (smena) ─────────────────────────────────────────────────────

function ShiftView({ vehicle }: { vehicle: DriverVehicle }) {
  useAppearance();
  const insets = useSafeAreaInsets();
  const { split, sideWidth } = useLayout();
  const { clear, locked } = useSelectedVehicle();
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const plate = vehicle.plate;
  const shift = useShift(plate);
  const active = useActiveSession(plate);
  const { data, isLoading, isError, refetch, stops, doneCount, totalCount, remainingCount, nextStop, sending, toggle } = shift;
  const session = active.session;
  const day = useWorkDay(!!session);
  // Dispetcher javoblari — "Muammo haqida xabar" plitkasida qizil son.
  const reports = useQuery({
    queryKey: driverKeys.reports(plate),
    queryFn: () => fetchReports(plate),
    enabled: canEdit,
    refetchInterval: 30000,
  });
  const unreadReplies = (reports.data ?? []).reduce((sum, r) => sum + (r.unreadCount ?? 0), 0);

  // Belgilash — bitta bosish; olib tashlash — tasdiq bilan (tasodifiy bosish
  // bajarilgan mahallani "bajarilmagan"ga qaytarib yubormasin).
  const [undoStop, setUndoStop] = useState<ShiftStop | null>(null);
  // Server rad etgan belgi (masalan "hududda emassiz") — sababi ekranda aytiladi.
  const toast = useToast(24);
  const showToast = toast.show;
  const onToggle = useCallback((s: ShiftStop) => {
    if (s.done) setUndoStop(s);
    else void toggle(s, true).then((why) => { if (why) showToast(why, 6000); });
  }, [toggle, showToast]);
  const onOpen = useCallback((s: ShiftStop) => openStopDetails(s, plate), [plate]);
  const refreshAll = useCallback(() => Promise.all([refetch(), active.refetch()]), [refetch, active]);
  // Spinner faqat qo'lda tortilganda: fondagi 60 s so'rovda iOS kontentni
  // pastga surib, tepada bo'sh joy qoldirardi.
  const pull = usePullRefresh(refreshAll);

  const allDone = totalCount > 0 && remainingCount === 0;
  const currentSid = session?.mahallaServiceId ?? nextStop?.mahallaServiceId ?? null;

  // Boshlash tugmasi bitta joyda: vazifa bor bo'lsa katta blokda, bo'lmasa kartada.
  const heroStarts = !session && !!data && !allDone && !!nextStop;
  let hero: React.ReactNode;
  if (isLoading && !data) {
    hero = <ActivityIndicator color={drv.accent} size="large" style={{ paddingVertical: 48 }} />;
  } else if (isError && !data) {
    hero = (
      <>
        <HeroTitle title={t.serverErrTitle} sub={t.serverErrSub} />
        <View className="mt-5">
          <DButton label={t.retry} variant="accent" size="xl" icon="refresh" style={HERO_BUTTON} onPress={() => refetch()} />
        </View>
      </>
    );
  } else if (session) {
    const pct = pctOf(session.progress);
    hero = (
      <>
        <HeroTitle eyebrow={t.statusActive} title={session.mahallaName} sub={session.tuman} />
        <View className="mb-2 mt-4 flex-row items-end justify-between">
          <Text className="font-m800 text-[32px] leading-[37px] text-white">{pct}%</Text>
          <Text className="mb-1 font-m700 text-[15px] text-white/80">
            {session.streetsDone} / {session.streetsTotal} {t.streetWord}
          </Text>
        </View>
        <ProgressBar value={session.progress} height={12} />
        <View className="mt-5">
          <Pulse><DButton label={t.continueWork} variant="accent" size="xl" icon="play" style={HERO_BUTTON} onPress={() => router.push('/driver/session')} /></Pulse>
        </View>
      </>
    );
  } else if (totalCount === 0) {
    const rest = data?.isServiceDay === false;
    hero = (
      <>
        <HeroTitle title={rest ? t.restTitle : t.noTaskTitle} sub={rest ? t.restSub : t.noTaskSub} />
        <View className="mt-5">
          <DButton
            label={rest ? t.seeRoute : t.retry}
            variant="accent"
            size="xl"
            icon={rest ? 'calendar' : 'refresh'}
            style={HERO_BUTTON}
            onPress={rest ? () => router.push('/driver/schedule') : () => refetch()}
          />
        </View>
      </>
    );
  } else if (allDone || !nextStop) {
    hero = (
      <>
        <View className="mb-3 h-16 w-16 items-center justify-center rounded-full bg-accent">
          <Ionicons name="checkmark" size={40} color={drv.dark} />
        </View>
        <HeroTitle title={t.allDoneTitle} sub={tf('stopsDone', { done: doneCount, total: totalCount })} />
        {day.shift ? (
          <View className="mt-5">
            <DButton label={t.dayEnd} variant="accent" size="xl" icon="stop" style={HERO_BUTTON} onPress={day.askEnd} />
          </View>
        ) : null}
      </>
    );
  } else {
    hero = (
      <>
        <HeroTitle eyebrow={t.todayTask} title={nextStop.mahallaName} sub={nextStop.tuman ?? vehicle.tuman} />
        <RouteFacts streetCount={nextStop.streetCount ?? null} streetKm={nextStop.streetKm ?? null} />
        {canEdit && day.canStart ? (
          <View className="mt-5">
            <Pulse active={!day.starting}><DButton label={t.dayStart} variant="accent" size="xl" icon="play" style={HERO_BUTTON} loading={day.starting} onPress={day.start} /></Pulse>
            <Text className="mt-3 font-m600 text-[14px] leading-[19px] text-white/80">{t.dayConsent}</Text>
          </View>
        ) : (
        <View className="mt-5">
          <Pulse>
          <DButton
            label={t.goToArea}
            variant="accent"
            size="xl"
            icon="location"
            style={HERO_BUTTON}
            onPress={() => router.push({ pathname: '/driver/navigate', params: { sid: nextStop.mahallaServiceId } })}
          />
          </Pulse>
        </View>
        )}
      </>
    );
  }

  const refreshControl = (
    <RefreshControl
      refreshing={pull.refreshing}
      onRefresh={pull.onRefresh}
      colors={[drv.brandInk]}
      tintColor={drv.accent}
      progressBackgroundColor={drv.surface}
    />
  );
  const heroBlock = (
    <>
          <View className="mb-5 flex-row items-center justify-between">
            <BrandLogo size="sm" />
            {locked ? (
              <PlateBadge plate={plate} size="sm" />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.changeVehicle}
                onPress={() => void clear()}
                hitSlop={8}
                className="min-h-[48px] flex-row items-center active:opacity-70"
              >
                <PlateBadge plate={plate} size="sm" />
                <Ionicons name="swap-horizontal" size={20} color={drv.white} style={{ marginLeft: 8 }} />
              </Pressable>
            )}
          </View>
          {data ? (
            <Text className="mb-1 font-m600 text-[14px] text-white/80" numberOfLines={1}>
              {weekdayFull(data.weekDay)}, {shortDate(data.date)}
            </Text>
          ) : null}
          {hero}
    </>
  );
  const content = (
        <View className="px-4 pt-4">
          <QueueBanner stale={isError && !!data} />
          {canEdit ? <WorkDayCard day={day} startInHero={heroStarts} /> : null}

          <InboxCard plate={plate} />

          <View className="flex-row gap-2.5">
            <QuickTile icon="calendar-outline" label={t.weeklyRoute} onPress={() => router.push('/driver/schedule')} />
            {canEdit ? <QuickTile icon="warning-outline" tone="red" label={t.reportTitle} badge={unreadReplies} badgeLabel={t.chatNewOne} onPress={() => router.push('/driver/report')} /> : null}
          </View>

          {stops.length > 0 ? (
            <>
              <View className="mb-2.5 mt-6 flex-row items-center justify-between">
                <Text accessibilityRole="header" className="font-m800 text-[18px] text-dink">{t.otherStopsHeading}</Text>
                <Text className="font-m800 text-[16px] text-brandInk">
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
        </View>
  );

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      {split ? (
        // Yotiq planshet: bugungi topshiriq chapda doim ko'rinadi, ro'yxat o'ngda.
        <View className="flex-1 flex-row">
          <View className="bg-dark" style={{ width: sideWidth }}>
            <ScrollView
              contentContainerStyle={{ flexGrow: 1, padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
              showsVerticalScrollIndicator={false}
            >
              {heroBlock}
            </ScrollView>
            <HazardBand />
          </View>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ padding: 8, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, paddingRight: insets.right + 8 }}
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
          >
            <Page max={760}>{content}</Page>
          </ScrollView>
        </View>
      ) : (
        <>
      {/* Tepadan tortilganda ochiladigan joy to'q yashil — sarlavha bilan bir
          rang (oq yo'l-yo'l bo'shliq ko'rinmasin). */}
      <View pointerEvents="none" className="absolute left-0 right-0 top-0 bg-dark" style={{ height: '50%' }} />
      <ScrollView
        style={{ backgroundColor: 'transparent' }}
        contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom > 0 ? 16 : 24, backgroundColor: drv.bg }}
        showsVerticalScrollIndicator={false}
        refreshControl={refreshControl}
      >
        <View className="bg-dark px-4 pb-6" style={{ paddingTop: insets.top + 12 }}>
          <Page max={728}>{heroBlock}</Page>
        </View>
        <HazardBand />
        <Page max={760}>{content}</Page>
      </ScrollView>
        </>
      )}

      <Sheet open={!!undoStop} onClose={() => setUndoStop(null)} icon="arrow-undo" tone="amber" title={t.undoStopTitle}>
        {undoStop ? (
          <Text className="mt-2 text-center font-m700 text-[16px] text-dink" numberOfLines={2}>
            {nameText(undoStop.mahallaName)}
          </Text>
        ) : null}
        <Text className="mt-1 text-center font-m600 text-[14px] leading-[20px] text-ink2">{t.undoStopSub}</Text>
        <View className="pt-4">
          <DButton
            label={t.unmarkYes}
            variant="warnOutline"
            size="lg"
            onPress={() => {
              const target = undoStop;
              setUndoStop(null);
              // Server rad etsa belgi qaytadi — sababini ham aytamiz (jim qaytmasin).
              if (target) void toggle(target, false).then((why) => { if (why) showToast(why, 6000); });
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setUndoStop(null)} />
          </View>
        </View>
      </Sheet>
      {toast.node}
    </View>
  );
}

// ─── Entry ───────────────────────────────────────────────────────────────────

export default function DriverHome() {
  useAppearance();
  const { ready, vehicle, locked, scopeUnknown } = useSelectedVehicle();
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
  if (!vehicle && scopeUnknown) return <ScopeUnknown />;
  if (!vehicle && locked) return <NotAssigned />;
  if (!vehicle) return <VehiclePicker />;
  return <ShiftView key={vehicle.plate} vehicle={vehicle} />;
}
