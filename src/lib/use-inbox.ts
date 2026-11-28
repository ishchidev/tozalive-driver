import { useEffect, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchInbox, inboxKeys, isOpenTask, type DriverInbox, type InboxMessage } from '@/api/inbox';
import { applyPoll, mergeById, pollCursorOf } from '@/lib/chat-cursor';

/** Bosh sahifada yangi topshiriq/xabarni tekshirish oralig'i. */
export const INBOX_HOME_POLL_MS = 20_000;
/** Xabarlar ekrani ochiq turganda. */
export const INBOX_SCREEN_POLL_MS = 4_000;

export function mergeInboxMessages(a: InboxMessage[], b: InboxMessage[]): InboxMessage[] {
  return mergeById(a, b);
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
      // Kursor faqat so'rov bilan siljiydi (yuborilgan xabar uni o'tkazib yubormaydi).
      const after = pollCursorOf(qc.getQueryData<DriverInbox>(key));
      const next = await fetchInbox(plate, after);
      return applyPoll(qc.getQueryData<DriverInbox>(key), next, after);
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
