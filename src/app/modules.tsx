import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { colors } from '@/theme/tokens';
import { t } from '@/lib/i18n';

const BRAND_MARK = require('../../assets/images/brand-mark.png');

function ModuleCard({
  title,
  subtitle,
  icon,
  tint,
  badge,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  badge?: { label: string; tone: 'primary' | 'muted' };
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="mb-4 overflow-hidden rounded-card active:opacity-90"
      style={{
        backgroundColor: colors.card,
        borderWidth: 1,
        borderColor: colors.line,
        shadowColor: '#0A1F14',
        shadowOpacity: 0.08,
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 10 },
        elevation: 3,
      }}
    >
      {/* Accent bar */}
      <View style={{ height: 4, backgroundColor: tint }} />
      <View className="flex-row items-center p-5">
        <View
          className="mr-4 h-16 w-16 items-center justify-center rounded-2xl"
          style={{
            backgroundColor: tint,
            shadowColor: tint,
            shadowOpacity: 0.35,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 5 },
            elevation: 4,
          }}
        >
          <Ionicons name={icon} size={30} color={colors.white} />
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-[19px] font-black tracking-tight text-ink">{title}</Text>
            {badge ? (
              <View
                className={`rounded-pill px-2 py-0.5 ${badge.tone === 'primary' ? 'bg-primarySoft' : 'bg-canvas border border-line'}`}
              >
                <Text
                  className={`text-[10px] font-extrabold uppercase tracking-wide ${badge.tone === 'primary' ? 'text-primary' : 'text-muted'}`}
                >
                  {badge.label}
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="mt-1 text-[14px] leading-5 text-body">{subtitle}</Text>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.muted} />
      </View>
    </Pressable>
  );
}

export default function Modules() {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();

  return (
    <View className="flex-1 bg-canvas px-6" style={{ paddingTop: insets.top + 24 }}>
      {/* Header */}
      <View className="mb-8 flex-row items-center">
        <View className="mr-3 h-12 w-12 items-center justify-center rounded-2xl bg-primary"
          style={{ shadowColor: colors.primaryDeep, shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 4 }}
        >
          <Image source={BRAND_MARK} style={{ width: 30, height: 30 }} resizeMode="contain" />
        </View>
        <View className="flex-1">
          <Text className="text-[12px] font-extrabold uppercase tracking-[3px] text-primary">
            {t.appName}
          </Text>
          <Text className="text-[15px] font-bold text-ink">{t.welcome}</Text>
        </View>
        <Pressable
          onPress={signOut}
          className="h-10 w-10 items-center justify-center rounded-full bg-card border border-line active:opacity-70"
        >
          <Ionicons name="log-out-outline" size={19} color={colors.muted} />
        </Pressable>
      </View>

      <Text className="mb-5 text-[26px] font-black tracking-tight text-ink">
        {t.chooseModule}
      </Text>

      {/* Kartalar foydalanuvchi ruxsatiga ko'ra (defense-in-depth) — bu ekranga
          odatda ikkala ruxsat bilan kelinadi, lekin baribir gate qilamiz. */}
      {user?.canMap ? (
        <ModuleCard
          title={t.mapperCardTitle}
          subtitle={t.mapperCardSub}
          icon="map"
          tint={colors.primary}
          badge={{ label: t.moduleActive, tone: 'primary' }}
          onPress={() => router.push('/mapper')}
        />
      ) : null}
      {user?.canDrive ? (
        <ModuleCard
          title={t.driverCardTitle}
          subtitle={t.driverCardSub}
          icon="car"
          tint={colors.sky}
          badge={{ label: t.moduleActive, tone: 'primary' }}
          onPress={() => router.push('/driver')}
        />
      ) : null}
    </View>
  );
}
