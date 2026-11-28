// Yozishma kursori: so'rov (`after=`) faqat so'rov orqali olingan oxirgi id dan
// davom etadi. Yuborilgan xabar keshga qo'shiladi, lekin kursorni siljitmaydi —
// aks holda ikki so'rov orasida qarshi tomon yozgan (kichikroq id li) xabarlar
// hech qachon olinmay qoladi.

export interface ChatMsgLike {
  id: number;
}

export interface Cursored {
  /** Faqat klientda: so'rov bilan olingan eng katta id. */
  pollCursor?: number;
}

/** id bo'yicha birlashtirish (takrorsiz, o'sish tartibida). */
export function mergeById<M extends ChatMsgLike>(a: M[], b: M[]): M[] {
  const map = new Map<number, M>();
  for (const m of a) map.set(m.id, m);
  for (const m of b) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.id - y.id);
}

function maxId(list: ChatMsgLike[]): number | undefined {
  let best: number | undefined;
  for (const m of list) if (best === undefined || m.id > best) best = m.id;
  return best;
}

/** Keyingi so'rov uchun `after=` qiymati (birinchi so'rovda undefined). */
export function pollCursorOf(prev: ({ messages: ChatMsgLike[] } & Cursored) | undefined): number | undefined {
  if (!prev) return undefined;
  return prev.pollCursor ?? maxId(prev.messages);
}

/**
 * So'rov javobini keshga qo'shadi va kursorni faqat so'rovlar bo'yicha siljitadi.
 * `prev` — javob kelgandagi (eng yangi) kesh: so'rov davomida yuborilgan xabar
 * yo'qolmaydi.
 */
export function applyPoll<M extends ChatMsgLike, T extends { messages: M[] }>(
  prev: (T & Cursored) | undefined,
  next: T,
  after: number | undefined,
): T & Cursored {
  const got = maxId(next.messages);
  if (!prev) return { ...next, pollCursor: got };
  const cursor = Math.max(after ?? 0, got ?? 0, prev.pollCursor ?? 0);
  return {
    ...next,
    messages: mergeById(prev.messages, next.messages),
    pollCursor: cursor > 0 ? cursor : undefined,
  };
}

/** O'zimiz yuborgan xabar: keshga qo'shiladi, kursor joyida qoladi. */
export function applySent<M extends ChatMsgLike, T extends { messages: M[] }>(prev: T & Cursored, msg: M): T & Cursored {
  return { ...prev, messages: mergeById(prev.messages, [msg]), pollCursor: pollCursorOf(prev) };
}
