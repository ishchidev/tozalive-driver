// Ekran o'lchamiga moslashish: telefon, planshet (tik) va planshet (yotiq) bir kod.
// Telefon — bitta ustun. Planshetda matn va tugmalar ekran bo'ylab cho'zilmaydi
// (Page), yotiq holatda esa xarita/sarlavha va amallar yonma-yon turadi (split).
import React, { useEffect } from 'react';
import { Platform, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

/** Qisqa tomoni shundan katta qurilma — planshet (Android sw600dp bilan bir xil). */
const TABLET_MIN = 600;
const SPLIT_MIN = 840;

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const split = width >= SPLIT_MIN && width > height;
  return {
    width,
    height,
    /** Keng ekran: ustunlar, yon menyu, markazdagi oynalar. */
    wide: width >= 700,
    /** Yotiq keng ekran: ikki panel yonma-yon. */
    split,
    /** Split holatida yon panel kengligi. */
    sideWidth: Math.round(Math.min(460, Math.max(360, width * 0.36))),
  };
}

/** Kontent markazda, o'qishga qulay kenglikda. Telefonda — butun kenglik. */
export function Page({
  children,
  max = 680,
  className = '',
  style,
}: {
  children: React.ReactNode;
  max?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View className={`w-full self-center ${className}`} style={[{ maxWidth: max }, style]}>
      {children}
    </View>
  );
}

/** Telefon tik holatda qoladi (kabinada tasodifan aylanmasin); planshet erkin aylanadi. */
export function useOrientationPolicy() {
  const { width, height } = useWindowDimensions();
  const tablet = Math.min(width, height) >= TABLET_MIN;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const lock = tablet ? ScreenOrientation.OrientationLock.DEFAULT : ScreenOrientation.OrientationLock.PORTRAIT_UP;
    ScreenOrientation.lockAsync(lock).catch(() => {});
  }, [tablet]);
}
