import React from 'react';
import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { AppBar, DCard, ListItem } from '@/components/drv';
import { LanguagePicker, ThemePicker } from '@/components/settings-controls';
import { useAuth } from '@/lib/auth';
import { useAppearance } from '@/lib/appearance';
import { t } from '@/lib/i18n';

/** Saytdagi siyosat — ilova tilida. */
const policyUrl = (lang: string) => `https://tozalive.uz/${lang}/driver/privacy-policy`;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mb-6">
      <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[17px] text-dink">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Til, ko'rinish, maxfiylik va hisob. Kirmagan odam ham ochishi mumkin. */
export default function Settings() {
  const { lang } = useAppearance();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar maxWidth={680} title={t.settingsTitle} onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 680, alignSelf: 'center' }}
        showsVerticalScrollIndicator={false}
      >
        <Section title={t.language}>
          <LanguagePicker />
        </Section>

        <Section title={t.appearance}>
          <ThemePicker />
        </Section>

        <Section title={t.account}>
          <DCard className="overflow-hidden">
            <ListItem
              flat
              last={!user}
              icon="shield-checkmark-outline"
              title={t.privacyPolicy}
              sub={t.privacyPolicySub}
              chevron
              onPress={() => void Linking.openURL(policyUrl(lang)).catch(() => {})}
            />
            {user ? (
              <ListItem
                flat
                last
                icon="trash-outline"
                iconTone="red"
                title={t.deleteAccount}
                sub={t.deleteAccountSub}
                chevron
                onPress={() => router.push('/delete-account')}
              />
            ) : null}
          </DCard>
        </Section>

        <Text className="text-center font-m500 text-[14px] text-ink2">
          {t.appVersionRow} {Constants.expoConfig?.version ?? ''}
        </Text>
      </ScrollView>
    </View>
  );
}
