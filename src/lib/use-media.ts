// Dispetcher yuborgan rasm/audio token bilan olinadi. Telefonda Image va
// expo-audio sarlavha (headers) oladi; veb'da esa <img>/<audio> sarlavha
// yubora olmaydi — shuning uchun u yerda blob URL qilinadi.
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { mediaSource, type MediaScope } from '@/api/inbox';

export type { MediaScope };

export interface MediaSrc {
  uri: string;
  headers?: Record<string, string>;
}

export function useMediaSource(plate: string, id: number, scope: MediaScope = 'driver'): { src: MediaSrc | null; failed: boolean } {
  const [state, setState] = useState<{ src: MediaSrc | null; failed: boolean }>({ src: null, failed: false });
  useEffect(() => {
    let alive = true;
    let blobUrl: string | null = null;
    void (async () => {
      try {
        const src = await mediaSource(plate, id, scope);
        if (Platform.OS !== 'web') {
          if (alive) setState({ src, failed: false });
          return;
        }
        const res = await fetch(src.uri, { headers: src.headers });
        if (!res.ok) throw new Error(String(res.status));
        blobUrl = URL.createObjectURL(await res.blob());
        if (alive) setState({ src: { uri: blobUrl }, failed: false });
      } catch {
        if (alive) setState({ src: null, failed: true });
      }
    })();
    return () => {
      alive = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [plate, id, scope]);
  return state;
}
