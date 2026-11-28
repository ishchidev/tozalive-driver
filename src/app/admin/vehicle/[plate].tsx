// Boshqaruv: bitta mashina — haydovchi bilan yozishma, topshiriqlar (berish va
// bekor qilish) va haftalik reja. Admin panelidagi "Topshiriq va xabarlar" bilan
// bir xil backend (/dispatch/vehicles/:plate/*).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { randomUUID } from 'expo-crypto';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminKeys,
  cancelVehicleTask,
  createVehicleTask,
  fetchVehicleInbox,
  fetchVehicleSchedule,
  markVehicleRead,
  sendVehicleText,
  tashkentDate,
  type ManagedVehicle,
  type VehicleInbox,
} from '@/api/admin';
import { INBOX_MESSAGE_MAX, isOpenTask, type DriverTask, type TaskKind } from '@/api/inbox';
import { useAuth } from '@/lib/auth';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import { applyPoll, applySent, pollCursorOf } from '@/lib/chat-cursor';
import { Chip, DButton, HazardBand, PillButton, PlateBadge, StateView } from '@/components/drv';
import { MessageRow, TASK_KIND, TASK_STATUS } from '@/components/inbox-thread';
import { Pills, Segmented } from '@/components/admin-ui';
import { fmtVehicleType } from '@/lib/format';
import { drv, drvShadow } from '@/theme/tokens';
import { nameText, serverText, t, weekdayShort } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

