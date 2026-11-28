// Dispetcherdan: qo'shimcha topshiriqlar (maktab, bog'cha, yuridik tashkilot,
// yo'nalish o'zgarishi...) va yozishma — matn, rasm, ovozli xabar.
// Tepada ochiq topshiriqlar katta tugmalar bilan: "Qabul qildim" →
// "Bajarildi"; pastda xabarlar va javob yozish.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { randomUUID } from 'expo-crypto';
import { useQueryClient } from '@tanstack/react-query';
import {
  INBOX_MESSAGE_MAX,
  inboxKeys,
  isOpenTask,
  markInboxRead,
  sendInboxText,
  setTaskStatus,
  type DriverInbox,
  type DriverTask,
  type DriverTaskStatus,
} from '@/api/inbox';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import { INBOX_SCREEN_POLL_MS, useInbox } from '@/lib/use-inbox';
import { applySent } from '@/lib/chat-cursor';
import { AppBar, Chip, DButton, DCard, StateView } from '@/components/drv';
import { MessageRow, TASK_KIND, TASK_STATUS } from '@/components/inbox-thread';
import { Pulse } from '@/components/pulse';
import { drv, drvShadow } from '@/theme/tokens';
import { nameText, serverText, t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

// ─── Topshiriq kartasi ───────────────────────────────────────────────────────

function TaskCard({
  task,
  canEdit,
  busy,
  onStatus,
}: {
  task: DriverTask;
  canEdit: boolean;
  busy: boolean;
  onStatus: (task: DriverTask, status: DriverTaskStatus) => void;
}) {
  useAppearance();
  const [confirmDecline, setConfirmDecline] = useState(false);
  const kind = TASK_KIND[task.kind] ?? TASK_KIND.other;
  const st = TASK_STATUS[task.status];
  const open = isOpenTask(task);
  const fresh = task.status === 'new';
  // "Qabul qildim" o'rnida darhol "Bajardim" chiqadi: ikki marta bosish
  // topshiriqni tasodifan yopmasin — holat o'zgargach 2 s kutiladi.
  const [cooling, setCooling] = useState(false);
  const firstStatus = useRef(task.status);
  useEffect(() => {
    if (task.status === firstStatus.current) return;
    firstStatus.current = task.status;
    setCooling(true);
    const id = setTimeout(() => setCooling(false), 2000);
    return () => clearTimeout(id);
  }, [task.status]);
  return (
    <View
      className={`mb-3 overflow-hidden rounded-dlg border ${open ? 'bg-surface' : 'bg-graySoft'}`}
      style={[open ? drvShadow.sm : null, { borderColor: fresh ? drv.warn : drv.line, borderWidth: fresh ? 2 : 1 }]}
    >
      <View className="px-4 pb-4 pt-3.5">
        <View className="flex-row items-start">
          <View className="mr-3 h-12 w-12 items-center justify-center rounded-dsm" style={{ backgroundColor: fresh ? drv.warnSoft : drv.accentSoft }}>
            <Ionicons name={kind.icon} size={26} color={fresh ? drv.warnInk : drv.brandInk} />
          </View>
          {/* Holat belgisi tur yonida: sarlavha butun kenglikda, so'z o'rtasidan bo'linmaydi. */}
          <View className="flex-1">
            <View className="flex-row flex-wrap items-center justify-between gap-1.5">
              <Text className="font-m700 text-[14px] uppercase" style={{ color: fresh ? drv.warnInk : drv.brandInk, letterSpacing: 0.5 }}>
                {t[kind.label]}
              </Text>
              <Chip label={t[st.label]} tone={st.tone} small />
            </View>
            <Text className="mt-1 font-m800 text-[17px] leading-[21px] text-dink">{nameText(task.title)}</Text>
          </View>
        </View>
        {task.address ? (
          <View className="mt-3 flex-row items-start">
            <Ionicons name="location" size={18} color={drv.ink2} style={{ marginTop: 2 }} />
            <Text className="ml-1.5 flex-1 font-m600 text-[15px] leading-[20px] text-dink">{nameText(task.address)}</Text>
          </View>
        ) : null}
        {task.note ? <Text className="mt-2 font-m500 text-[15px] leading-[21px] text-ink2">{nameText(task.note)}</Text> : null}
        <Text className="mt-2 font-m600 text-[14px] text-ink3">
          {task.taskDate}
          {task.createdBy ? ` · ${task.createdBy}` : ''}
        </Text>

        {canEdit && open ? (
          confirmDecline ? (
            <View className="mt-3.5">
              <Text className="mb-2 font-m700 text-[14px] text-dangerInk">{t.taskDeclineAsk}</Text>
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <DButton label={t.cancel} variant="outline" size="md" haptic={false} onPress={() => setConfirmDecline(false)} />
                </View>
                <View className="flex-1">
                  <DButton
                    label={t.taskDeclineYes}
                    variant="danger"
                    size="md"
                    loading={busy}
                    onPress={() => {
                      setConfirmDecline(false);
                      onStatus(task, 'declined');
                    }}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View className="mt-3.5">
              <Pulse active={!cooling && !busy}>
                <DButton
                  label={fresh ? t.taskAccept : t.taskDone}
                  icon={fresh ? 'thumbs-up' : 'checkmark-done'}
                  variant="primary"
                  size="lg"
                  loading={busy}
                  disabled={cooling}
                  onPress={() => onStatus(task, fresh ? 'accepted' : 'done')}
                />
              </Pulse>
              <View className="mt-2">
                <DButton label={t.taskDecline} variant="ghost" size="md" haptic={false} onPress={() => setConfirmDecline(true)} />
              </View>
            </View>
          )
        ) : null}
      </View>
    </View>
  );
}

// ─── Ekran ───────────────────────────────────────────────────────────────────

interface Pending {
  clientRequestId: string;
  body: string;
  failed: boolean;
}

export default function InboxScreen() {
  useAppearance();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canEdit = !!user?.canDriveEdit;
  const { vehicle } = useSelectedVehicle();
  const plate = vehicle?.plate ?? '';
  const key = inboxKeys.inbox(plate);
  const inbox = useInbox(plate, INBOX_SCREEN_POLL_MS);
  const data = inbox.data;
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const openTasks = tasks.filter(isOpenTask);
  const closedTasks = tasks.filter((x) => !isOpenTask(x)).slice(0, 5);
  const taskById = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const [viewer, setViewer] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Ko'rilgan dispetcher xabarlari → o'qildi (topshiriqlar ham "ko'rildi").
  const marked = useRef(0);
  useEffect(() => {
    if (!canEdit || !data) return;
    const lastPeer = [...data.messages].reverse().find((m) => m.author === 'dispatcher')?.id ?? 0;
    const hasUnseenTask = data.tasks.some((x) => !x.seenAt && x.status !== 'cancelled');
    if ((lastPeer <= data.readId && !hasUnseenTask) || (lastPeer <= marked.current && !hasUnseenTask)) return;
    marked.current = Math.max(lastPeer, marked.current);
    markInboxRead(plate, Math.max(lastPeer, data.readId))
      .then(({ readId }) => qc.setQueryData<DriverInbox>(key, (prev) => (prev ? { ...prev, readId, unread: 0 } : prev)))
      .catch(() => {
        marked.current = 0;
      });
  }, [canEdit, data, plate, qc, key]);

  // Topshiriq holati.
  // Bir nechta topshiriq bir vaqtda: biri tugashi boshqasining tugmasini
  // ochib yubormaydi; ref — tez ikki bosish ikki marta yubormaydi.
  const busyRef = useRef(new Set<string>());
  const [busyTasks, setBusyTasks] = useState<ReadonlySet<string>>(new Set());
  const onStatus = useCallback(
    async (task: DriverTask, status: DriverTaskStatus) => {
      if (busyRef.current.has(task.id)) return;
      busyRef.current.add(task.id);
      setBusyTasks(new Set(busyRef.current));
      setError(null);
      try {
        const next = await setTaskStatus(plate, task.id, status);
        qc.setQueryData<DriverInbox>(key, (prev) =>
          prev ? { ...prev, tasks: prev.tasks.map((x) => (x.id === next.id ? next : x)) } : prev,
        );
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (e) {
        const msg = (e as { response?: { data?: { message?: unknown } } }).response?.data?.message;
        setError(typeof msg === 'string' ? serverText(msg) : t.loadFailed);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        void inbox.refetch();
      } finally {
        busyRef.current.delete(task.id);
        setBusyTasks(new Set(busyRef.current));
      }
    },
    [plate, qc, key, inbox],
  );

  // Matnli javob (optimistik; xatoda bosib qayta yuboriladi).
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Pending[]>([]);
  const deliver = useCallback(
    async (item: Pending) => {
      setPending((list) => list.map((p) => (p.clientRequestId === item.clientRequestId ? { ...p, failed: false } : p)));
      try {
        const msg = await sendInboxText(plate, item.body, item.clientRequestId);
        // Kursor va readId joyida qoladi: orada kelgan dispetcher xabarlari
        // darhol so'raladi va "o'qildi" belgisini o'tkazib yubormaydi.
        qc.setQueryData<DriverInbox>(key, (prev) => (prev ? applySent(prev, msg) : prev));
        setPending((list) => list.filter((p) => p.clientRequestId !== item.clientRequestId));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        void qc.invalidateQueries({ queryKey: key });
      } catch {
        setPending((list) => list.map((p) => (p.clientRequestId === item.clientRequestId ? { ...p, failed: true } : p)));
      }
    },
    [plate, qc, key],
  );
  const onSend = () => {
    const body = text.trim();
    if (!body) return;
    const item: Pending = { clientRequestId: randomUUID(), body: body.slice(0, INBOX_MESSAGE_MAX), failed: false };
    setPending((list) => [...list, item]);
    setText('');
    void deliver(item);
  };

  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toEnd = useCallback(() => {
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
  }, []);
  useEffect(toEnd, [messages.length, pending.length, keyboard, toEnd]);

  const lastMineId = [...messages].reverse().find((m) => m.author === 'driver')?.id ?? null;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.inboxTitle} sub={vehicle?.plate} onBack={() => router.back()} />

      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerStyle={{ padding: 16, paddingBottom: 12, flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        {error ? (
          <View className="mb-3 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-3">
            <Ionicons name="alert-circle" size={20} color={drv.danger} />
            <Text className="ml-2 flex-1 font-m600 text-[14px] text-dangerInk">{error}</Text>
          </View>
        ) : null}

        {inbox.isLoading ? (
          <ActivityIndicator color={drv.brandInk} style={{ marginTop: 24 }} />
        ) : inbox.isError && !data ? (
          <DCard>
            <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} action={t.retry} onAction={() => inbox.refetch()} />
          </DCard>
        ) : (
          <>
            <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[17px] text-dink">
              {openTasks.length ? `${t.inboxTasks} (${openTasks.length})` : t.inboxTasks}
            </Text>
            {openTasks.length === 0 ? (
              <View className="mb-4 flex-row items-center rounded-dmd border border-dline bg-surface px-4 py-3.5">
                <Ionicons name="checkmark-circle-outline" size={22} color={drv.brandInk} />
                <Text className="ml-2 flex-1 font-m600 text-[14px] text-ink2">{t.inboxNoTasks}</Text>
              </View>
            ) : (
              openTasks.map((task) => (
                <TaskCard key={task.id} task={task} canEdit={canEdit} busy={busyTasks.has(task.id)} onStatus={onStatus} />
              ))
            )}
            {closedTasks.map((task) => (
              <TaskCard key={task.id} task={task} canEdit={false} busy={false} onStatus={onStatus} />
            ))}

            <Text accessibilityRole="header" className="mb-3 mt-3 font-m800 text-[17px] text-dink">
              {t.inboxMessages}
            </Text>
            {messages.length === 0 && pending.length === 0 ? (
              <Text className="mb-4 font-m500 text-[14px] leading-[20px] text-ink2">{t.inboxEmpty}</Text>
            ) : null}
            {messages.map((m) => {
              const mine = m.author === 'driver';
              const read = mine && (data?.peerReadId ?? 0) >= m.id;
              return (
                <MessageRow
                  key={m.id}
                  m={m}
                  plate={plate}
                  mine={mine}
                  task={m.taskId ? taskById.get(m.taskId) ?? null : null}
                  status={mine && m.id === lastMineId ? (read ? `✓✓ ${t.chatRead}` : `✓ ${t.chatSent}`) : undefined}
                  onOpenImage={setViewer}
                />
              );
            })}
            {pending.map((p) => (
              <Pressable
                key={p.clientRequestId}
                disabled={!p.failed}
                onPress={() => void deliver(p)}
                accessibilityRole={p.failed ? 'button' : undefined}
                accessibilityLabel={p.failed ? `${t.chatFailed}. ${t.retry}` : undefined}
                className="mb-4 items-end"
              >
                <View className="rounded-dmd border border-dline bg-surface px-3.5 py-3" style={{ maxWidth: '88%' }}>
                  <Text className="font-m500 text-[16px] leading-[23px] text-dink">{p.body}</Text>
                </View>
                <Text className="mt-1 px-1 font-m700 text-[14px]" style={{ color: p.failed ? drv.dangerInk : drv.ink3 }}>
                  {p.failed ? t.chatFailed : t.chatSending}
                </Text>
                {p.failed ? (
                  <View className="mt-1.5 min-h-[48px] flex-row items-center rounded-pill border border-dangerLine bg-dangerSoft px-4">
                    <Ionicons name="refresh" size={18} color={drv.dangerInk} />
                    <Text className="ml-1.5 font-m700 text-[14px] text-dangerInk">{t.retry}</Text>
                  </View>
                ) : null}
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>

      {canEdit ? (
        <View className="border-t border-dline bg-surface px-3 pt-3" style={{ paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 12 }}>
          <View className="w-full flex-row items-end self-center" style={{ maxWidth: 734 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t.inboxPlaceholder}
              placeholderTextColor={drv.ink3}
              accessibilityLabel={t.chatWrite}
              maxLength={INBOX_MESSAGE_MAX}
              multiline
              textAlignVertical="top"
              className="mr-2.5 max-h-[130px] min-h-[52px] flex-1 rounded-dmd border-[1.5px] border-dlineStrong bg-dbg px-4 py-3 font-m500 text-[16px] text-dink"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.chatSend}
              disabled={!text.trim()}
              onPress={onSend}
              className={`h-[52px] min-w-[88px] flex-row items-center justify-center rounded-dmd px-3 ${text.trim() ? 'active:opacity-90' : 'opacity-40'}`}
              style={{ backgroundColor: drv.accent }}
            >
              <Ionicons name="send" size={19} color={drv.dark} />
              <Text className="ml-1.5 font-m800 text-[14px]" style={{ color: drv.dark }}>
                {t.chatSend}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable className="flex-1 items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.92)' }} onPress={() => setViewer(null)}>
          {viewer ? <Image source={viewer} resizeMode="contain" style={{ width: '100%', height: '80%' }} /> : null}
          <View className="absolute flex-row items-center rounded-pill px-4 py-2.5" style={{ top: insets.top + 16, right: 16, backgroundColor: 'rgba(255,255,255,0.15)' }}>
            <Ionicons name="close" size={22} color="#fff" />
            <Text className="ml-1 font-m700 text-[14px] text-white">{t.close}</Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}
