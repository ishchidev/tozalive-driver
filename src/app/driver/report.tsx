import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { quickPosition } from '@/lib/quick-position';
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
import { t, tf, uzText, type StringKey } from '@/lib/i18n';
import {
  REPORT_CATEGORIES,
  REPORT_STATUS,
  REPORT_STATUS_ICON,
  reportCategory,
  reportWhen,
} from '@/lib/report-meta';
import { Toggle } from '@/components/toggle';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import { randomUUID } from 'expo-crypto';
import { serverMessage } from '@/api/session';
import { useAppearance } from '@/lib/appearance';

const CATEGORIES = REPORT_CATEGORIES;

/** Maket DRV-12 nosozlik turlari — backend kategoriyasi `vehicle_issue`,
 *  tanlangan tur izoh boshiga yoziladi ("Shina: …") — dispetcher o'qishi uchun
 *  ilova tilidan qat'i nazar o'zbekcha (uzText). */
const BREAKDOWN_REASONS = ['br_engine', 'br_tire', 'br_electric', 'br_hydraulic', 'br_other'] as const satisfies readonly StringKey[];
type BreakdownReason = (typeof BREAKDOWN_REASONS)[number];

/** "Oxirgi xabarlar" — dispetcher javobi kelganini bilish uchun yangilanadi. */
const REPORTS_POLL_MS = 15000;

/** Oxirgi xabar qatori: bosilsa — dispetcher bilan yozishma. Yangi javob
 *  bo'lsa qizil belgi va "N yangi javob" yozuvi (keksa haydovchi uchun so'z bilan). */
