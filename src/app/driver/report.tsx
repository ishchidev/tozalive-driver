import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  driverKeys,
  fetchReports,
  type DriverReport,
  type ReportCategory,
} from '@/api/driver';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useOfflineQueue, type EnqueueResult } from '@/lib/offline-queue';
import { ModuleGate } from '@/lib/module-gate';
import { useShift } from '@/lib/use-shift';
import { useActiveSession } from '@/lib/use-session';
import { fmtPlate, pctOf } from '@/lib/format';
import {
  AppBar,
  Chip,
  DButton,
  DCard,
  Eyebrow,
  PopIcon,
  StateView,
  SumRow,
  type IconName,
} from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

const CATEGORIES: { key: ReportCategory; icon: IconName; label: string }[] = [
  { key: 'vehicle_issue', icon: 'construct-outline', label: t.cat_vehicle_issue },
  { key: 'road_blocked', icon: 'warning-outline', label: t.cat_road_blocked },
  { key: 'bin_broken', icon: 'trash-outline', label: t.cat_bin_broken },
  { key: 'access_denied', icon: 'lock-closed-outline', label: t.cat_access_denied },
  { key: 'other', icon: 'ellipsis-horizontal', label: t.cat_other },
];

/** Maket DRV-12 nosozlik turlari — backend kategoriyasi `vehicle_issue`,
 *  tanlangan tur izoh boshiga yoziladi ("Shina: …"). */
const BREAKDOWN_REASONS = [t.br_engine, t.br_tire, t.br_electric, t.br_hydraulic, t.br_other];

const STATUS: Record<DriverReport['status'], { label: string; tone: 'red' | 'blue' | 'green' }> = {
  open: { label: t.status_open, tone: 'red' },
  seen: { label: t.status_seen, tone: 'blue' },
  resolved: { label: t.status_resolved, tone: 'green' },
};

