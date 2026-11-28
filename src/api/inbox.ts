import { API_BASE_URL, api } from '@/lib/api';
import { getToken } from '@/lib/secure-token';

// Dispetcher / tuman xodimidan kelgan qo'shimcha topshiriqlar va mashina
// bo'yicha yozishma (matn, rasm, ovozli xabar). Backend: mapping /driver/inbox*.

export type TaskKind = 'route_change' | 'school' | 'kindergarten' | 'legal_entity' | 'request' | 'other';
export type TaskStatus = 'new' | 'accepted' | 'done' | 'declined' | 'cancelled';
export type DriverTaskStatus = 'accepted' | 'done' | 'declined';

export interface DriverTask {
  id: string;
  plate: string;
  tuman: string | null;
  kind: TaskKind;
  title: string;
  note: string | null;
  address: string | null;
  location: { lat: number; lng: number } | null;
  taskDate: string;
  status: TaskStatus;
  driverNote: string | null;
  createdBy: string | null;
  createdAt: string;
  seenAt: string | null;
  acceptedAt: string | null;
  doneAt: string | null;
}

export interface InboxMessage {
  id: number;
  author: 'driver' | 'dispatcher';
  authorName: string | null;
  kind: 'text' | 'image' | 'audio' | 'task';
  body: string | null;
  taskId: string | null;
  mediaType: string | null;
  mediaSize: number | null;
  durationMs: number | null;
  createdAt: string;
}

export interface DriverInbox {
  plate: string;
  messages: InboxMessage[];
  readId: number;
  peerReadId: number;
  /** Dispetcher yozgan, hali o'qilmagan xabarlar. */
  unread: number;
  tasks: DriverTask[];
}

export const INBOX_MESSAGE_MAX = 1000;

export const inboxKeys = {
  inbox: (plate: string) => ['driver', 'inbox', plate] as const,
};

export async function fetchInbox(plate: string, after?: number): Promise<DriverInbox> {
  const res = await api.get('/driver/inbox', { params: after ? { plate, after } : { plate } });
  return res.data as DriverInbox;
}

export async function sendInboxText(plate: string, body: string, clientRequestId: string): Promise<InboxMessage> {
  const res = await api.post('/driver/inbox/messages', { plate, body, clientRequestId });
  return res.data as InboxMessage;
}

export async function markInboxRead(plate: string, upTo: number): Promise<{ readId: number }> {
  const res = await api.post('/driver/inbox/read', { plate, upTo });
  return res.data as { readId: number };
}

export async function setTaskStatus(
  plate: string,
  id: string,
  status: DriverTaskStatus,
  note?: string,
): Promise<DriverTask> {
  const res = await api.post(`/driver/tasks/${encodeURIComponent(id)}/status`, {
    plate,
    status,
    ...(note ? { note } : {}),
  });
  return res.data as DriverTask;
}

/** Rasm/audio manzili + token sarlavhasi (Image va expo-audio `headers` oladi). */
/** `driver` — haydovchi o'z mashinasi; `dispatch` — boshqaruv moduli (istalgan mashina). */
export type MediaScope = 'driver' | 'dispatch';

export async function mediaSource(
  plate: string,
  id: number,
  scope: MediaScope = 'driver',
): Promise<{ uri: string; headers: Record<string, string> }> {
  const token = await getToken();
  const p = encodeURIComponent(plate);
  return {
    uri: scope === 'dispatch'
      ? `${API_BASE_URL}/dispatch/vehicles/${p}/media/${id}`
      : `${API_BASE_URL}/driver/inbox/media/${id}?plate=${p}`,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  };
}

/** Haydovchi hali javob bermagan / bajarmagan topshiriqlar. */
export const isOpenTask = (task: DriverTask): boolean => task.status === 'new' || task.status === 'accepted';