function RecentReport({ r }: { r: DriverReport }) {
  useAppearance();
  const cat = reportCategory(r.category);
  const st = REPORT_STATUS[r.status];
  const unread = r.unreadCount ?? 0;
  const count = r.messageCount ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${cat?.label ?? r.category}. ${st.label}. ${unread > 0 ? `${unread} ${t.chatNewOne}. ` : ''}${t.chatOpen}`}
      onPress={() => router.push({ pathname: '/driver/report-chat/[id]', params: { id: r.id } })}
      className={`mb-2.5 rounded-dmd border bg-surface px-4 py-3.5 active:bg-pressed ${
        unread > 0 ? 'border-[1.5px] border-danger' : 'border-dline'
      }`}
    >
      <View className="flex-row items-start">
        <View
          className="mr-3 h-12 w-12 items-center justify-center rounded-dsm"
          style={{ backgroundColor: REPORT_STATUS_ICON[r.status].bg }}
        >
          <Ionicons name={cat?.icon ?? 'alert-circle-outline'} size={24} color={REPORT_STATUS_ICON[r.status].fg} />
        </View>
        <View className="mr-2 flex-1 self-center">
          <Text className="font-m700 text-[15px] text-dink" numberOfLines={1}>
            {cat?.label ?? r.category}
          </Text>
          <Text className="mt-0.5 font-m500 text-[14px] text-ink2" numberOfLines={2}>
            {[reportWhen(r.createdAt), r.mahallaName, r.note].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Chip label={st.label} tone={st.tone} small />
      </View>
      <View className="mt-2.5 flex-row items-center border-t border-dline pt-2.5">
        <Ionicons
          name={unread > 0 ? 'chatbubble-ellipses' : 'chatbubbles-outline'}
          size={20}
          color={unread > 0 ? drv.danger : drv.brandInk}
        />
        <Text
          className="ml-2 flex-1 font-m700 text-[14px]"
          style={{ color: unread > 0 ? drv.dangerInk : drv.brandInk }}
          numberOfLines={1}
        >
          {unread > 0 ? `${unread} ${t.chatNewOne}` : count > 0 ? `${count} ${t.chatCount}` : t.chatWrite}
        </Text>
        {unread > 0 ? (
          <View className="mr-1.5 h-7 min-w-[28px] items-center justify-center rounded-full bg-danger px-2">
            <Text className="font-m800 text-[14px] text-white">{unread}</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={20} color={drv.ink3} />
      </View>
    </Pressable>
  );
}

function Option({ label, icon, selected, onPress }: { label: string; icon?: IconName; selected: boolean; onPress: () => void }) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      className={`mb-2.5 min-h-[62px] flex-row items-center rounded-dmd border-[1.5px] px-4 py-3 active:opacity-80 ${
        selected ? 'border-brandInk bg-accentSoft' : 'border-dline bg-surface'
      }`}
    >
      <View
        className="h-7 w-7 items-center justify-center rounded-full border-2"
        style={{ borderColor: selected ? drv.brandInk : drv.ink3 }}
      >
        {selected ? <View className="h-3.5 w-3.5 rounded-full bg-brand" /> : null}
      </View>
      {icon ? <Ionicons name={icon} size={24} color={selected ? drv.brandInk : drv.ink2} style={{ marginLeft: 12 }} /> : null}
      <Text className="ml-3 flex-1 font-m600 text-[15px] text-dink">{label}</Text>
    </Pressable>
  );
}

interface SentState {
  result: Exclude<EnqueueResult, 'failed'>;
  label: string;
  withLocation: boolean;
}

function DriverReportInner() {
  const { scheme } = useAppearance();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string }>();
  const breakdown = params.mode === 'breakdown';
  const { ready, vehicle } = useSelectedVehicle();
  const { enqueueWithError } = useOfflineQueue();
  const keyboard = useKeyboardHeight();
  const plate = vehicle?.plate ?? '';
  const shift = useShift(plate, { refetchInterval: 60000 });
  const { session } = useActiveSession(plate);
  const stop = shift.nextStop ?? shift.stops[shift.stops.length - 1] ?? null;
  const context = session
    ? { mahallaServiceId: session.mahallaServiceId, mahallaId: session.mahallaId, mahallaName: session.mahallaName, tuman: session.tuman }
    : stop;

  const [category, setCategory] = useState<ReportCategory | null>(breakdown ? 'vehicle_issue' : null);
  const [reason, setReason] = useState<BreakdownReason | null>(null);
  const [note, setNote] = useState('');
  const [attachLoc, setAttachLoc] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SentState | null>(null);
  // Ikki marta bosish ikkita xabar yaratmasin: render kutilmasdan bloklanadi.
  const sendingRef = useRef(false);
  // Bir xil xabarni qayta yuborish (masalan "yuborilmadi"dan keyin) — o'sha
  // so'rov identifikatori va koordinatalar bilan: server uni takrorlamaydi.
  const attemptRef = useRef<{ key: string; id: string; lat?: number; lng?: number } | null>(null);

  const reports = useQuery({
    queryKey: driverKeys.reports(plate),
    queryFn: () => fetchReports(plate),
    enabled: !!plate && !breakdown,
    refetchInterval: breakdown ? false : REPORTS_POLL_MS,
  });

  const send = useMutation({
    mutationFn: async (): Promise<{ result: EnqueueResult; withLocation: boolean; reason?: string | null }> => {
      if (!plate || !category) return { result: 'failed', withLocation: false };
      const text0 = note.trim();
      const key = JSON.stringify([category, breakdown ? reason : null, text0, attachLoc]);
      const prev = attemptRef.current?.key === key ? attemptRef.current : null;
      let lat: number | undefined = prev?.lat;
      let lng: number | undefined = prev?.lng;
      if (attachLoc && !prev) {
        // Ixtiyoriy: ko'pi bilan ~8 s kutiladi, topilmasa joylashuvsiz yuboriladi.
        const pos = await quickPosition();
        lat = pos?.lat;
        lng = pos?.lng;
      }
      const text = note.trim();
      const why = reason ? uzText(reason) : '';
      const fullNote = breakdown && reason ? (text ? `${why}: ${text}` : why) : text || undefined;
      // Offline navbat orqali: onlayn bo'lsa darhol, aks holda saqlanib keyin.
      const clientRequestId = prev?.id ?? randomUUID();
      attemptRef.current = { key, id: clientRequestId, lat, lng };
      const out = await enqueueWithError({
        kind: 'report.create',
        plate,
        payload: {
          clientRequestId,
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
      // Server rad etsa — uning sababi ko'rsatiladi ("yuborilmadi" o'zi yetarli emas).
      return { result: out.result, withLocation: lat != null, reason: out.error ? serverMessage(out.error) : null };
    },
    onSuccess: ({ result, withLocation, reason: why }) => {
      if (result === 'failed' || !category) {
        setError(why ? `${t.reportFailed}: ${why}` : `${t.reportFailed}. ${t.reportFailedHint}`);
        return;
      }
      attemptRef.current = null;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const label = breakdown ? t[reason ?? 'cat_vehicle_issue'] : CATEGORIES.find((c) => c.key === category)?.label ?? category;
      setSent({ result, label, withLocation });
      setNote('');
      setReason(null);
      if (!breakdown) setCategory(null);
      setError(null);
      if (!breakdown) void reports.refetch();
    },
    onError: () => setError(`${t.reportFailed}. ${t.reportFailedHint}`),
  });

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-dbg">
        <ActivityIndicator color={drv.brandInk} />
      </View>
    );
  }
  if (!vehicle) {
    return (
      <View className="flex-1 bg-dbg">
        <AppBar title={breakdown ? t.breakdownTitle : t.reportTitle} onBack={() => router.back()} />
        <View className="flex-1 justify-center p-4">
          <DCard>
            <StateView icon="car-outline" tone="amber" title={t.noVehicleTitle} text={t.noVehicleSub} />
          </DCard>
        </View>
      </View>
    );
  }

  const onSend = () => {
    if (send.isPending || sendingRef.current) return;
    if (breakdown ? !reason : !category) {
      setError(breakdown ? t.breakdownChoose : t.reportChooseType);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return;
    }
    sendingRef.current = true;
    send.mutate(undefined, { onSettled: () => { sendingRef.current = false; } });
  };

  const pct = session ? pctOf(session.progress) : null;
  // Dispetcher javob bergan xabarlar formaning ustida turadi — haydovchi
  // ularni pastga aylantirib qidirmaydi. Qolganlari odatdagidek pastda.
  const recent = (reports.data ?? []).slice(0, 10);
  const replied = recent.filter((r) => (r.unreadCount ?? 0) > 0);
  const others = recent.filter((r) => (r.unreadCount ?? 0) === 0);

  // ── DRV-13: yuborildi / navbatda ─────────────────────────────────────────
  if (sent) {
    const queued = sent.result === 'queued';
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 34, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 680, alignSelf: 'center' }}>
          <View className="items-center">
            <PopIcon
              icon={queued ? 'cloud-upload-outline' : 'checkmark'}
              size={82}
              bg={queued ? drv.warnSoft : breakdown ? drv.dangerSoft : drv.accentSoft}
              color={queued ? drv.warn : breakdown ? drv.danger : drv.brandInk}
            />
            <Text accessibilityRole="header" className="mt-4 text-center font-m800 text-[22px] text-dink" style={{ letterSpacing: -0.4 }}>
              {queued ? t.reportQueuedTitle : breakdown ? t.breakdownSentTitle : t.reportSentTitle}
            </Text>
            <Text className="mt-1.5 text-center font-m600 text-[14px] text-ink2">
              {queued ? t.reportQueuedSub : breakdown ? t.breakdownSentSub : t.reportSentSub}
            </Text>
          </View>

          <DCard className="mt-6 px-[18px] py-1">
            <View className="flex-row items-center justify-between border-b border-dline py-3.5">
              <Text className="font-m600 text-[15px] text-ink2">{t.vehicleLine}</Text>
              <Chip label={breakdown ? `${fmtPlate(plate)} · ${t.brokenWord}` : fmtPlate(plate)} tone={breakdown ? 'red' : 'gray'} />
            </View>
            <SumRow k={breakdown ? t.breakdownType : t.reportTypeRow} v={sent.label} />
            {context ? <SumRow k={t.taskRow} v={context.mahallaName} /> : null}
            {pct != null ? <SumRow k={t.doneProgressRow} v={`${pct}%`} accent /> : null}
            {session ? (
              <View className="flex-row items-center justify-between border-b border-dline py-3.5">
                <Text className="font-m600 text-[15px] text-ink2">{t.reportStatusRow}</Text>
                <Chip label={t.taskSaved} tone="green" />
              </View>
            ) : null}
            <SumRow k={t.locationRow} v={sent.withLocation ? t.locationAttached : t.locationNone} last />
          </DCard>

          {!queued ? (
            <View className="mt-3 flex-row items-center rounded-dlg border border-infoLine bg-infoSoft p-4">
              <ActivityIndicator color={drv.info} size="small" />
              <View className="ml-3 flex-1">
                <Text className="font-m800 text-[15px] text-infoInk">{breakdown ? t.dispatcherWaiting : t.reportWaiting}</Text>
                <Text className="mt-0.5 font-m600 text-[14px] text-infoInk">{session ? t.noRestartNeeded : t.reportWaitingHint}</Text>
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
      <StatusBar style="light" />
      <AppBar
        maxWidth={680}
        title={breakdown ? t.breakdownTitle : t.reportTitle}
        sub={breakdown ? undefined : t.reportProblemSub}
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 24, width: '100%', maxWidth: 680, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!breakdown && replied.length > 0 ? (
          <View className="mb-4">
            <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[16px] text-dangerInk">
              {t.repliesTitle}
            </Text>
            {replied.map((r) => <RecentReport key={r.id} r={r} />)}
          </View>
        ) : null}

        {/* Kontekst: qaysi mashina / mahalla — ma'lumot, ogohlantirish emas:
            qizil faqat nosozlik rejimida. */}
        <View
          className={`flex-row items-center rounded-dlg border p-4 ${
            breakdown ? 'border-dangerLine bg-dangerSoft' : 'border-dline bg-surface'
          }`}
        >
          <Ionicons name={breakdown ? 'warning-outline' : 'bus-outline'} size={22} color={breakdown ? drv.danger : drv.brandInk} />
          <View className="ml-2.5 flex-1">
            <Text className="font-m800 text-[15px] leading-[21px] text-dink" numberOfLines={2}>
              {t.vehicleLine} {fmtPlate(plate)}
              {context ? ` · ${context.mahallaName}` : ''}
            </Text>
            <Text
              className={`mt-0.5 font-m700 text-[14px] ${breakdown ? 'text-dangerInk' : 'text-ink2'}`}
              numberOfLines={2}
            >
              {pct != null
                ? tf('pctGps', { n: pct })
                : shift.totalCount > 0
                  ? tf('stopsDone', { done: shift.doneCount, total: shift.totalCount })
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
                  label={t[r]}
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
            className="min-h-[72px] rounded-dmd border-[1.5px] border-dline bg-surface px-3.5 py-3 font-m500 text-[15px] text-dink"
          />
        </View>

        {/* Butun qator bosiladi — kichik tugmani nishonlash shart emas. */}
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={t.attachLocation}
          accessibilityState={{ checked: attachLoc }}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setAttachLoc((v) => !v);
          }}
          className={`mt-3 min-h-[62px] flex-row items-center rounded-dmd border-[1.5px] px-4 py-3 active:opacity-80 ${
            attachLoc ? 'border-brandInk bg-accentSoft' : 'border-dline bg-surface'
          }`}
        >
          <View className="h-9 w-9 items-center justify-center rounded-full bg-surface">
            <Ionicons name={attachLoc ? 'location' : 'location-outline'} size={20} color={attachLoc ? drv.brandInk : drv.ink2} />
          </View>
          <Text className="ml-3 mr-3 flex-1 font-m600 text-[15px] text-dink">{t.attachLocation}</Text>
          <Toggle value={attachLoc} on={drv.brandInk} off={drv.ink3} />
        </Pressable>

        {!breakdown && !(replied.length > 0 && others.length === 0) ? (
          <>
            <View className="mb-2.5 mt-7 flex-row items-center justify-between">
              <Text accessibilityRole="header" className="font-m700 text-[14px] text-ink2">{t.recentReports}</Text>
              {/* Ro'yxat faqat shu mashinaniki — raqami ko'rinib tursin. */}
              <Text className="font-m800 text-[14px] text-dink">{fmtPlate(plate)}</Text>
            </View>
            {reports.isLoading ? (
              <ActivityIndicator color={drv.brandInk} />
            ) : reports.isError ? (
              <DCard>
                <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} action={t.retry} onAction={() => reports.refetch()} />
              </DCard>
            ) : others.length === 0 ? (
              <Text className="font-m500 text-[14px] text-ink2">{t.noReports}</Text>
            ) : (
              others.map((r) => <RecentReport key={r.id} r={r} />)
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Amal paneli — bosh barmoq zonasi */}
      {/* Klaviatura ochiq bo'lsa pastki xavfsiz zona qo'shilmaydi (aks holda
          tugma bilan klaviatura orasida bo'sh oq joy qolardi). */}
      <View className="border-t border-dline bg-surface px-4 pt-3" style={{ paddingBottom: keyboard > 0 ? 10 : insets.bottom + 14 }}>
        {error ? (
          <View accessibilityRole="alert" className="mb-2.5 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-2.5">
            <Ionicons name="alert-circle" size={17} color={drv.danger} />
            <Text className="ml-2 flex-1 font-m600 text-[14px] text-dangerInk">{error}</Text>
          </View>
        ) : null}
        <View className="w-full self-center" style={{ maxWidth: 648 }}>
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
