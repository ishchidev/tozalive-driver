import React, { useEffect, useRef, useState } from 'react';
import { Animated, Text, View } from 'react-native';
import { Banner, DButton, Sheet } from '@/components/drv';
import { useOfflineQueue } from '@/lib/offline-queue';
import { t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

/** Oflayn navbat holati (maketdagi .banner-off / .banner-ok / xato).
 *  - navbatda amal bor → "N ta amal navbatda"
 *  - navbat bo'shadi → 2.6 s "Sinxronlandi"
 *  - doimiy xato → qayta urinish; yana ketmasa — o'chirish taklifi
 *  `stale` = so'nggi so'rov tarmoq xatosi bilan tugadi (eski ma'lumot ko'rsatilmoqda). */
export function QueueBanner({ stale, floating }: { stale?: boolean; floating?: boolean }) {
  useAppearance();
  const { pending, failedCount, retryFailed, discardFailed } = useOfflineQueue();
  const [justSynced, setJustSynced] = useState(false);
  const prev = useRef(pending);
  const [drop] = useState(() => new Animated.Value(0));
  /** Qayta urinish bir marta yordam bermadi — endi o'chirish ham taklif qilinadi. */
  const [retried, setRetried] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  // O'chirish ikki bosqichli: belgilar qaytarib bo'lmaydigan tarzda yo'qoladi.
  const [confirmDiscard, setConfirmDiscard] = useState(false);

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

  // Xatolar tugadi (yuborildi yoki o'chirildi) — keyingi safar yana avval "Qayta urinish".
  const [seenFailed, setSeenFailed] = useState(failedCount);
  if (seenFailed !== failedCount) {
    setSeenFailed(failedCount);
    if (failedCount === 0) {
      setRetried(false);
      setSheet(false);
    }
  }

  const retry = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await retryFailed();
    } finally {
      setBusy(false);
      setRetried(true);
    }
  };

  const content =
    failedCount > 0 ? (
      <Banner
        tone="error"
        text={tf('failedBanner', { n: failedCount })}
        action={retried ? t.failedWhatBtn : t.retryFailedBtn}
        onAction={() => (retried ? setSheet(true) : void retry())}
      />
    ) : pending > 0 ? (
      <Banner tone="offline" text={tf('queuedBanner', { n: pending })} />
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
      style={{ opacity: drop, transform: [{ translateY }], marginBottom: floating ? 0 : 12 }}
    >
      <View>{content}</View>
      <Sheet open={sheet} onClose={() => { setSheet(false); setConfirmDiscard(false); }} icon="warning" tone="red" title={t.failedSheetTitle}>
        <Text className="mt-2 text-center font-m600 text-[15px] leading-[21px] text-ink2">{t.failedSheetText}</Text>
        {confirmDiscard ? (
          <Text className="mt-3 text-center font-m700 text-[15px] leading-[20px] text-dangerInk">
            {tf('failedDiscardWarn', { n: failedCount })}
          </Text>
        ) : null}
        <View className="pt-4">
          <DButton label={t.retryFailedBtn} size="xl" icon="refresh" loading={busy} onPress={() => void retry()} />
          <View className="mt-2">
            <DButton
              label={confirmDiscard ? t.failedDiscardYes : t.failedDiscardBtn}
              variant="dangerOutline"
              size="lg"
              icon="trash-outline"
              disabled={busy}
              onPress={() => {
                if (!confirmDiscard) {
                  setConfirmDiscard(true);
                  return;
                }
                setConfirmDiscard(false);
                void discardFailed();
              }}
            />
          </View>
        </View>
      </Sheet>
    </Animated.View>
  );
}
