import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui';
import { colors, drv } from '@/theme/tokens';
import { BrandLogo } from '@/components/drv';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';


export default function Index() {
  useAppearance();
  const { ready, user, signOut } = useAuth();

  if (!ready) {
    return (
      <View className="flex-1 items-center justify-center bg-dark">
        <StatusBar style="light" />
        <BrandLogo />
        <ActivityIndicator color={drv.accent} style={{ marginTop: 22 }} />
      </View>
    );
  }

  if (!user) return <Redirect href="/login" />;
  // Bir nechta rejim bo'lsa — tanlash ekrani; bittasi bo'lsa — to'g'ri o'sha.
  const modules = [user.canDrive, user.canMap, user.canManage].filter(Boolean).length;
  if (modules > 1) return <Redirect href="/modules" />;
  if (user.canMap) return <Redirect href="/mapper" />;
  if (user.canDrive) return <Redirect href="/driver" />;
  if (user.canManage) return <Redirect href="/admin" />;

  // Authenticated but no module access.
  return (
    <View className="flex-1 items-center justify-center bg-canvas px-8">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-recordSoft">
        <Ionicons name="lock-closed" size={28} color={colors.record} />
      </View>
      <Text className="text-center text-[16px] font-bold text-ink">{t.noAccessTitle}</Text>
      <Text className="mt-1.5 text-center text-[14px] leading-5 text-muted">{t.noAccess}</Text>
      <View className="mt-7 w-full">
        <Button label={t.signOut} variant="ghost" onPress={signOut} />
      </View>
    </View>
  );
}
