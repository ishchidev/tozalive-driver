import { useEffect, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchInbox, inboxKeys, isOpenTask, type DriverInbox, type InboxMessage } from '@/api/inbox';

/** Bosh sahifada yangi topshiriq/xabarni tekshirish oralig'i. */
export const INBOX_HOME_POLL_MS = 20_000;
/** Xabarlar ekrani ochiq turganda. */
export const INBOX_SCREEN_POLL_MS = 4_000;

export function mergeInboxMessages(a: InboxMessage[], b: InboxMessage[]): InboxMessage[] {
  const map = new Map<number, InboxMessage>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.id - y.id);
}

/**
 * Mashina "pochtasi": topshiriqlar + yozishma. Kursor bilan (`after=`) — keyingi
 * so'rovlar faqat yangi xabarlarni oladi, topshiriqlar har safar to'liq keladi.
 */
export function useInbox(plate: string, pollMs = INBOX_HOME_POLL_MS) {
  const qc = useQueryClient();
  const key = inboxKeys.inbox(plate);
  return useQuery({
    queryKey: key,
    enabled: !!plate,
    refetchInterval: pollMs,
    queryFn: async (): Promise<DriverInbox> => {
      const prev = qc.getQueryData<DriverInbox>(key);
      const lastId = prev?.messages[prev.messages.length - 1]?.id;
      const next = await fetchInbox(plate, lastId);
      if (!prev || !lastId) return next;
      return { ...next, messages: mergeInboxMessages(prev.messages, next.messages) };
    },
  });
}

/** Bosh sahifa belgisi: yangi (hali qabul qilinmagan) topshiriqlar, ochiq
 *  topshiriqlar va o'qilmagan xabarlar. Yangisi kelganda telefon titraydi. */
export function useInboxAttention(plate: string) {
  const inbox = useInbox(plate);
  const tasks = inbox.data?.tasks ?? [];
  const newTasks = tasks.filter((x) => x.status === 'new').length;
  const openTasks = tasks.filter(isOpenTask).length;
  const unread = inbox.data?.unread ?? 0;
  const signal = newTasks + unread;
  const prev = useRef<number | null>(null);
  useEffect(() => {
    if (!inbox.data) return;
    if (prev.current !== null && signal > prev.current) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    }
    prev.current = signal;
  }, [signal, inbox.data]);
  return { newTasks, openTasks, unread, ready: !!inbox.data };
}