function when(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Option({ label, icon, selected, onPress }: { label: string; icon?: IconName; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      className={`mb-2.5 min-h-[54px] flex-row items-center rounded-dmd border-[1.5px] px-[15px] py-3 active:opacity-80 ${
        selected ? 'border-brand bg-accentSoft' : 'border-dline bg-white'
      }`}
    >
      <View
        className="h-[22px] w-[22px] items-center justify-center rounded-full border-2"
        style={{ borderColor: selected ? drv.brand : '#CBD4CD' }}
      >
        {selected ? <View className="h-[11px] w-[11px] rounded-full bg-brand" /> : null}
      </View>
      {icon ? <Ionicons name={icon} size={18} color={selected ? drv.brand : drv.ink2} style={{ marginLeft: 12 }} /> : null}
      <Text className="ml-3 flex-1 font-m600 text-[14.5px] text-[#0E1A13]">{label}</Text>
    </Pressable>
  );
}

interface SentState {
  result: Exclude<EnqueueResult, 'failed'>;
  label: string;
  withLocation: boolean;
}

function DriverReportInner() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();
  const breakdown = params.mode === 'breakdown';
  const { ready, vehicle } = useSelectedVehicle();
  const { enqueue } = useOfflineQueue();
  const plate = vehicle?.plate ?? '';
  const shift = useShift(plate, { refetchInterval: 60000 });
  const { session } = useActiveSession(plate);
  const stop = shift.nextStop ?? shift.stops[shift.stops.length - 1] ?? null;
  const context = session
    ? { mahallaServiceId: session.mahallaServiceId, mahallaId: session.mahallaId, mahallaName: session.mahallaName, tuman: session.tuman }
    : stop;

  const [category, setCategory] = useState<ReportCategory | null>(breakdown ? 'vehicle_issue' : null);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [attachLoc, setAttachLoc] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SentState | null>(null);

  const reports = useQuery({
    queryKey: driverKeys.reports(plate),
    queryFn: () => fetchReports(plate),
    enabled: !!plate && !breakdown,
  });

  const send = useMutation({
    mutationFn: async (): Promise<{ result: EnqueueResult; withLocation: boolean }> => {
      if (!plate || !category) return { result: 'failed', withLocation: false };
      let lat: number | undefined;
      let lng: number | undefined;
      if (attachLoc) {
        try {
          const perm = await Location.requestForegroundPermissionsAsync();
          if (perm.status === 'granted') {
            const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
          }
        } catch {
          // location optional — send without it.
        }
      }
      const text = note.trim();
      const fullNote = breakdown && reason ? (text ? `${reason}: ${text}` : reason) : text || undefined;
      // Offline navbat orqali: onlayn bo'lsa darhol, aks holda saqlanib keyin.
      const result = await enqueue({
        kind: 'report.create',
        plate,
        payload: {
          plate,
          category,
          note: fullNote ? fullNote.slice(0, 1000) : undefined,
          mahallaServiceId: context?.mahallaServiceId,
          mahallaId: context?.mahallaId ?? undefined,
          mahallaName: context?.mahallaName,
          tuman: context?.tuman ?? vehicle?.tuman ?? undefined,
          lat,
          lng,
        },
      });
      return { result, withLocation: lat != null };
    },
    onSuccess: ({ result, withLocation }) => {
      if (result === 'failed' || !category) {
        setError(t.reportFailed);
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const label = breakdown ? reason ?? t.cat_vehicle_issue : CATEGORIES.find((c) => c.key === category)?.label ?? category;
      setSent({ result, label, withLocation });
      setNote('');
      setReason(null);
      if (!breakdown) setCategory(null);
      setError(null);
      if (!breakdown) void reports.refetch();
    },
    onError: () => setError(t.reportFailed),
  });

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
        <AppBar tone="plain" title={breakdown ? t.breakdownTitle : t.reportTitle} onBack={() => router.back()} />
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView icon="car-outline" tone="amber" title={t.noVehicleTitle} text={t.noVehicleSub} />
          </DCard>
        </View>
      </View>
    );
  }

  const onSend = () => {
    if (send.isPending) return;
    if (breakdown ? !reason : !category) {
      setError(breakdown ? t.breakdownChoose : t.reportChooseType);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    send.mutate();
  };

  const pct = session ? pctOf(session.progress) : null;

  // ── DRV-13: yuborildi / navbatda ─────────────────────────────────────────
  if (sent) {
    const queued = sent.result === 'queued';
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 34, paddingBottom: insets.bottom + 24 }}>
          <View className="items-center">
            <PopIcon
              icon={queued ? 'cloud-upload-outline' : 'checkmark'}
              size={82}
              bg={queued ? drv.warnSoft : breakdown ? drv.dangerSoft : drv.accentSoft}
              color={queued ? drv.warn : breakdown ? drv.danger : drv.brand}
            />
            <Text accessibilityRole="header" className="mt-4 text-center font-m800 text-[24px] text-[#0E1A13]" style={{ letterSpacing: -0.4 }}>
              {queued ? t.reportQueuedTitle : breakdown ? t.breakdownSentTitle : t.reportSentTitle}
            </Text>
            <Text className="mt-1.5 text-center font-m600 text-[13.5px] text-ink2">
              {queued ? t.reportQueuedSub : breakdown ? t.breakdownSentSub : t.reportSentSub}
            </Text>
          </View>

          <DCard className="mt-6 px-[18px] py-1">
            <View className="flex-row items-center justify-between border-b border-dline py-3.5">
              <Text className="font-m600 text-[14.5px] text-ink2">{t.vehicleLine}</Text>
              <Chip label={breakdown ? `${fmtPlate(plate)} · ${t.brokenWord}` : fmtPlate(plate)} tone={breakdown ? 'red' : 'gray'} />
            </View>
            <SumRow k={breakdown ? t.breakdownType : t.reportTypeRow} v={sent.label} />
            {context ? <SumRow k={t.taskRow} v={context.mahallaName} /> : null}
            {pct != null ? <SumRow k={t.doneProgressRow} v={`${pct}%`} accent /> : null}
            {session ? (
              <View className="flex-row items-center justify-between border-b border-dline py-3.5">
                <Text className="font-m600 text-[14.5px] text-ink2">{t.reportStatusRow}</Text>
                <Chip label={t.taskSaved} tone="green" />
              </View>
            ) : null}
            <SumRow k={t.locationRow} v={sent.withLocation ? t.locationAttached : t.locationNone} last />
          </DCard>

          {!queued ? (
            <View className="mt-3 flex-row items-center rounded-dlg border border-[#CFDCF8] bg-infoSoft p-4">
              <ActivityIndicator color={drv.info} size="small" />
              <View className="ml-3 flex-1">
                <Text className="font-m800 text-[14.5px] text-[#1F52C0]">{breakdown ? t.dispatcherWaiting : t.reportWaiting}</Text>
                <Text className="mt-0.5 font-m600 text-[12px] text-[#3B62C0]">{session ? t.noRestartNeeded : t.reportWaitingHint}</Text>
              </View>
            </View>
          ) : null}

          <View className="mt-6">
            {session ? (
              <DButton label={t.backToWork} size="xl" icon="play" onPress={() => router.back()} />
            ) : (
              <DButton label={t.reportToHome} size="xl" icon="home" onPress={() => router.dismissTo('/driver')} />
            )}
            <View className="mt-2">
              <DButton label={t.reportAnother} variant="ghost" size="md" haptic={false} onPress={() => setSent(null)} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── DRV-12: forma ────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView className="flex-1 bg-dbg" behavior="padding">
      <StatusBar style="dark" />
      <AppBar
        tone="plain"
        title={breakdown ? t.breakdownTitle : t.reportTitle}
        sub={breakdown ? undefined : t.reportProblemSub}
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Kontekst: qaysi mashina / mahalla — ma'lumot, ogohlantirish emas:
            qizil faqat nosozlik rejimida. */}
        <View
          className={`flex-row items-center rounded-dlg border p-4 ${
            breakdown ? 'border-[#F2D3D3] bg-dangerSoft' : 'border-dline bg-white'
          }`}
        >
          <Ionicons name={breakdown ? 'warning-outline' : 'bus-outline'} size={22} color={breakdown ? drv.danger : drv.brand} />
          <View className="ml-2.5 flex-1">
            <Text className="font-m800 text-[14.5px] leading-[19px] text-[#0E1A13]" numberOfLines={2}>
              {t.vehicleLine} {fmtPlate(plate)}
              {context ? ` · ${context.mahallaName}` : ''}
            </Text>
            <Text
              className={`mt-0.5 font-m700 text-[12px] ${breakdown ? 'text-[#B02A2A]' : 'text-ink2'}`}
              numberOfLines={2}
            >
              {pct != null
                ? `${pct}${t.pctDoneGps}`
                : shift.totalCount > 0
                  ? `${shift.doneCount}/${shift.totalCount} ${t.mahallasUnit} ${t.doneUnit}`
                  : vehicle.tuman ?? ''}
            </Text>
          </View>
        </View>

        <View className="mt-5">
          <Eyebrow>{breakdown ? t.breakdownType : t.reportType}</Eyebrow>
          {breakdown
            ? BREAKDOWN_REASONS.map((r) => (
                <Option
                  key={r}
                  label={r}
                  selected={reason === r}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setReason(r);
                    setError(null);
                  }}
                />
              ))
            : CATEGORIES.map((c) => (
                <Option
                  key={c.key}
                  label={c.label}
                  icon={c.icon}
                  selected={category === c.key}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setCategory(c.key);
                    setError(null);
                  }}
                />
              ))}
        </View>

        <View className="mt-3">
          <Eyebrow>{t.reportNote}</Eyebrow>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder={breakdown ? t.breakdownNotePh : t.reportNotePlaceholder}
            placeholderTextColor={drv.ink3}
            accessibilityLabel={t.reportNote}
            maxLength={900}
            multiline
            textAlignVertical="top"
            className="min-h-[72px] rounded-dmd border-[1.5px] border-dline bg-white px-3.5 py-3 font-m500 text-[14px] text-[#0E1A13]"
          />
        </View>

        <View className="mt-3 min-h-[56px] flex-row items-center rounded-dmd border-[1.5px] border-dline bg-white px-4">
          <Ionicons name="location-outline" size={19} color={drv.brand} />
          <Text className="ml-2.5 flex-1 font-m600 text-[14px] text-[#0E1A13]">{t.attachLocation}</Text>
          <Switch
            accessibilityLabel={t.attachLocation}
            value={attachLoc}
            onValueChange={setAttachLoc}
            trackColor={{ true: drv.brand, false: drv.line }}
            thumbColor={drv.white}
          />
        </View>

        {!breakdown ? (
          <>
            <Text accessibilityRole="header" className="mb-2.5 mt-7 font-m700 text-[13px] text-ink2">{t.recentReports}</Text>
            {reports.isLoading ? (
              <ActivityIndicator color={drv.brand} />
            ) : reports.isError ? (
              <DCard>
                <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} action={t.retry} onAction={() => reports.refetch()} />
              </DCard>
            ) : (reports.data?.length ?? 0) === 0 ? (
              <Text className="font-m500 text-[13px] text-ink2">{t.noReports}</Text>
            ) : (
              (reports.data ?? []).slice(0, 10).map((r) => {
                const cat = CATEGORIES.find((c) => c.key === r.category);
                const st = STATUS[r.status];
                return (
                  <View key={r.id} className="mb-2.5 flex-row items-center rounded-dmd border border-dline bg-white px-4 py-3.5">
                    <View className="mr-3 h-11 w-11 items-center justify-center rounded-xl bg-dbg">
                      <Ionicons name={cat?.icon ?? 'alert-circle-outline'} size={19} color={drv.ink2} />
                    </View>
                    <View className="mr-2 flex-1">
                      <Text className="font-m700 text-[14px] text-[#0E1A13]" numberOfLines={1}>
                        {cat?.label ?? r.category}
                      </Text>
                      <Text className="mt-0.5 font-m500 text-[12px] text-ink2" numberOfLines={2}>
                        {[when(r.createdAt), r.mahallaName, r.note].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Chip label={st.label} tone={st.tone} small />
                  </View>
                );
              })
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Amal paneli — bosh barmoq zonasi */}
      <View className="border-t border-dline bg-white px-4 pt-3" style={{ paddingBottom: insets.bottom + 14 }}>
        {error ? (
          <View accessibilityRole="alert" className="mb-2.5 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-2.5">
            <Ionicons name="alert-circle" size={17} color={drv.danger} />
            <Text className="ml-2 flex-1 font-m600 text-[13px] text-[#B02A2A]">{error}</Text>
          </View>
        ) : null}
        <DButton
          label={breakdown ? t.breakdownSend : t.reportSendCta}
          variant={breakdown ? 'danger' : 'primary'}
          size="xl"
          icon="send"
          dimmed={breakdown ? !reason : !category}
          loading={send.isPending}
          onPress={onSend}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

export default function DriverReportScreen() {
  return (
    <ModuleGate need="drive-edit">
      <DriverReportInner />
    </ModuleGate>
  );
}
