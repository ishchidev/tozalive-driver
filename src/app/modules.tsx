import React, { useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { Redirect, router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { AppBar, BrandLogo, DButton, DCard, PillButton, Sheet, type IconName } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { useOfflineQueue } from '@/lib/offline-queue';
import { getWorkday, subscribeWorkday } from '@/lib/tracking/workday';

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
  // Chiqish — profildagi kabi tasdiq oynasi orqali (tasodifan bosilmasin).
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const dayOpen = !!useSyncExternalStore(subscribeWorkday, getWorkday, getWorkday).current;
  const { pending, failedCount, flushNow } = useOfflineQueue();
  const unsent = pending + failedCount;

  // Chiqishdan keyin (yoki ruxsat o'zgarsa) bu ekran bo'sh qolib ketmasin:
  // foydalanuvchi yo'q — kirish sahifasi; bitta rejim — bosh yo'naltiruvchi.
  // 420 px dan tor ekranda yozuvli tugmalar logotipni yopib qo'yadi.
  const narrow = useWindowDimensions().width < 420;
  if (!user) return <Redirect href="/login" />;
  if ([user.canDrive, user.canMap, user.canManage].filter(Boolean).length < 2) return <Redirect href="/" />;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        right={
          <View className="flex-row gap-2">
            <PillButton tone="glass" iconOnly={narrow} icon="settings-outline" label={t.settingsTitle} onPress={() => router.push('/settings')} />
            <PillButton
              tone="glass"
              iconOnly={narrow}
              icon="log-out-outline"
              label={t.signOut}
              onPress={() => {
                void flushNow();
                setConfirm(true);
              }}
            />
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

      <Sheet open={confirm} onClose={() => setConfirm(false)} icon="log-out-outline" tone="red" title={t.signOutConfirmTitle}>
        {dayOpen ? (
          <View accessibilityRole="alert" className="mt-3.5 rounded-dlg border border-warnLine bg-warnSoft p-4">
            <Text className="font-m700 text-[15px] leading-[21px] text-warnInk">{t.signOutEndsDay}</Text>
          </View>
        ) : null}
        {unsent > 0 ? (
          <View accessibilityRole="alert" className="mt-3.5 rounded-dlg border border-warnLine bg-warnSoft p-4">
            <Text className="font-m700 text-[15px] leading-[21px] text-warnInk">{tf('signOutPending', { n: unsent })}</Text>
          </View>
        ) : null}
        <View className="mt-5">
          <DButton
            label={t.signOutConfirmYes}
            variant="danger"
            size="xl"
            loading={leaving}
            onPress={() => {
              if (leaving) return;
              setLeaving(true);
              void signOut().finally(() => {
                setLeaving(false);
                setConfirm(false);
              });
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} disabled={leaving} onPress={() => setConfirm(false)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
