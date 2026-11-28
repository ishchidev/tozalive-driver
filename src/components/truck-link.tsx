// Mashina ↔ telefon aloqasi — haydovchi bir qarashda biladi: yo'li hisoblanyaptimi.
// Oddiy holat — bitta ingichka qator. Hisoblanmayotgan bo'lsa — to'q qizil panel:
// nima bo'ldi, nima qilish kerak. Holat faqat rang bilan emas, rasm + so'z bilan.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Text, Vibration, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { DButton, type IconName } from '@/components/drv';
import { isNotCounting, type LinkState } from '@/lib/tracking/link-state';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

const LINE: Record<'truck' | 'phone' | 'waiting', { title: string; sub: string; fg: string; bg: string }> = {
  get truck() { return { title: t.linkTruck, sub: t.linkTruckSub, fg: drv.accentInk, bg: drv.accentSoft }; },
  get phone() { return { title: t.linkPhone, sub: t.linkPhoneSub, fg: drv.infoInk, bg: drv.infoSoft }; },
  get waiting() { return { title: t.linkWaiting, sub: t.linkWaitingSub, fg: drv.ink2, bg: drv.bg }; },
};

const ALARM: Record<'separated' | 'on_foot' | 'mock', { title: string; sub: string; left: IconName; right: IconName }> = {
  get separated() { return { title: t.linkSeparated, sub: t.linkSeparatedSub, left: 'bus' as IconName, right: 'phone-portrait' as IconName }; },
  get on_foot() { return { title: t.linkOnFoot, sub: t.linkOnFootSub, left: 'bus' as IconName, right: 'walk' as IconName }; },
  get mock() { return { title: t.linkMock, sub: t.linkMockSub, left: 'bus' as IconName, right: 'warning' as IconName }; },
};

/** Mashina — chiziq — telefon. Uzilgan chiziq = yo'l hisoblanmayapti. */
function LinkGlyph({ left, right, broken, color, size = 22 }: { left: IconName; right: IconName; broken: boolean; color: string; size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="flex-row items-center">
      <Ionicons name={left} size={size} color={color} />
      <View className="mx-1.5 flex-row items-center" style={{ width: size * 1.3 }}>
        {broken ? (
          <>
            <View className="h-[3px] flex-1 rounded-full" style={{ backgroundColor: color, opacity: 0.45 }} />
            <Ionicons name="close" size={size * 0.85} color={color} />
            <View className="h-[3px] flex-1 rounded-full" style={{ backgroundColor: color, opacity: 0.45 }} />
          </>
        ) : (
          <View className="h-[3px] flex-1 rounded-full" style={{ backgroundColor: color }} />
        )}
      </View>
      <Ionicons name={right} size={size} color={color} />
    </View>
  );
}

/** Hisoblanmay qolgan payt: bir marta tebranadi va ekran o'quvchi aytadi. */
function useAlarm(state: LinkState) {
  const prev = useRef<LinkState | null>(null);
  useEffect(() => {
    const was = prev.current;
    prev.current = state;
    if (!isNotCounting(state) || was === state) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    Vibration.vibrate([0, 250, 150, 250]);
    AccessibilityInfo.announceForAccessibility(`${ALARM[state as keyof typeof ALARM].title}. ${ALARM[state as keyof typeof ALARM].sub}`);
  }, [state]);
}

export function TruckLink({
  state,
  discountedKm = 0,
  compact = false,
  onFix,
}: {
  state: LinkState;
  /** Shu ish davomida hisoblanmagan yo'l. */
  discountedKm?: number;
  compact?: boolean;
  onFix: () => void;
}) {
  useAppearance();
  useAlarm(state);
  const alarm = isNotCounting(state);
  const [enter] = useState(() => new Animated.Value(1));
  const [still, setStill] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
  }, []);
  useEffect(() => {
    if (still) return;
    enter.setValue(0);
    Animated.timing(enter, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [alarm, enter, still]);

  if (alarm) {
    const a = ALARM[state as keyof typeof ALARM];
    return (
      <Animated.View
        accessible
        accessibilityRole="alert"
        accessibilityLabel={`${a.title}. ${a.sub}`}
        // Animated.View NativeWind className'ni qabul qilmaydi — stil inline.
        style={{
          backgroundColor: drv.danger,
          borderRadius: 16,
          paddingHorizontal: 16,
          paddingVertical: compact ? 12 : 14,
          opacity: enter,
        }}
      >
        <View className="flex-row items-center justify-between">
          <LinkGlyph left={a.left} right={a.right} broken color={drv.white} size={compact ? 24 : 28} />
          {discountedKm >= 0.1 ? (
            <Text className="font-m700 text-[14px] text-white/90">
              −{discountedKm.toFixed(1)} km
            </Text>
          ) : null}
        </View>
        <Text className={`mt-2 font-m800 text-white ${compact ? 'text-[17px] leading-[21px]' : 'text-[19px] leading-[24px]'}`}>
          {a.title}
        </Text>
        <Text className="mt-0.5 font-m600 text-[14px] leading-[20px] text-white">{a.sub}</Text>
      </Animated.View>
    );
  }

  if (state === 'blocked_off' || state === 'blocked_permission') {
    const off = state === 'blocked_off';
    return (
      <View accessibilityRole="alert" className="rounded-dmd p-3.5" style={{ backgroundColor: drv.warnSoft }}>
        <View className="mb-2.5 flex-row items-center">
          <Ionicons name="location-outline" size={24} color={drv.warnInk} />
          <Text className="ml-2.5 flex-1 font-m700 text-[15px] leading-[20px]" style={{ color: drv.warnInk }}>
            {off ? t.linkOff : t.linkNoPermission}
          </Text>
        </View>
        <DButton label={off ? t.gpsTurnOn : t.gpsAllow} size={compact ? 'md' : 'lg'} icon="location" onPress={onFix} />
      </View>
    );
  }

  const l = LINE[state as keyof typeof LINE];
  return (
    <View
      accessible
      accessibilityLabel={`${l.title}. ${l.sub}`}
      className="min-h-[44px] flex-row items-center rounded-dmd px-3.5 py-2"
      style={{ backgroundColor: l.bg }}
    >
      <LinkGlyph left="bus" right="phone-portrait" broken={false} color={state === 'waiting' ? drv.ink3 : l.fg} size={20} />
      <View className="ml-3 flex-1">
        <Text className="font-m700 text-[14px] leading-[19px]" style={{ color: l.fg }} numberOfLines={2}>
          {l.title}
        </Text>
        {compact ? null : (
          <Text className="font-m500 text-[14px] leading-[18px] text-ink2" numberOfLines={2}>
            {l.sub}
          </Text>
        )}
      </View>
    </View>
  );
}