type Tab = 'chat' | 'tasks' | 'plan';
const KINDS: TaskKind[] = ['route_change', 'school', 'kindergarten', 'legal_entity', 'request', 'other'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

const errText = (e: unknown) => {
  const msg = (e as { response?: { data?: { message?: unknown } } }).response?.data?.message;
  return typeof msg === 'string' ? serverText(msg) : t.loadFailed;
};

function Field({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  max,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  max: number;
}) {
  useAppearance();
  return (
    <View className="mb-3">
      <Text className="mb-1.5 font-m700 text-[14px] text-ink2">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={drv.ink3}
        maxLength={max}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        accessibilityLabel={label}
        className={`rounded-dmd border-[1.5px] border-dlineStrong bg-dbg px-3.5 font-m500 text-[16px] text-dink ${multiline ? 'min-h-[84px] py-3' : 'min-h-[50px] py-2.5'}`}
      />
    </View>
  );
}

function NewTaskSheet({ plate, onDone }: { plate: string; onDone: () => void }) {
  useAppearance();
  const qc = useQueryClient();
  const [kind, setKind] = useState<TaskKind>('school');
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<'0' | '1'>('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bir forma — bir id: xatodan keyin qayta yuborish ikkinchi topshiriq ochmaydi.
  const requestId = useRef<string | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    // Forma o'zgardi — bu endi boshqa topshiriq.
    if (!inFlight.current) requestId.current = null;
  }, [kind, title, address, note, when]);
  const submit = async () => {
    if (!title.trim() || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    requestId.current ??= randomUUID();
    try {
      await createVehicleTask(plate, {
        kind,
        title: title.trim(),
        address: address.trim() || undefined,
        note: note.trim() || undefined,
        taskDate: tashkentDate(Number(when)),
        clientRequestId: requestId.current,
      });
      requestId.current = null;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await qc.invalidateQueries({ queryKey: adminKeys.inbox(plate) });
      void qc.invalidateQueries({ queryKey: ['admin', 'vehicles'] });
      onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <View className="mb-4 rounded-dlg border-[1.5px] border-brandInk bg-surface p-4" style={drvShadow.sm}>
      <Text className="mb-3 font-m800 text-[17px] text-dink">{t.adminNewTask}</Text>
      <Text className="mb-1.5 font-m700 text-[14px] text-ink2">{t.adminTaskKind}</Text>
      <View className="mb-3 flex-row flex-wrap gap-2">
        {KINDS.map((k) => {
          const on = k === kind;
          return (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => setKind(k)}
              className={`min-h-[48px] flex-row items-center rounded-pill border px-3.5 ${on ? 'border-brandInk bg-accentSoft' : 'border-dline bg-dbg'}`}
            >
              <Ionicons name={TASK_KIND[k].icon} size={16} color={on ? drv.brandInk : drv.ink2} />
              <Text className={`ml-1.5 font-m700 text-[14px] ${on ? 'text-accentInk' : 'text-ink2'}`}>{t[TASK_KIND[k].label]}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field label={t.adminTaskTitle} value={title} onChange={setTitle} placeholder={t.adminTaskTitleHint} max={200} />
      <Field label={t.adminTaskAddress} value={address} onChange={setAddress} placeholder={t.adminTaskAddressHint} max={300} />
      <Field label={t.adminTaskNote} value={note} onChange={setNote} multiline max={1000} />
      <Text className="mb-1.5 font-m700 text-[14px] text-ink2">{t.adminTaskWhen}</Text>
      <View className="mb-3">
        <Pills value={when} onChange={setWhen} options={[{ value: '0', label: t.adminToday }, { value: '1', label: t.adminTomorrow }]} />
      </View>
      {error ? <Text className="mb-2 font-m700 text-[14px] text-dangerInk">{error}</Text> : null}
      <DButton label={t.adminSendTask} icon="send" size="lg" loading={busy} disabled={!title.trim()} onPress={() => void submit()} />
      <View className="mt-1.5">
        <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={onDone} />
      </View>
    </View>
  );
}

function TaskRow({ task, canEdit, onCancel, busy }: { task: DriverTask; canEdit: boolean; onCancel: () => void; busy: boolean }) {
  useAppearance();
  const k = TASK_KIND[task.kind] ?? TASK_KIND.other;
  const st = TASK_STATUS[task.status];
  return (
    <View className="mb-2.5 rounded-dmd border border-dline bg-surface p-3.5">
      <View className="flex-row items-start">
        <View className="mr-3 h-10 w-10 items-center justify-center rounded-dsm" style={{ backgroundColor: drv.accentSoft }}>
          <Ionicons name={k.icon} size={20} color={drv.brandInk} />
        </View>
        {/* Holat belgisi tur yonida: sarlavha butun kenglikda, so'z o'rtasidan bo'linmaydi. */}
        <View className="flex-1">
          <View className="mb-0.5 flex-row flex-wrap items-center justify-between gap-1.5">
            <Text className="font-m700 text-[14px] uppercase text-brandInk">{t[k.label]}</Text>
            <Chip label={t[st.label]} tone={st.tone} small />
          </View>
          <Text className="font-m800 text-[16px] leading-[21px] text-dink">{nameText(task.title)}</Text>
          {task.address ? <Text className="mt-0.5 font-m500 text-[14px] text-ink2">{nameText(task.address)}</Text> : null}
          {task.driverNote ? <Text className="mt-1 font-m600 text-[14px] text-ink2">“{nameText(task.driverNote)}”</Text> : null}
          <Text className="mt-1 font-m600 text-[14px] text-ink3">{task.taskDate}</Text>
        </View>
      </View>
      {canEdit && (isOpenTask(task) || task.status === 'declined') ? (
        <View className="mt-3">
          <DButton label={t.adminCancelTask} icon="close-circle-outline" variant="dangerOutline" size="md" haptic={false} loading={busy} onPress={onCancel} />
        </View>
      ) : null}
    </View>
  );
}

export default function AdminVehicle() {
  useAppearance();
  const { plate: raw } = useLocalSearchParams<{ plate: string }>();
  const plate = typeof raw === 'string' ? raw : '';
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const qc = useQueryClient();
  const { user } = useAuth();
  const canEdit = !!user?.canManageEdit;
  const key = adminKeys.inbox(plate);
  const [tab, setTab] = useState<Tab>('chat');
  const [creating, setCreating] = useState(false);
  const [viewer, setViewer] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);

  const inbox = useQuery({
    queryKey: key,
    enabled: !!plate,
    refetchInterval: 4000,
    queryFn: async (): Promise<VehicleInbox> => {
      // Kursor faqat so'rov bilan siljiydi (yuborilgan xabar uni o'tkazib yubormaydi).
      const after = pollCursorOf(qc.getQueryData<VehicleInbox>(key));
      const next = await fetchVehicleInbox(plate, after);
      return applyPoll(qc.getQueryData<VehicleInbox>(key), next, after);
    },
  });
  const schedule = useQuery({ queryKey: adminKeys.schedule(plate), queryFn: () => fetchVehicleSchedule(plate), enabled: tab === 'plan' && !!plate });
  const data = inbox.data;
  const messages = useMemo(() => data?.messages ?? [], [data]);
  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const taskById = useMemo(() => new Map(tasks.map((x) => [x.id, x])), [tasks]);
  const openCount = tasks.filter(isOpenTask).length;

  // Haydovchi xabarlari ko'rildi.
  const marked = useRef(0);
  useEffect(() => {
    if (!canEdit || !data || tab !== 'chat') return;
    const last = [...data.messages].reverse().find((m) => m.author === 'driver')?.id ?? 0;
    if (last <= data.readId || last <= marked.current) return;
    marked.current = last;
    markVehicleRead(plate, last)
      .then(() => qc.invalidateQueries({ queryKey: ['admin', 'vehicles'] }))
      .catch(() => {
        marked.current = 0;
      });
  }, [canEdit, data, plate, qc, tab]);

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const msg = await sendVehicleText(plate, body.slice(0, INBOX_MESSAGE_MAX), randomUUID());
      qc.setQueryData<VehicleInbox>(key, (prev) => (prev ? applySent(prev, msg) : prev));
      void qc.invalidateQueries({ queryKey: key });
      setText('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      setError(errText(e));
    } finally {
      setSending(false);
    }
  };

  const [cancelling, setCancelling] = useState<string | null>(null);
  const cancel = async (id: string) => {
    setCancelling(id);
    try {
      const next = await cancelVehicleTask(id);
      qc.setQueryData<VehicleInbox>(key, (prev) => (prev ? { ...prev, tasks: prev.tasks.map((x) => (x.id === next.id ? next : x)) } : prev));
    } catch (e) {
      setError(errText(e));
    } finally {
      setCancelling(null);
    }
  };

  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const toEnd = useCallback(() => requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true })), []);
  useEffect(() => {
    if (tab === 'chat') toEnd();
  }, [messages.length, tab, keyboard, toEnd]);

  const v = data?.vehicle;
  // Haydovchi ismi va turi ro'yxatdan (bu sahifa so'rovi ularni qaytarmaydi).
  const listed = qc.getQueryData<ManagedVehicle[]>(adminKeys.vehicles(''))?.find((x) => x.plate === plate);
  const meta = [nameText(listed?.haydovchi), nameText(fmtVehicleType(listed?.turi)), nameText(v?.tuman ?? listed?.tuman)]
    .filter(Boolean)
    .join(' · ');
  const lastMine = [...messages].reverse().find((m) => m.author === 'dispatcher')?.id ?? null;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <View className="bg-dark px-4 pb-4" style={{ paddingTop: insets.top + 12 }}>
        <View className="w-full self-center" style={{ maxWidth: 728 }}>
          <View className="flex-row items-center">
            <PillButton iconOnly icon="chevron-back" label={t.back} tone="glass" onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin/vehicles'))} style={{ marginRight: 12 }} />
            <View className="flex-1">
              <PlateBadge plate={v?.raqam ?? listed?.raqam ?? plate} />
              {meta ? (
                <Text className="mt-1.5 font-m600 text-[14px] leading-[19px] text-white/75" numberOfLines={2}>
                  {meta}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="mt-4">
            <Segmented
              value={tab}
              onChange={setTab}
              options={[
                { value: 'chat', label: t.adminTabChat },
                { value: 'tasks', label: t.adminSegTasks, badge: openCount },
                { value: 'plan', label: t.adminSegPlan },
              ]}
            />
          </View>
        </View>
      </View>
      <HazardBand height={8} />

      <ScrollView
        ref={scroll}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 16, flexGrow: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}
      >
        {error ? (
          <View className="mb-3 rounded-dmd bg-dangerSoft px-3.5 py-3">
            <Text className="font-m600 text-[14px] text-dangerInk">{error}</Text>
          </View>
        ) : null}

        {inbox.isLoading && !data ? (
          <ActivityIndicator color={drv.brandInk} style={{ marginTop: 24 }} />
        ) : inbox.isError && !data ? (
          <StateView icon="cloud-offline-outline" tone="red" title={errText(inbox.error)} action={t.retry} onAction={() => inbox.refetch()} />
        ) : tab === 'chat' ? (
          messages.length === 0 ? (
            <Text className="mt-4 text-center font-m500 text-[15px] leading-[22px] text-ink2">{t.adminChatEmpty}</Text>
          ) : (
            messages.map((m) => {
              const mine = m.author === 'dispatcher';
              return (
                <MessageRow
                  key={m.id}
                  m={m}
                  plate={plate}
                  mine={mine}
                  scope="dispatch"
                  who={mine ? m.authorName ?? t.chatMe : t.adminDriver}
                  task={m.taskId ? taskById.get(m.taskId) ?? null : null}
                  status={mine && m.id === lastMine ? ((data?.peerReadId ?? 0) >= m.id ? `✓✓ ${t.chatRead}` : `✓ ${t.chatSent}`) : undefined}
                  onOpenImage={setViewer}
                />
              );
            })
          )
        ) : tab === 'tasks' ? (
          <>
            {canEdit && !creating ? (
              <View className="mb-3">
                <DButton label={t.adminNewTask} icon="add-circle" size="lg" onPress={() => setCreating(true)} />
              </View>
            ) : null}
            {creating ? <NewTaskSheet plate={plate} onDone={() => setCreating(false)} /> : null}
            {tasks.length === 0 ? (
              <Text className="mt-2 text-center font-m500 text-[15px] text-ink2">{t.inboxNoTasks}</Text>
            ) : (
              tasks.map((task) => (
                <TaskRow key={task.id} task={task} canEdit={canEdit} busy={cancelling === task.id} onCancel={() => void cancel(task.id)} />
              ))
            )}
          </>
        ) : schedule.isLoading ? (
          <ActivityIndicator color={drv.brandInk} style={{ marginTop: 24 }} />
        ) : (schedule.data?.stops ?? []).length === 0 ? (
          <Text className="mt-4 text-center font-m500 text-[15px] text-ink2">{t.adminNoPlan}</Text>
        ) : (
          <View className="overflow-hidden rounded-dlg border border-dline bg-surface">
            {(schedule.data?.stops ?? []).map((s, i) => (
              <View key={s.id} className={`px-4 py-3.5 ${i ? 'border-t border-dline' : ''}`}>
                <Text className="font-m800 text-[16px] leading-[21px] text-dink">{nameText(s.mahalla)}</Text>
                {s.tuman ? <Text className="mt-0.5 font-m500 text-[14px] text-ink2">{nameText(s.tuman)}</Text> : null}
                {/* Hafta kunlari: xizmat kuni to'ldirilgan, qolgani faqat chegarali. */}
                <View className="mt-2.5 flex-row gap-1.5">
                  {DAYS.map((d) => {
                    const on = s.serviceDays.includes(d);
                    return (
                      <View
                        key={d}
                        accessibilityLabel={`${weekdayShort(d)}${on ? '' : ' —'}`}
                        className={`h-9 flex-1 items-center justify-center rounded-dsm ${on ? '' : 'border border-dline'}`}
                        style={on ? { backgroundColor: drv.brand } : undefined}
                      >
                        <Text className="font-m700 text-[13px]" style={{ color: on ? drv.white : drv.ink3 }}>
                          {weekdayShort(d)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {tab === 'chat' && canEdit ? (
        <View className="border-t border-dline bg-surface px-3 pt-3" style={{ paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 12 }}>
          <View className="w-full flex-row items-end self-center" style={{ maxWidth: 734 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t.adminChatPlaceholder}
              placeholderTextColor={drv.ink3}
              accessibilityLabel={t.adminChatPlaceholder}
              maxLength={INBOX_MESSAGE_MAX}
              multiline
              textAlignVertical="top"
              className="mr-2.5 max-h-[130px] min-h-[52px] flex-1 rounded-dmd border-[1.5px] border-dlineStrong bg-dbg px-4 py-3 font-m500 text-[16px] text-dink"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.chatSend}
              disabled={!text.trim() || sending}
              onPress={() => void send()}
              className={`h-[52px] min-w-[88px] flex-row items-center justify-center rounded-dmd px-3 ${text.trim() ? 'active:opacity-90' : 'opacity-40'}`}
              style={{ backgroundColor: drv.accent }}
            >
              {sending ? <ActivityIndicator color={drv.dark} /> : <Ionicons name="send" size={19} color={drv.dark} />}
              <Text className="ml-1.5 font-m800 text-[15px]" style={{ color: drv.dark }}>
                {t.chatSend}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable className="flex-1 items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.92)' }} onPress={() => setViewer(null)}>
          {viewer ? <Image source={viewer} resizeMode="contain" style={{ width: '100%', height: '80%' }} /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}
