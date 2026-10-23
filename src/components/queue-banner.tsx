import React, { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { Banner } from '@/components/drv';
import { useOfflineQueue } from '@/lib/offline-queue';
import { t } from '@/lib/i18n';

/** Oflayn navbat holati (maketdagi .banner-off / .banner-ok / xato).
 *  - navbatda amal bor → "N ta amal navbatda"
 *  - navbat bo'shadi → 2.6 s "Sinxronlandi"
 *  - doimiy xato → qayta urinish tugmasi
 *  `stale` = so'nggi so'rov tarmoq xatosi bilan tugadi (eski ma'lumot ko'rsatilmoqda). */
export function QueueBanner({ stale, floating }: { stale?: boolean; floating?: boolean }) {
  const { pending, failedCount, retryFailed } = useOfflineQueue();
  const [justSynced, setJustSynced] = useState(false);
  const prev = useRef(pending);
  const [drop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (prev.current > 0 && pending === 0 && failedCount === 0) {
      setJustSynced(true);
      timer = setTimeout(() => setJustSynced(false), 2600);
    }
    prev.current = pending;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [pending, failedCount]);

  const content =
    failedCount > 0 ? (
      <Banner tone="error" text={`${failedCount} ${t.offlineFailed}`} action={t.retryFailedBtn} onAction={() => void retryFailed()} />
    ) : pending > 0 ? (
      <Banner tone="offline" text={`${pending} ${t.queuedBannerSuffix}`} />
    ) : stale ? (
      <Banner tone="offline" text={t.staleBanner} />
    ) : justSynced ? (
      <Banner tone="ok" text={t.synced} />
    ) : null;

  const visible = !!content;
  useEffect(() => {
    if (!visible) return;
    drop.setValue(0);
    Animated.timing(drop, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [visible, drop]);

  if (!content) return null;
  const translateY = drop.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{ opacity: drop, transform: [{ translateY }] }}
      className={floating ? '' : 'mb-3'}
    >
      <View>{content}</View>
    </Animated.View>
  );
}
