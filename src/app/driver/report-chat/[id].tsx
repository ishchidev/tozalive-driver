import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { randomUUID } from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAxiosError } from 'axios';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_MESSAGE_MAX,
  driverKeys,
  fetchReportChat,
  fetchReports,
  markReportRead,
  sendReportMessage,
  type DriverReport,
  type ReportChat,
  type ReportMessage,
} from '@/api/driver';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import {
  REPORT_STATUS,
  REPORT_STATUS_ICON,
  chatTime,
  reportCategory,
  reportWhen,
} from '@/lib/report-meta';
import { AppBar, Chip, DCard, HazardBand, StateView } from '@/components/drv';
import { drv, drvShadow } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

/** Chat ochiq turganda yangi javoblarni tekshirish oralig'i. So'rov arzon
 *  (`after=` kursori, odatda bo'sh javob) — javob deyarli darhol ko'rinadi. */
const POLL_MS = 4000;
/** Yozilayotgan matn va yuborilmagan xabarlar — ekrandan chiqilsa ham yo'qolmaydi. */
const UNSENT_KEY = 'driver_chat_unsent_v1';

interface Pending {
  clientRequestId: string;
  body: string;
  failed: boolean;
}

/** id bo'yicha birlashtirish (takror yo'q, o'sish tartibida). */
function mergeMessages(a: ReportMessage[], b: ReportMessage[]): ReportMessage[] {
  const map = new Map<number, ReportMessage>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.id - y.id);
}

/** Ish varaqasi: muammo xabari — yozishmaning boshlanish nuqtasi. Tepada
 *  ilovaning ogohlantirish chizig'i (bosh sahifa sarlavhasi bilan bir motiv). */
function ReportTicket({
  report,
  statusLabel,
  statusTone,
}: {
  report: DriverReport;
  statusLabel: string;
  statusTone: React.ComponentProps<typeof Chip>['tone'];
}) {
  useAppearance();
  const cat = reportCategory(report.category);
  const icon = REPORT_STATUS_ICON[report.status];
  return (
    <View className="overflow-hidden rounded-dlg border border-dline bg-surface" style={drvShadow.sm}>
      <HazardBand height={8} />
      <View className="px-4 pb-4 pt-3.5">
        <View className="flex-row items-center">
          <View className="mr-3 h-12 w-12 items-center justify-center rounded-xl" style={{ backgroundColor: icon.bg }}>
            <Ionicons name={cat?.icon ?? 'alert-circle-outline'} size={24} color={icon.fg} />
          </View>
          <View className="mr-2 flex-1">
            <Text className="font-m800 text-[17px] leading-[21px] text-dink" numberOfLines={2}>
              {cat?.label ?? report.category}
            </Text>
            <Text className="mt-0.5 font-m600 text-[14px] text-ink2" numberOfLines={2}>
              {[reportWhen(report.createdAt), report.mahallaName].filter(Boolean).join(', ')}
            </Text>
          </View>
          <Chip label={statusLabel} tone={statusTone} small />
        </View>
        {report.note ? (
          <Text className="mt-3 font-m500 text-[16px] leading-[23px] text-dink">{report.note}</Text>
        ) : null}
      </View>
    </View>
  );
}

const SPINE_X = 22; // yo'l chizig'i markazi (chap ustun 44 px)
const NODE = 36;

/** Yo'l chizig'ining bir bo'lagi — qatorlar orasida uzluksiz davom etadi. */
function Spine({ height }: { height?: number }) {
  useAppearance();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: SPINE_X - 1.5,
        width: 3,
        top: 0,
        ...(height == null ? { bottom: 0 } : { height }),
        backgroundColor: drv.line,
        borderRadius: 2,
      }}
    />
  );
}

type Tone = 'muted' | 'ok' | 'danger';

/**
 * Jurnal yozuvi: chapda yo'l chizig'idagi belgi (dispetcher — minigarnitura,
 * siz — yuk mashinasi), o'ngda kim, qachon va matn. Hammasi bitta ustunda:
 * keksa haydovchi chap-o'ng sakramasdan yuqoridan pastga o'qiydi.
 */
