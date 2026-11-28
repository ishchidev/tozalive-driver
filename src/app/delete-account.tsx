import React, { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { deleteDriverAccount } from '@/api/account';
import { httpStatus, serverMessage } from '@/api/session';
import { AppBar, DButton, DCard, DField, PopIcon, Sheet, StateView } from '@/components/drv';
import { useAuth } from '@/lib/auth';
import { useAppearance } from '@/lib/appearance';
import { getWorkday } from '@/lib/tracking/workday';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

/** Hisob shu ilova ichida haqiqatan o'chirilgandagina true. Manzil parametri
 *  (`?done=1`) yetarli emas — chetdan kelgan havola soxta "o'chirildi" ekranini
 *  ko'rsatmasin. Ildiz qayta qurilganda ham saqlanishi uchun modul darajasida. */
let deletedHere = false;

function Line({ icon, color, text }: { icon: 'close-circle' | 'checkmark-circle'; color: string; text: string }) {
  return (
    <View className="mt-2.5 flex-row items-start">
      <Ionicons name={icon} size={22} color={color} style={{ marginTop: 1 }} />
      <Text className="ml-2.5 flex-1 font-m600 text-[15px] leading-[21px] text-dink">{text}</Text>
    </View>
  );
}

/**
 * Hisobni o'chirish (App Store 5.1.1(v), Google Play). Avval nima o'chishi va
 * nima qolishi aytiladi, keyin parol va yakuniy savol. Faqat haydovchi hisobi —
 * xodimlarnikini administrator boshqaradi (server ham shuni tekshiradi).
 */
export default function DeleteAccount() {
  const { scheme } = useAppearance();
  const insets = useSafeAreaInsets();
  const { user, forgetAccount } = useAuth();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  // Manzilda turadi: hisob o'chgach ildiz qayta quriladi va ekran holati yo'qoladi.
  const done = useLocalSearchParams<{ done?: string }>().done === '1' && deletedHere;

  if (done) {
    return (
      <View className="flex-1 justify-center bg-dbg px-6" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <View className="w-full items-center self-center" style={{ maxWidth: 520 }}>
          <PopIcon icon="checkmark" size={88} bg={drv.accentSoft} color={drv.brandInk} />
          <Text accessibilityRole="header" className="mt-5 text-center font-m800 text-[22px] leading-[28px] text-dink">
            {t.deletedTitle}
          </Text>
          <Text className="mt-2 text-center font-m600 text-[15px] leading-[21px] text-ink2">{t.deletedSub}</Text>
          <View className="mt-7 w-full">
            <DButton label={t.regBackToLogin} size="xl" onPress={() => {
                deletedHere = false;
                router.replace('/login');
              }} />
          </View>
        </View>
      </View>
    );
  }
  if (!user) return <Redirect href="/login" />;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const onDelete = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteDriverAccount(password);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setAsk(false);
      deletedHere = true;
      router.setParams({ done: '1' });
      await forgetAccount();
    } catch (err) {
      setAsk(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setError(
        httpStatus(err) === 400 ? t.deleteWrongPassword
          : httpStatus(err) ? serverMessage(err) ?? t.deleteFailedNet
            : t.deleteFailedNet,
      );
    } finally {
      setBusy(false);
    }
  };
  const ask1 = () => {
    if (getWorkday().current) {
      setError(t.deleteBusy);
      return;
    }
    if (!password) {
      setError(t.deletePassword);
      return;
    }
    setError(null);
    setAsk(true);
  };

  return (
    <KeyboardAvoidingView className="flex-1 bg-dbg" behavior="padding">
      <StatusBar style="light" />
      <AppBar maxWidth={680} title={t.deleteTitle} onBack={back} />
      {user.role !== 'haydovchi' ? (
        <View className="w-full flex-1 justify-center self-center p-4" style={{ maxWidth: 680 }}>
          <DCard>
            <StateView icon="lock-closed-outline" tone="amber" title={t.deleteTitle} text={t.deleteStaffNote} action={t.back} actionIcon="arrow-back" onAction={back} />
          </DCard>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 680, alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <DCard className="p-[18px]">
            <Text accessibilityRole="header" className="font-m800 text-[18px] text-dink">{t.deleteWhatTitle}</Text>
            <Line icon="close-circle" color={drv.danger} text={t.deleteWhat1} />
            <Line icon="close-circle" color={drv.danger} text={t.deleteWhat2} />
            <Line icon="close-circle" color={drv.danger} text={t.deleteWhat3} />
            <Text accessibilityRole="header" className="mt-5 font-m800 text-[18px] text-dink">{t.deleteKeepTitle}</Text>
            <Line icon="checkmark-circle" color={drv.brandInk} text={t.deleteKeep} />
          </DCard>

          <View className="mt-3 flex-row items-start rounded-dlg border border-dangerLine bg-dangerSoft p-4">
            <Ionicons name="warning" size={24} color={drv.danger} />
            <Text className="ml-3 flex-1 font-m700 text-[15px] leading-[21px] text-dangerInk">{t.deleteIrreversible}</Text>
          </View>

          <View className="mt-5">
            <DField
              label={t.deletePassword}
              icon="lock-closed-outline"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setError(null);
              }}
              placeholder={t.passwordPlaceholder}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              invalid={!!error}
              returnKeyType="done"
            />
          </View>
          {error ? (
            <Text accessibilityRole="alert" className="mt-2.5 font-m700 text-[14px] leading-[20px] text-dangerInk">
              {error}
            </Text>
          ) : null}
          <View className="mt-5">
            <DButton label={t.deleteConfirm} variant="dangerOutline" size="xl" icon="trash-outline" dimmed={!password} onPress={ask1} />
            <View className="mt-2">
              <DButton label={t.cancel} variant="ghost" size="lg" haptic={false} onPress={back} />
            </View>
          </View>
        </ScrollView>
      )}

      <Sheet open={ask} onClose={() => (busy ? undefined : setAsk(false))} icon="trash" tone="red" title={t.deleteAskTitle}>
        <Text className="mt-2 text-center font-m600 text-[15px] leading-[21px] text-ink2">{t.deleteIrreversible}</Text>
        <View className="pt-5">
          <DButton label={t.deleteAskYes} variant="danger" size="xl" loading={busy} onPress={() => void onDelete()} />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} disabled={busy} onPress={() => setAsk(false)} />
          </View>
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}
