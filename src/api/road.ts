import { api } from '@/lib/api';
import type { Pt } from '@/lib/geo';

/** Yo'l bo'yicha marshrutlar (server). Javob `parseRoutes` bilan tekshiriladi. */
export async function fetchRoadRoutes(from: Pt, to: Pt): Promise<unknown> {
  const res = await api.get('/driver/road-route', {
    params: { fromLat: from.lat, fromLng: from.lng, toLat: to.lat, toLng: to.lng },
  });
  return res.data as unknown;
}