function LogEntry({
  mine,
  name,
  time,
  body,
  status,
  statusTone = 'muted',
  compact,
  last,
  onPress,
}: {
  mine: boolean;
  name: string;
  time: string;
  body: string;
  status?: string;
  statusTone?: Tone;
  /** Shu muallifning ketma-ket xabari — belgi kichik, ism takrorlanmaydi. */
  compact?: boolean;
  last?: boolean;
  onPress?: () => void;
}) {
  useAppearance();
  const statusColor = statusTone === 'ok' ? drv.brandInk : statusTone === 'danger' ? drv.danger : drv.ink3;
  const footer = [compact ? time : null, status].filter(Boolean).join('   ');
  const row = (
    <View className="flex-row" style={{ paddingBottom: last ? 4 : 18 }}>
      <View style={{ width: SPINE_X * 2 }}>
        <Spine height={last ? (compact ? 11 : NODE / 2) : undefined} />
        {compact ? (
          <View className="items-center justify-center" style={{ height: 22 }}>
            <View
              style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: mine ? drv.accent : drv.dark, borderWidth: 3, borderColor: drv.bg }}
            />
          </View>
        ) : (
          <View
            className="items-center justify-center self-center"
            style={{ width: NODE, height: NODE, borderRadius: NODE / 2, backgroundColor: mine ? drv.accent : drv.dark, borderWidth: 3, borderColor: drv.bg }}
          >
            <Ionicons name={mine ? 'bus' : 'headset'} size={17} color={mine ? drv.dark : drv.accent} />
          </View>
        )}
      </View>
      <View className="flex-1 pl-2">
        {compact ? null : (
          <View className="mb-1.5 flex-row items-center" style={{ minHeight: NODE }}>
            <Text className="mr-2 flex-shrink font-m800 text-[15px]" style={{ color: mine ? drv.brandInk : drv.dark }} numberOfLines={1}>
              {name}
            </Text>
            {time ? <Text className="font-m700 text-[14px] text-ink2">{time}</Text> : null}
          </View>
        )}
        <View
          className="rounded-dmd px-4 py-3"
          style={
            mine
              ? {
                  backgroundColor: drv.white,
                  borderWidth: 1,
                  borderColor: drv.line,
                  borderLeftWidth: 5,
                  borderLeftColor: statusTone === 'danger' ? drv.danger : drv.brandInk,
                }
              : { backgroundColor: drv.dark }
          }
        >
          <Text selectable className="font-m500 text-[17px] leading-[24px]" style={{ color: mine ? '#0E1A13' : drv.white }}>
            {body}
          </Text>
        </View>
        {footer ? (
          <Text className="ml-1 mt-1.5 font-m700 text-[14px]" style={{ color: statusColor }}>
            {footer}
          </Text>
        ) : null}
      </View>
    </View>
  );
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${body}. ${status ?? ''}`} onPress={onPress} className="active:opacity-80">
        {row}
      </Pressable>
    );
  }
  return (
    <View accessible accessibilityLabel={`${name}${time ? `, ${time}` : ''}: ${body}. ${status ?? ''}`}>
      {row}
    </View>
  );
}

interface Entry {
  key: string;
  mine: boolean;
  name: string;
  time: string;
  body: string;
  at: number;
  status?: string;
  statusTone?: Tone;
  compact?: boolean;
  newMark?: boolean;
  onPress?: () => void;
}

function ReportChatInner() {
  useAppearance();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const reportId = typeof rawId === 'string' ? rawId : '';
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canWrite = !!user?.canDriveEdit;
  const { vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const chatKey = driverKeys.reportChat(reportId);

  // Report ma'lumoti — "Oxirgi xabarlar" bilan bir xil kesh (qayta so'rov yo'q).
  const reports = useQuery({
    queryKey: driverKeys.reports(plate),
    queryFn: () => fetchReports(plate),
    enabled: !!plate,
  });
  const report = reports.data?.find((r) => r.id === reportId) ?? null;

  // Kursor bilan: birinchi marta oxirgi sahifa, keyin faqat yangilari (after=).
  const chat = useQuery({
    queryKey: chatKey,
    enabled: !!reportId,
    refetchInterval: POLL_MS,
    queryFn: async (): Promise<ReportChat> => {
      const prev = qc.getQueryData<ReportChat>(chatKey);
      const lastId = prev?.messages[prev.messages.length - 1]?.id;
      const next = await fetchReportChat(reportId, lastId);
      if (!prev || !lastId) return next;
      return { ...next, messages: mergeMessages(prev.messages, next.messages) };
    },
  });
  const data = chat.data;
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const status = data?.status ?? report?.status ?? 'open';

  // "Yangi xabarlar" chizig'i — ekran ochilgandagi o'qilganlik holatiga ko'ra.
  const [firstReadId, setFirstReadId] = useState<number | null>(null);
  if (data && firstReadId === null) setFirstReadId(data.readId);
  const firstUnreadId = useMemo(() => {
    if (firstReadId === null) return null;
    return messages.find((m) => m.author === 'dispatcher' && m.id > firstReadId)?.id ?? null;
  }, [messages, firstReadId]);

  // Dispetcher javoblari ko'rildi → serverga "o'qildi" (ro'yxatdagi belgi o'chadi).
  const markedUpTo = useRef(0);
  useEffect(() => {
    if (!canWrite || !data) return;
    const lastPeer = [...data.messages].reverse().find((m) => m.author === 'dispatcher')?.id ?? 0;
    if (lastPeer <= data.readId || lastPeer <= markedUpTo.current) return;
    markedUpTo.current = lastPeer;
    markReportRead(reportId, lastPeer)
      .then(() => qc.invalidateQueries({ queryKey: driverKeys.reports(plate) }))
      .catch(() => {
        markedUpTo.current = 0;
      });
  }, [canWrite, data, reportId, plate, qc]);

  // ── Yuborish (optimistik pufakcha; xatoda "qayta yuborish") ───────────────
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);

  const deliver = useCallback(
    async (item: Pending) => {
      setPending((list) => list.map((p) => (p.clientRequestId === item.clientRequestId ? { ...p, failed: false } : p)));
      try {
        const msg = await sendReportMessage(reportId, item.body, item.clientRequestId);
        qc.setQueryData<ReportChat>(chatKey, (prev) =>
          prev ? { ...prev, messages: mergeMessages(prev.messages, [msg]), readId: Math.max(prev.readId, msg.id) } : prev,
        );
        setPending((list) => list.filter((p) => p.clientRequestId !== item.clientRequestId));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        void qc.invalidateQueries({ queryKey: chatKey });
        void qc.invalidateQueries({ queryKey: driverKeys.reports(plate) });
      } catch {
        // Matn yo'qolmaydi: pufakcha "qayta yuborish" holatida qoladi; bir xil
        // clientRequestId bilan qayta yuborish ikki marta yozmaydi.
        setPending((list) => list.map((p) => (p.clientRequestId === item.clientRequestId ? { ...p, failed: true } : p)));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
    },
    [reportId, qc, chatKey, plate],
  );

  // Saqlangan qoralama va yuborilmagan xabarlar: ochilganda tiklanadi va
  // yuborilmaganlari o'zi qayta yuboriladi (clientRequestId bir xil — ikki
  // marta yozilmaydi).
  // Foydalanuvchi bo'yicha: bitta telefonda boshqa odam kirsa, oldingisining
  // yuborilmagan xabari uning nomidan ketmaydi.
  const unsentKey = `${UNSENT_KEY}:${user?.id ?? 'none'}:${reportId}`;
  const [restored, setRestored] = useState(false);
  const deliverRef = useRef(deliver);
  useEffect(() => {
    deliverRef.current = deliver;
  });
  useEffect(() => {
    if (!reportId || !user?.id) return;
    let active = true;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(unsentKey);
        const saved = raw ? (JSON.parse(raw) as { text?: unknown; pending?: unknown }) : null;
        if (!active || !saved) return;
        if (typeof saved.text === 'string' && saved.text) setText((cur) => cur || (saved.text as string));
        const list = Array.isArray(saved.pending)
          ? (saved.pending as Pending[]).filter((p) => p && typeof p.clientRequestId === 'string' && typeof p.body === 'string')
          : [];
        if (list.length) {
          setPending((cur) => [...list.filter((p) => !cur.some((x) => x.clientRequestId === p.clientRequestId)), ...cur]);
          for (const item of list) void deliverRef.current(item);
        }
      } catch {
        // Buzilgan nusxa — bo'sh boshlanadi.
      } finally {
        if (active) setRestored(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [reportId, unsentKey, user?.id]);
  useEffect(() => {
    if (!restored) return;
    const empty = !text && pending.length === 0;
    void (empty
      ? AsyncStorage.removeItem(unsentKey)
      : AsyncStorage.setItem(unsentKey, JSON.stringify({ text, pending }))
    ).catch(() => {});
  }, [restored, text, pending, unsentKey]);

  const onSend = () => {
    const body = text.trim();
    if (!body) return;
    const item: Pending = { clientRequestId: randomUUID(), body: body.slice(0, REPORT_MESSAGE_MAX), failed: false };
    setPending((list) => [...list, item]);
    setText('');
    void deliver(item);
  };

  // Yangi xabar yoki klaviatura ochilganda — pastga.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toEnd = useCallback(() => {
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
  }, []);
  useEffect(toEnd, [messages.length, pending.length, keyboard, toEnd]);

  // Jurnal yozuvlari: server xabarlari + hali yuborilayotganlar. Bir
  // muallifning 3 daqiqa ichidagi ketma-ket xabari — ixcham (ism takrorlanmaydi).
  const lastMineId = [...messages].reverse().find((m) => m.author === 'driver')?.id ?? null;
  const entries: Entry[] = [];
  for (const m of messages) {
    const mine = m.author === 'driver';
    const read = mine && (data?.peerReadId ?? 0) >= m.id;
    const latest = mine && m.id === lastMineId;
    entries.push({
      key: `m${m.id}`,
      mine,
      name: mine ? t.chatMe : m.authorName ? `${t.chatDispatcher}, ${m.authorName}` : t.chatDispatcher,
      time: chatTime(m.createdAt),
      body: m.body,
      at: Date.parse(m.createdAt),
      status: latest ? (read ? `✓✓ ${t.chatRead}` : `✓ ${t.chatSent}`) : undefined,
      statusTone: latest && read ? 'ok' : 'muted',
      newMark: m.id === firstUnreadId,
    });
  }
  for (const p of pending) {
    entries.push({
      key: p.clientRequestId,
      mine: true,
      name: t.chatMe,
      time: '',
      body: p.body,
      at: Number.MAX_SAFE_INTEGER,
      status: p.failed ? t.chatFailed : t.chatSending,
      statusTone: p.failed ? 'danger' : 'muted',
      onPress: p.failed ? () => void deliver(p) : undefined,
    });
  }
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1];
    const b = entries[i];
    b.compact = !b.newMark && a.mine === b.mine && (b.at === Number.MAX_SAFE_INTEGER || b.at - a.at < 3 * 60 * 1000);
  }

  const cat = report ? reportCategory(report.category) : null;
  const st = REPORT_STATUS[status];

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        title={cat?.label ?? t.reportTitle}
        sub={t.chatSub}
        onBack={() => router.back()}
        right={<Chip label={st.label} tone={st.tone} />}
      />

      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 12, flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={toEnd}
      >
        {report ? <ReportTicket report={report} statusLabel={st.label} statusTone={st.tone} /> : null}
        {/* Varaqadan yo'l chizig'i boshlanadi. */}
        {report ? (
          <View style={{ height: 18 }}>
            <Spine />
          </View>
        ) : null}

        {chat.isLoading ? (
          <ActivityIndicator color={drv.brandInk} style={{ marginTop: 24 }} />
        ) : chat.isError && !data ? (
          <DCard>
            <StateView
              icon="cloud-offline-outline"
              tone="red"
              title={isAxiosError(chat.error) && chat.error.response?.status === 404 ? t.chatNotFound : t.loadFailed}
              action={t.retry}
              onAction={() => chat.refetch()}
            />
          </DCard>
        ) : entries.length === 0 ? (
          <View className="flex-row">
            <View className="items-center" style={{ width: SPINE_X * 2 }}>
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: drv.line }} />
            </View>
            <View className="flex-1 pl-2">
              <Text className="font-m800 text-[17px] leading-[20px] text-dink">{t.chatEmptyTitle}</Text>
              {canWrite ? (
                <Text className="mt-1 font-m500 text-[15px] leading-[21px] text-ink2">{t.chatEmptySub}</Text>
              ) : null}
            </View>
          </View>
        ) : (
          entries.map((e, i) => (
            <React.Fragment key={e.key}>
              {e.newMark ? (
                <View className="flex-row items-center" style={{ paddingBottom: 14 }}>
                  <View style={{ width: SPINE_X * 2, height: 30 }}>
                    <Spine />
                  </View>
                  <View className="flex-row items-center rounded-pill px-3 py-1.5" style={{ backgroundColor: drv.accent }}>
                    <Ionicons name="arrow-down" size={15} color={drv.dark} />
                    <Text className="ml-1 font-m800 text-[14px]" style={{ color: drv.dark }}>
                      {t.chatNewMark}
                    </Text>
                  </View>
                </View>
              ) : null}
              <LogEntry
                mine={e.mine}
                name={e.name}
                time={e.time}
                body={e.body}
                status={e.status}
                statusTone={e.statusTone}
                compact={e.compact}
                last={i === entries.length - 1}
                onPress={e.onPress}
              />
            </React.Fragment>
          ))
        )}

        {status === 'resolved' && canWrite ? (
          <View className="mt-1 flex-row items-center rounded-dmd bg-accentSoft px-3.5 py-3">
            <Ionicons name="checkmark-circle" size={20} color={drv.brandInk} />
            <Text className="ml-2 flex-1 font-m600 text-[14px] leading-[20px] text-accentInk">{t.chatResolvedNote}</Text>
          </View>
        ) : null}
      </ScrollView>

      {canWrite ? (
        <View
          className="border-t border-dline bg-surface px-3 pt-3"
          style={{ paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 12 }}
        >
          <View className="w-full flex-row items-end self-center" style={{ maxWidth: 734 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t.chatPlaceholder}
              placeholderTextColor={drv.ink3}
              accessibilityLabel={t.chatWrite}
              maxLength={REPORT_MESSAGE_MAX}
              multiline
              textAlignVertical="top"
              className="mr-2.5 max-h-[140px] min-h-[58px] flex-1 rounded-dmd border-[1.5px] border-dline bg-dbg px-4 py-3.5 font-m500 text-[17px] text-dink"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.chatSend}
              accessibilityState={{ disabled: !text.trim() }}
              disabled={!text.trim()}
              onPress={onSend}
              className={`h-[58px] min-w-[96px] flex-row items-center justify-center rounded-dmd px-3.5 ${
                text.trim() ? 'active:opacity-90' : 'opacity-40'
              }`}
              style={{ backgroundColor: drv.accent }}
            >
              <Ionicons name="send" size={20} color={drv.dark} />
              <Text className="ml-1.5 font-m800 text-[14px]" style={{ color: drv.dark }}>
                {t.chatSend}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export default function ReportChatScreen() {
  return <ReportChatInner />;
}
