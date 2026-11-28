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
import { Redirect, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { isAxiosError } from 'axios';
import { useMutation } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import {
  submitDriverApplication,
  type ApplicationVehicleType,
} from '@/api/applications';
import { AppBar, DButton, DCard, DField, Eyebrow, SumRow } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { serverText, t } from '@/lib/i18n';
import { formatUzPhone, phoneDigits, prettyUzPhone } from '@/lib/phone';
import { fmtPlate } from '@/lib/format';
import { isPlateComplete, isTechPassportComplete, maskPlate, maskTechPassport } from '@/lib/masks';
import { useAppearance } from '@/lib/appearance';

const VEHICLE_TYPES: { key: ApplicationVehicleType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'musorovoz', get label() { return t.vt_musorovoz; }, icon: 'bus-outline' },
  { key: 'multilift', get label() { return t.vt_multilift; }, icon: 'construct-outline' },
  { key: 'boshqa', get label() { return t.vt_boshqa; }, icon: 'car-outline' },
];

type FieldKey = 'name' | 'plate' | 'tech' | 'phone' | 'pass' | 'pass2';

export default function Register() {
  const { scheme } = useAppearance();
  const { user, ready } = useAuth();
  const insets = useSafeAreaInsets();
  const [fullName, setFullName] = useState('');
  const [vehicleType, setVehicleType] = useState<ApplicationVehicleType>('musorovoz');
  const [plate, setPlate] = useState('');
  const [tech, setTech] = useState('');
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [invalid, setInvalid] = useState<FieldKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      submitDriverApplication({
        fullName: fullName.trim(),
        vehicleType,
        plate,
        techPassport: tech,
        phone: `+998${phone}`,
        password: pass,
      }),
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    },
    onError: (err) => {
      const msg = isAxiosError(err) ? (err.response?.data as { message?: unknown } | undefined)?.message : undefined;
      // 409 (ariza/akkaunt mavjud) va 400 (validatsiya) — server matni aniq.
      setError(typeof msg === 'string' ? serverText(msg) : t.regFailed);
    },
  });

  if (ready && user) return <Redirect href="/" />;

  const validate = (): boolean => {
    const fail = (key: FieldKey, msg: string) => {
      setInvalid(key);
      setError(msg);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      return false;
    };
    if (fullName.trim().length < 2) return fail('name', t.regErrName);
    if (!isPlateComplete(plate)) return fail('plate', t.regErrPlate);
    if (!isTechPassportComplete(tech)) return fail('tech', t.regErrTech);
    if (phone.length !== 9) return fail('phone', t.loginPhoneInvalid);
    if (pass.length < 8) return fail('pass', t.regErrPass);
    if (pass !== pass2) return fail('pass2', t.regErrPassMatch);
    setInvalid(null);
    setError(null);
    return true;
  };

  const onSubmit = () => {
    if (submit.isPending || !validate()) return;
    submit.mutate();
  };

  const clearErr = (key: FieldKey) => {
    if (invalid === key) setInvalid(null);
    setError(null);
  };

  // ── Yuborildi holati ──────────────────────────────────────────────────────
  if (submit.isSuccess) {
    return (
      <View className="flex-1 bg-dbg">
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 40, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
          <View className="items-center">
            <View className="h-[88px] w-[88px] items-center justify-center rounded-full bg-accentSoft">
              <Ionicons name="checkmark" size={46} color={drv.brandInk} />
            </View>
            <Text className="mt-5 font-m800 text-[22px] text-dink" style={{ letterSpacing: -0.4 }}>
              {t.regSentTitle}
            </Text>
            <Text className="mt-2 px-4 text-center font-m600 text-[14px] leading-[21px] text-ink2">
              {t.regSentSub}
            </Text>
          </View>

          <DCard className="mt-6 px-4 py-2">
            <SumRow k={t.fullNameLabel} v={fullName.trim()} />
            <SumRow k={t.plateLabel} v={fmtPlate(plate)} />
            <SumRow k={t.phoneLabel} v={prettyUzPhone(`+998${phone}`) ?? ''} last />
          </DCard>

          <View className="mt-3 flex-row items-center rounded-dlg border border-infoLine bg-infoSoft p-4">
            <Ionicons name="time-outline" size={22} color={drv.info} />
            <View className="ml-3 flex-1">
              <Text className="font-m800 text-[15px] text-infoInk">{t.regSentWaiting}</Text>
              <Text className="mt-0.5 font-m600 text-[14px] text-infoInk">{t.regSentHint}</Text>
            </View>
          </View>

          <View className="mt-6">
            <DButton label={t.regBackToLogin} size="xl" onPress={() => router.replace('/login')} />
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── Forma ─────────────────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      className="flex-1 bg-dbg"
      behavior="padding"
    >
      <StatusBar style="light" />
      <AppBar maxWidth={640} title={t.registerTitle} sub={t.registerSub} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 24, width: '100%', maxWidth: 640, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <DField
          label={t.fullNameLabel}
          icon="person-outline"
          value={fullName}
          onChangeText={(v) => {
            setFullName(v);
            clearErr('name');
          }}
          placeholder={t.fullNamePlaceholder}
          autoCapitalize="words"
          autoComplete="name"
          maxLength={80}
          invalid={invalid === 'name'}
        />

        <View className="mt-4">
          <Eyebrow>{t.vehicleTypeLabel}</Eyebrow>
          <View className="flex-row gap-2.5">
            {VEHICLE_TYPES.map((vt) => {
              const sel = vehicleType === vt.key;
              return (
                <Pressable
                  key={vt.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={vt.label}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setVehicleType(vt.key);
                  }}
                  className={`min-h-[76px] flex-1 items-center justify-center rounded-dmd border-[1.5px] px-1.5 py-2 active:opacity-80 ${
                    sel ? 'border-brandInk bg-accentSoft' : 'border-dline bg-surface'
                  }`}
                >
                  <Ionicons name={vt.icon} size={24} color={drv.brandInk} />
                  <Text className="mt-1 font-m600 text-[14px] text-dink" numberOfLines={1}>
                    {vt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View className="mt-4">
          <DField
            label={t.plateLabel}
            icon="card-outline"
            value={plate}
            onChangeText={(v) => {
              setPlate(maskPlate(v));
              clearErr('plate');
            }}
            placeholder={t.platePlaceholder}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={11}
            invalid={invalid === 'plate'}
          />
        </View>

        <View className="mt-4">
          <DField
            label={t.techPassportLabel}
            icon="document-text-outline"
            value={tech}
            onChangeText={(v) => {
              setTech(maskTechPassport(v));
              clearErr('tech');
            }}
            placeholder={t.techPassportPlaceholder}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={11}
            invalid={invalid === 'tech'}
          />
        </View>

        <View className="mt-4">
          <DField
            label={t.phoneLabel}
            icon="call-outline"
            prefix="+998"
            value={formatUzPhone(phone)}
            onChangeText={(v) => {
              setPhone(phoneDigits(v));
              clearErr('phone');
            }}
            placeholder="90 123 45 67"
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            invalid={invalid === 'phone'}
          />
        </View>

        <View className="mt-4">
          <DField
            label={t.passwordNewLabel}
            icon="lock-closed-outline"
            value={pass}
            onChangeText={(v) => {
              setPass(v);
              clearErr('pass');
            }}
            placeholder={t.passwordPlaceholder}
            secureTextEntry={!showPass}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            invalid={invalid === 'pass'}
            trailing={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPass ? t.hidePassword : t.showPassword}
                onPress={() => setShowPass((v) => !v)}
                hitSlop={12}
                className="h-12 w-12 items-center justify-center active:opacity-60"
              >
                <Ionicons name={showPass ? 'eye-off-outline' : 'eye-outline'} size={24} color={drv.ink2} />
              </Pressable>
            }
          />
        </View>

        <View className="mt-4">
          <DField
            label={t.passwordRepeatLabel}
            icon="lock-closed-outline"
            value={pass2}
            onChangeText={(v) => {
              setPass2(v);
              clearErr('pass2');
            }}
            placeholder={t.passwordPlaceholder}
            secureTextEntry={!showPass}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            invalid={invalid === 'pass2'}
            returnKeyType="send"
            onSubmitEditing={onSubmit}
          />
        </View>

        <Text className="mt-4 px-2 text-center font-m600 text-[14px] text-ink2">{t.registerNote}</Text>
      </ScrollView>

      {/* Pastki amal paneli — bosh barmoq zonasi */}
      <View
        className="border-t border-dline bg-surface px-4 pt-3"
        style={{ paddingBottom: insets.bottom + 14 }}
      >
        {error ? (
          <View accessibilityRole="alert" className="mb-3 flex-row items-center rounded-dmd bg-dangerSoft px-3.5 py-3">
            <Ionicons name="alert-circle" size={17} color={drv.danger} />
            <Text className="ml-2 flex-1 font-m600 text-[14px] text-dangerInk">{error}</Text>
          </View>
        ) : null}
        <View className="w-full self-center" style={{ maxWidth: 608 }}>
          <DButton label={t.registerSubmit} size="xl" loading={submit.isPending} onPress={onSubmit} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

