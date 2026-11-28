import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { colors } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

/**
 * Modul darajasidagi RBAC qo'riqchisi (defense-in-depth). Root `index.tsx`
 * to'g'ri modulga yo'naltiradi, LEKIN deep-link to'g'ridan-to'g'ri ekranga
 * kirishi mumkin — shuning uchun har modul ekrani o'zini ham tekshiradi.
 * Ruxsat bo'lmasa root'ga qaytaradi (u yerdan to'g'ri joyga / "ruxsat yo'q").
 * Backend gateway baribir asosiy himoya — bu UI'ni izchil qiladi.
 */
export function ModuleGate({
  need,
  children,
}: {
  /** 'map' = mapping:view, 'drive' = driver:view, 'drive-edit' = driver:edit
   *  (yozish ekranlari uchun — masalan muammo xabari). */
  need: 'map' | 'drive' | 'drive-edit' | 'manage';
  children: React.ReactNode;
}) {
  useAppearance();
  const { ready, user } = useAuth();
  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-canvas">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }
  if (!user) return <Redirect href="/login" />;
  const ok =
    need === 'map'
      ? user.canMap
      : need === 'manage'
        ? user.canManage
        : need === 'drive-edit'
        ? user.canDriveEdit
        : user.canDrive;
  // driver:edit yo'q, lekin driver:view bor bo'lsa — smenaga qaytaramiz
  // (butunlay ruxsatsizni root "ruxsat yo'q" ekraniga).
  if (!ok) {
    return <Redirect href={need === 'drive-edit' && user.canDrive ? '/driver' : '/'} />;
  }
  return <>{children}</>;
}
