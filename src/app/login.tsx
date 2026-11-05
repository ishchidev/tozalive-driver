import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { Redirect, router } from 'expo-router';
import { isAxiosError } from 'axios';
import { useAuth } from '@/lib/auth';
import { BrandLogo, DButton, DField, gradient } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { formatUzPhone, phoneDigits } from '@/lib/phone';

type Mode = 'phone' | 'username';

export default function Login() {
  const { user, ready, signIn } = useAuth();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode>('phone');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (ready && user) return <Redirect href="/" />;

  const loginValue = mode === 'phone' ? `+998${phone}` : username.trim();
  const canSubmit =
    (mode === 'phone' ? phone.length === 9 : username.trim().length >= 3) && password.length >= 8;

  const submit = async () => {
    if (loading) return;
    // Tugma o'chirilmaydi (faqat xira) — bosilsa nima yetishmayotganini aytamiz.
    if (mode === 'phone' && phone.length !== 9) {
      setError(t.loginPhoneInvalid);
      return;
    }
    if (mode === 'username' && username.trim().length < 3) {
      setError(t.loginUsernameInvalid);
      return;
    }
    if (password.length < 8) {
      setError(t.loginPasswordShort);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(loginValue, password);
    } catch (err) {
      const status = isAxiosError(err) ? err.response?.status : undefined;
      const serverMsg = isAxiosError(err) ? (err.response?.data as { message?: unknown } | undefined)?.message : undefined;
      if (status === 401) setError(mode === 'phone' ? t.loginErrorPhone : t.loginError);
      // 403 — ariza hali ko'rib chiqilmoqda / rad etilgan: server matni aniq.
      else if (status === 403 && typeof serverMsg === 'string') setError(serverMsg);
      else if (status === 429) setError(t.loginRateLimit);
      else setError(t.loginUnavailable);
    } finally {
      setLoading(false);
    }
  };

  const switchMode = () => {
    setError(null);
    setMode((m) => (m === 'phone' ? 'username' : 'phone'));
  };

  const version = Constants.expoConfig?.version ?? '';

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-dbg"
      behavior="padding"
    >
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* HERO */}
        <View
          className="overflow-hidden px-6 pb-10"
          style={[{ paddingTop: insets.top + 48 }, gradient('linear-gradient(160deg, #0A3A22, #072E1B)', drv.dark)]}
        >
          <View
            pointerEvents="none"
            className="absolute -right-20 -top-16 h-64 w-64 rounded-full"
            style={{ backgroundColor: 'rgba(111,191,63,0.10)' }}
          />
          <View
            pointerEvents="none"
            className="absolute -left-16 top-32 h-44 w-44 rounded-full"
            style={{ backgroundColor: 'rgba(15,122,60,0.35)' }}
          />
          <View className="items-center">
            <BrandLogo />
            <Text className="mt-6 text-center font-m800 text-[22px] text-white">{t.loginTitle}</Text>
            <Text className="mt-2 text-center font-m500 text-[13.5px] text-white/70">{t.loginOrg}</Text>
          </View>
        </View>

        {/* FORM */}
        <View className="flex-1 px-4 pt-5">
          {mode === 'phone' ? (
            <DField
              label={t.phoneLabel}
              icon="call-outline"
              prefix="+998"
              value={formatUzPhone(phone)}
              onChangeText={(v) => {
                setPhone(phoneDigits(v));
                setError(null);
              }}
              placeholder="90 123 45 67"
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              maxLength={12}
              returnKeyType="next"
            />
          ) : (
            <DField
              label={t.username}
              icon="person-outline"
              value={username}
              onChangeText={(v) => {
                setUsername(v);
                setError(null);
              }}
              placeholder="dilshod.karimov"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
            />
          )}

          <View className="h-3" />

          <DField
            label={t.passwordLabel}
            icon="lock-closed-outline"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setError(null);
            }}
            placeholder={t.passwordPlaceholder}
            secureTextEntry={!showPass}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            trailing={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPass ? t.hidePassword : t.showPassword}
                onPress={() => setShowPass((v) => !v)}
                hitSlop={12}
                className="h-11 w-11 items-center justify-center active:opacity-60"
              >
                <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={20} color={drv.ink2} />
              </Pressable>
            }
          />

          {error ? (
            <View
              accessibilityRole="alert"
              className="mt-3 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-3"
            >
              <Ionicons name="alert-circle" size={17} color={drv.danger} />
              <Text className="ml-2 flex-1 font-m600 text-[13px] text-[#B02A2A]">{error}</Text>
            </View>
          ) : null}

          <View className="mt-5">
            <DButton label={t.loginCta} size="xl" loading={loading} dimmed={!canSubmit} onPress={submit} />
          </View>

          <View className="mt-2">
            <DButton
              label={t.registerCta}
              variant="ghost"
              size="md"
              haptic={false}
              onPress={() => router.push('/register')}
            />
          </View>

          <View className="flex-1" />

          <Pressable
            accessibilityRole="button"
            onPress={switchMode}
            hitSlop={8}
            className="mx-auto mt-4 min-h-[44px] flex-row items-center justify-center px-3 active:opacity-60"
          >
            <Ionicons
              name={mode === 'phone' ? 'person-outline' : 'call-outline'}
              size={15}
              color={drv.brand}
            />
            <Text className="ml-1.5 font-m700 text-[13px] text-brand">
              {mode === 'phone' ? t.loginWithUsername : t.loginWithPhone}
            </Text>
          </Pressable>

          <Text
            className="mb-2 mt-1 text-center font-m500 text-[11.5px] text-ink2"
            style={{ marginBottom: insets.bottom + 12 }}
          >
            {t.appVersionLine} {version}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
