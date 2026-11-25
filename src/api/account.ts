import { api } from '@/lib/api';

/** Haydovchi hisobini butunlay o'chiradi (parol bilan tasdiqlanadi). */
export async function deleteDriverAccount(password: string): Promise<void> {
  await api.post('/auth/delete-driver-account', { password });
}
