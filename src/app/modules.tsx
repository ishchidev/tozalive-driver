import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { Redirect, router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { AppBar, BrandLogo, DCard, type IconName } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

/** Rejim kartasi — haydovchi dizayn tizimida (Montserrat, drv tokenlari). */
function ModuleCard({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: IconName;
  onPress: () => void;
}) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      onPress={onPress}
      className="mb-3 active:opacity-90"
    >
      <DCard className="min-h-[96px] flex-row items-center p-[18px]">
        <View className="mr-4 h-16 w-16 items-center justify-center rounded-dmd bg-brand">
          <Ionicons name={icon} size={32} color={drv.white} />
        </View>
        <View className="flex-1">
          <Text className="font-m800 text-[20px] leading-[24px] text-dink" style={{ letterSpacing: -0.2 }}>
            {title}
          </Text>
          <Text className="mt-1 font-m500 text-[14px] leading-[20px] text-ink2" numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={24} color={drv.ink2} style={{ marginLeft: 8 }} />
      </DCard>
    </Pressable>
  );
}

export default function Modules() {
  useAppearance();
  const { user, signOut } = useAuth();

  // Chiqishdan keyin (yoki ruxsat o'zgarsa) bu ekran bo'sh qolib ketmasin:
  // foydalanuvchi yo'q — kirish sahifasi; bitta rejim — bosh yo'naltiruvchi.
  if (!user) return <Redirect href="/login" />;
  if ([user.canDrive, user.canMap, user.canManage].filter(Boolean).length < 2) return <Redirect href="/" />;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        right={
          <View className="flex-row gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.settingsTitle}
            onPress={() => router.push('/settings')}
            className="h-12 w-12 items-center justify-center rounded-xl bg-white/15 active:opacity-70"
          >
            <Ionicons name="settings-outline" size={22} color={drv.white} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.signOut}
            onPress={signOut}
            className="h-12 w-12 items-center justify-center rounded-xl bg-white/15 active:opacity-70"
          >
            <Ionicons name="log-out-outline" size={22} color={drv.white} />
          </Pressable>
          </View>
        }
      >
        <BrandLogo size="sm" />
      </AppBar>

      <ScrollView contentContainerStyle={{ padding: 16, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <Text className="font-m600 text-[14px] text-ink2">{t.welcome}</Text>
        <Text accessibilityRole="header" className="mb-4 mt-0.5 font-m800 text-[22px] text-dink" style={{ letterSpacing: -0.3 }}>
          {t.chooseModule}
        </Text>

        {/* Kartalar foydalanuvchi ruxsatiga ko'ra (defense-in-depth) — bu ekranga
            odatda ikkala ruxsat bilan kelinadi, lekin baribir gate qilamiz. */}
        {user.canManage ? (
          <ModuleCard
            title={t.adminCardTitle}
            subtitle={t.adminCardSub}
            icon="speedometer"
            onPress={() => router.push('/admin')}
          />
        ) : null}
        {user.canDrive ? (
          <ModuleCard
            title={t.driverCardTitle}
            subtitle={t.driverCardSub}
            icon="bus"
            onPress={() => router.push('/driver')}
          />
        ) : null}
        {user.canMap ? (
          <ModuleCard
            title={t.mapperCardTitle}
            subtitle={t.mapperCardSub}
            icon="map"
            onPress={() => router.push('/mapper')}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
