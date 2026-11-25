import type { WorkSession } from '@/api/session';
import type { LocationBlock } from '@/lib/use-my-location';
import type { TrackAck } from './track-store';

/**
 * Haydovchiga ko'rsatiladigan bitta holat (sof funksiya). Bir vaqtda faqat eng
 * muhimi: avval "yo'l hisoblanmayapti", keyin "GPS yo'q", keyin oddiy holat.
 */
export type LinkState =
  | 'truck' // mashina trekeri ishlayapti
  | 'phone' // telefon GPS o'rnida
  | 'separated' // mashina turibdi/uzoqda, telefon boshqa joyda — hisoblanmaydi
  | 'on_foot' // piyoda tezligi — hisoblanmaydi
  | 'mock' // soxta joylashuv
  | 'blocked_off' // telefonda GPS o'chiq va treker ham yo'q
  | 'blocked_permission'
  | 'waiting'; // signal kutilmoqda

export function linkState(
  gps: WorkSession['gps'] | undefined,
  ack: TrackAck | null,
  blocked: LocationBlock | null,
): LinkState {
  // Yuborilgan nuqtaga javob (ack) so'rovdan yangiroq bo'lishi mumkin.
  const phone = ack?.phoneState ?? gps?.phoneState ?? 'ok';
  const source = ack?.gpsSource ?? gps?.source ?? null;
  if (phone === 'mock') return 'mock';
  if (phone === 'separated') return 'separated';
  if (phone === 'on_foot') return 'on_foot';
  if (source === 'tracker') return 'truck';
  if (blocked === 'off') return 'blocked_off';
  if (blocked === 'permission') return 'blocked_permission';
  return source === 'phone' ? 'phone' : 'waiting';
}

/**
 * Bosh sahifadagi ish kuni qatori: mahalla ishidan tashqarida mashinadan
 * uzoqlashish (tushlik, garaj) — xato emas, shuning uchun qizil ogohlantirish yo'q.
 */
export function dayLinkState(ack: TrackAck | null, blocked: LocationBlock | null): LinkState {
  if (blocked === 'off') return 'blocked_off';
  if (blocked === 'permission') return 'blocked_permission';
  if (ack?.phoneState === 'mock') return 'mock';
  if (ack?.gpsSource === 'tracker') return 'truck';
  return ack ? 'phone' : 'waiting';
}

/** Yo'l hisoblanmayapti — katta qizil ogohlantirish. */
export const isNotCounting = (s: LinkState): boolean => s === 'separated' || s === 'on_foot' || s === 'mock';
