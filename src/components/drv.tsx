// HAYDOVCHI dizayn tizimi (TOZALIVE Haydovchi maketi) — driver/* va login/
// register ekranlari uchun umumiy primitivlar. Maket qoidalari: katta tugmalar
// (46/54/62), bosh barmoq zonasida asosiy amal, Montserrat, to'q yashil app bar,
// yumshoq kartalar, bottom-sheet tasdiqlashlar. Mapper ekranlari `ui.tsx` da.
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type PressableProps,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { drv, drvShadow } from '@/theme/tokens';
import { fmtPlate } from '@/lib/format';
import { t } from '@/lib/i18n';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Maketdagi gradientlar (RN New Arch `experimental_backgroundImage`). Qo'llab-
 *  quvvatlanmasa `backgroundColor` zaxira rangi ko'rinadi. */
export function gradient(css: string, fallback: string): ViewStyle {
  return { backgroundColor: fallback, experimental_backgroundImage: css } as ViewStyle;
}

const BRAND_MARK = require('../../assets/images/brand-mark.png');

// ─── Brand ───────────────────────────────────────────────────────────────────

/** Logo: brend belgisi yashil-och plitkada + "TOZALIVE" so'zi. */
export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const tile = size === 'sm' ? 34 : 44;
  return (
    <View className="flex-row items-center">
      <View
        className="items-center justify-center bg-white"
        style={{ width: tile, height: tile, borderRadius: size === 'sm' ? 10 : 13 }}
      >
        <Image
          source={BRAND_MARK}
          style={{ width: tile * 0.78, height: tile * 0.78 }}
          resizeMode="contain"
        />
      </View>
      <Text
        className="ml-2.5 font-m800 text-white"
        style={{ fontSize: size === 'sm' ? 17 : 22, letterSpacing: 0.5 }}
      >
        TOZALIVE
      </Text>
    </View>
  );
}

// ─── Buttons ─────────────────────────────────────────────────────────────────

type BtnVariant = 'primary' | 'dark' | 'accent' | 'danger' | 'outline' | 'ghost' | 'warnOutline' | 'dangerOutline';
type BtnSize = 'xl' | 'lg' | 'md';

const BTN_BG: Record<BtnVariant, string> = {
  primary: 'bg-brand',
  dark: 'bg-dark',
  accent: 'bg-accent',
  danger: 'bg-danger',
  outline: 'bg-white border-[1.5px] border-dline',
  ghost: 'bg-transparent',
  warnOutline: 'bg-warnSoft border-[1.5px] border-[#E9C48C]',
  dangerOutline: 'bg-dangerSoft border-[1.5px] border-[#EDB7B3]',
};
const BTN_FG: Record<BtnVariant, string> = {
  primary: drv.white,
  dark: drv.white,
  accent: drv.dark,
  danger: drv.white,
  outline: drv.ink,
  ghost: drv.ink2,
  warnOutline: drv.warnInk,
  dangerOutline: drv.dangerInk,
};
const BTN_H: Record<BtnSize, number> = { xl: 68, lg: 58, md: 50 };
const BTN_FS: Record<BtnSize, number> = { xl: 20, lg: 17, md: 16 };

const BTN_GLOW: Partial<Record<BtnVariant, object>> = {
  primary: { shadowColor: drv.dark, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  danger: { shadowColor: drv.danger, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
};

export function DButton({
  label,
  icon,
  variant = 'primary',
  size = 'lg',
  loading,
  disabled,
  haptic = true,
  dimmed = false,
  onPress,
  style,
  ...rest
}: {
  label: string;
  icon?: IconName;
  variant?: BtnVariant;
  size?: BtnSize;
  loading?: boolean;
  /** Bosilganda yengil tebranish (asosiy amallar uchun). */
  haptic?: boolean;
  /** Ko'rinishi o'chirilgan (maketdagi [disabled]), lekin bosilsa `onPress`
   *  chaqiriladi — nega o'chiqligini toast bilan tushuntirish uchun. */
  dimmed?: boolean;
} & PressableProps) {
  const off = disabled || loading;
  const faded = off || dimmed;
  const fg = BTN_FG[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!faded, busy: !!loading }}
      disabled={off}
      onPress={(e) => {
        if (haptic && !dimmed) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.(e);
      }}
      className={`w-full flex-row items-center justify-center rounded-dmd px-4 ${BTN_BG[variant]} ${
        faded ? 'opacity-45' : 'active:opacity-90'
      }`}
      style={[
        { minHeight: BTN_H[size], paddingVertical: 6 },
        faded ? null : BTN_GLOW[variant] ?? null,
        typeof style === 'function' ? null : style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={size === 'xl' ? 26 : 22} color={fg} style={{ marginRight: 10 }} /> : null}
          <Text
            className={`flex-shrink text-center ${variant === 'ghost' ? 'font-m600' : size === 'xl' ? 'font-m800' : 'font-m700'}`}
            style={{ color: fg, fontSize: BTN_FS[size], letterSpacing: 0 }}
            numberOfLines={2}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

// ─── App bar ─────────────────────────────────────────────────────────────────

/** Ikonka + so'z tugmasi: faqat ikonka keksa haydovchiga tushunarsiz.
 *  `light` — xarita ustida (oq), `glass` — to'q sarlavhada, `plain` — oq sarlavhada. */
export function PillButton({
  icon,
  label,
  hint,
  tone = 'light',
  onPress,
  style,
}: {
  icon: IconName;
  label: string;
  /** Ekran o'quvchi uchun to'liqroq izoh (bo'lmasa `label`). */
  hint?: string;
  tone?: 'light' | 'glass' | 'plain';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const fg = tone === 'glass' ? drv.white : drv.ink;
  const bg = tone === 'glass' ? 'bg-white/15' : tone === 'plain' ? 'bg-dbg' : 'bg-white';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      onPress={onPress}
      hitSlop={6}
      className={`min-h-[48px] flex-row items-center rounded-full pl-3 pr-4 active:opacity-80 ${bg}`}
      style={[tone === 'light' ? drvShadow.md : null, style]}
    >
      <Ionicons name={icon} size={22} color={fg} />
      <Text className="ml-1.5 font-m700 text-[15px]" style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AppBar({
  title,
  sub,
  tone = 'dark',
  onBack,
  right,
  children,
}: {
  title?: string;
  sub?: string;
  tone?: 'dark' | 'plain';
  onBack?: () => void;
  right?: React.ReactNode;
  /** Sarlavha o'rniga ixtiyoriy kontent (masalan logo). */
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const dark = tone === 'dark';
  return (
    <View
      className={dark ? 'bg-dark' : 'border-b border-dline bg-white'}
      style={{ paddingTop: insets.top + (dark ? 12 : 10), paddingBottom: dark ? 16 : 12 }}
    >
      <View className="flex-row items-center px-4">
        {onBack ? (
          <PillButton icon="chevron-back" label={t.back} tone={dark ? 'glass' : 'plain'} onPress={onBack} style={{ marginRight: 12 }} />
        ) : null}
        <View className="flex-1">
          {children ?? (
            <>
              {title ? (
                <Text
                  className={`font-m700 text-[19px] leading-[25px] ${dark ? 'text-white' : 'text-[#0E1A13]'}`}
                  numberOfLines={2}
                >
                  {title}
                </Text>
              ) : null}
              {sub ? (
                <Text
                  className={`mt-0.5 font-m500 text-[14px] ${dark ? 'text-white/75' : 'text-ink2'}`}
                  numberOfLines={1}
                >
                  {sub}
                </Text>
              ) : null}
            </>
          )}
        </View>
        {right}
      </View>
    </View>
  );
}

// ─── Davlat raqami va xavfsizlik chizig'i ────────────────────────────────────

/** Haqiqiy O'zbekiston raqam plitasi: hudud | raqam | bayroq. Haydovchi mashinasini
 *  matndan emas, tanish plitadan bir qarashda taniydi. */
export function PlateBadge({ plate, size = 'md' }: { plate: string; size?: 'sm' | 'md' | 'lg' }) {
  const text = fmtPlate(plate);
  const cut = text.indexOf(' ');
  const region = cut > 0 ? text.slice(0, cut) : '';
  const rest = cut > 0 ? text.slice(cut + 1) : text;
  const small = size === 'sm';
  const fontSize = size === 'lg' ? 25 : size === 'md' ? 19 : 15;
  const pad = small ? 6 : 9;
  const edge = small ? 1.5 : 2;
  const stripe = small ? 2.5 : 3;
  const type = { color: drv.ink, fontSize, lineHeight: fontSize + 6 };
  return (
    <View
      accessible
      accessibilityLabel={text}
      className="flex-row items-stretch self-start overflow-hidden bg-white"
      style={{ borderRadius: small ? 6 : 8, borderWidth: edge, borderColor: drv.ink }}
    >
      {region ? (
        <View className="justify-center" style={{ paddingHorizontal: pad, borderRightWidth: edge, borderRightColor: drv.ink }}>
          <Text className="font-m800" style={type}>{region}</Text>
        </View>
      ) : null}
      <View className="justify-center" style={{ paddingHorizontal: pad, paddingVertical: small ? 1 : 3 }}>
        <Text className="font-m800" style={type} numberOfLines={1}>{rest}</Text>
      </View>
      <View className="items-center justify-center pr-1.5">
        <View style={{ width: small ? 11 : 15, overflow: 'hidden', borderRadius: 1 }}>
          <View style={{ height: stripe, backgroundColor: '#1EB5E6' }} />
          <View style={{ height: stripe, backgroundColor: '#FFFFFF' }} />
          <View style={{ height: stripe, backgroundColor: '#1EB53A' }} />
        </View>
        <Text className="font-m800" style={{ color: drv.ink, fontSize: small ? 8 : 9, lineHeight: small ? 10 : 12 }}>UZ</Text>
      </View>
    </View>
  );
}

/** Chiqindi mashinasi orqasidagi ogohlantirish chiziqlari — ilovaning belgisi. */
export function HazardBand({ height = 10 }: { height?: number }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row overflow-hidden"
      style={{ height, backgroundColor: drv.dark }}
    >
      {Array.from({ length: 44 }, (_, i) => (
        <View
          key={i}
          style={{ width: 16, height: height + 2, marginTop: -1, marginRight: 16, backgroundColor: drv.accent, transform: [{ skewX: '-38deg' }] }}
        />
      ))}
    </View>
  );
}

// ─── Surfaces ────────────────────────────────────────────────────────────────

export function DCard({
  children,
  className = '',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: object;
}) {
  return (
    <View className={`rounded-dlg border border-dline bg-white ${className}`} style={[drvShadow.sm, style]}>
      {children}
    </View>
  );
}

type ChipTone = 'green' | 'amber' | 'red' | 'gray' | 'blue';
const CHIP: Record<ChipTone, { bg: string; fg: string; dot: string }> = {
  green: { bg: drv.accentSoft, fg: drv.accentInk, dot: drv.accent },
  amber: { bg: drv.warnSoft, fg: drv.warnInk, dot: drv.warn },
  red: { bg: drv.dangerSoft, fg: drv.dangerInk, dot: drv.danger },
  gray: { bg: '#EEF1EF', fg: drv.ink2, dot: drv.ink3 },
  blue: { bg: drv.infoSoft, fg: drv.infoInk, dot: drv.info },
};

export function Chip({ label, tone = 'green', small }: { label: string; tone?: ChipTone; small?: boolean }) {
  const c = CHIP[tone];
  return (
    <View
      className={`flex-row items-center self-start rounded-pill ${small ? 'px-2.5 py-1' : 'px-3 py-1.5'}`}
      style={{ backgroundColor: c.bg }}
    >
      <View className="mr-1.5 h-[7px] w-[7px] rounded-full" style={{ backgroundColor: c.dot }} />
      <Text className="font-m700" style={{ color: c.fg, fontSize: small ? 13 : 14.5 }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Maketdagi .metric — qiymat + izoh. Uzun qiymat (masalan davlat raqami)
 *  `compact` bilan kichikroq shriftda, 2 qatorgacha o'raladi (kesilmaydi). */
export function Metric({
  value,
  label,
  accent,
  center,
  compact,
}: {
  value: string | number;
  label: string;
  accent?: boolean;
  center?: boolean;
  compact?: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      className={`flex-1 rounded-dmd border border-dline bg-white py-3 ${center ? 'items-center px-2' : 'px-3'}`}
    >
      <Text
        className={`font-m800 ${center ? 'text-center' : ''}`}
        style={{
          color: accent ? drv.brand : drv.ink,
          letterSpacing: -0.3,
          fontSize: compact ? 19 : 26,
          lineHeight: compact ? 24 : 31,
        }}
        numberOfLines={2}
      >
        {value}
      </Text>
      <Text
        className={`mt-0.5 font-m600 text-[14px] leading-[18px] text-ink2 ${center ? 'text-center' : ''}`}
        numberOfLines={2}
      >
        {label}
      </Text>
    </View>
  );
}

/** Progress (maketdagi .pbar: accent→brand gradient). To'ldirish chapdan
 *  translateX bilan (native driver) — yumaloq uchlari cho'zilmaydi. */
export function ProgressBar({ value, height = 12 }: { value: number; height?: number }) {
  const [width, setWidth] = useState(0);
  const [anim] = useState(() => new Animated.Value(0));
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  useEffect(() => {
    Animated.timing(anim, {
      toValue: v,
      duration: 500,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [v, anim]);
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  return (
    <View
      className="overflow-hidden rounded-full bg-[#E4EAE5]"
      style={{ height }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
    >
      {width > 0 ? (
        // Animated.View NativeWind className'ni qabul qilmaydi — stil inline.
        <Animated.View
          style={[
            { width, height: '100%', borderRadius: 999, transform: [{ translateX }] },
            gradient(`linear-gradient(90deg, ${drv.accent}, ${drv.brand})`, drv.brand),
          ]}
        />
      ) : null}
    </View>
  );
}

// ─── Section heading ─────────────────────────────────────────────────────────

export function Eyebrow({ children }: { children: string }) {
  return <Text className="mb-2.5 font-m700 text-[15px] text-ink2">{children}</Text>;
}

// ─── Form field ──────────────────────────────────────────────────────────────

export function DField({
  label,
  icon,
  trailing,
  prefix,
  invalid,
  ...input
}: {
  label: string;
  icon: IconName;
  trailing?: React.ReactNode;
  /** Kiritilmaydigan prefiks (masalan "+998"). */
  prefix?: string;
  invalid?: boolean;
} & TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <Text className="mb-1.5 font-m700 text-[14px] text-ink2">{label}</Text>
      <View
        className={`h-[60px] flex-row items-center rounded-dmd border-[1.5px] bg-white px-4 ${
          invalid ? 'border-danger' : focused ? 'border-brand' : 'border-dline'
        }`}
      >
        <Ionicons name={icon} size={22} color={drv.brand} />
        {prefix ? <Text className="ml-2.5 font-m700 text-[18px] text-[#0E1A13]">{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={drv.ink3}
          className={`h-full flex-1 font-m600 text-[18px] text-[#0E1A13] outline-none ${prefix ? 'ml-1.5' : 'ml-2.5'}`}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
        />
        {trailing}
      </View>
    </View>
  );
}

// ─── Banners & states ────────────────────────────────────────────────────────

type BannerTone = 'offline' | 'sync' | 'ok' | 'error';
const BANNER: Record<BannerTone, { bg: string; fg: string; icon: IconName }> = {
  offline: { bg: '#33231A', fg: '#FFE7CF', icon: 'cloud-offline-outline' },
  sync: { bg: '#0E2A4A', fg: '#D6E8FF', icon: 'cloud-upload-outline' },
  ok: { bg: '#0E3A22', fg: '#D8F5DF', icon: 'checkmark-circle' },
  error: { bg: '#4A1414', fg: '#FFD9D9', icon: 'warning' },
};

export function Banner({
  tone,
  text,
  action,
  onAction,
}: {
  tone: BannerTone;
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  const b = BANNER[tone];
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center rounded-dmd px-3.5 py-3"
      style={[{ backgroundColor: b.bg }, drvShadow.md]}
    >
      <Ionicons name={b.icon} size={18} color={b.fg} />
      <Text className="ml-2.5 flex-1 font-m600 text-[15px]" style={{ color: b.fg }}>
        {text}
      </Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onAction}
          hitSlop={8}
          className="ml-2 min-h-[48px] justify-center rounded-pill px-3.5 py-1.5 active:opacity-70"
          style={{ backgroundColor: 'rgba(255,255,255,0.16)' }}
        >
          <Text className="font-m700 text-[15px]" style={{ color: b.fg }}>
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Bo'sh / xato / ruxsat holati — ikonka + sarlavha + izoh + ixtiyoriy amal. */
export function StateView({
  icon,
  tone = 'gray',
  title,
  text,
  action,
  onAction,
  actionIcon = 'refresh',
  secondary,
  onSecondary,
}: {
  icon: IconName;
  tone?: ChipTone;
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
  /** Asosiy tugma belgisi — "qayta urinish" bo'lmasa (masalan bosh sahifaga) almashtiring. */
  actionIcon?: IconName;
  secondary?: string;
  onSecondary?: () => void;
}) {
  const c = CHIP[tone];
  return (
    <View className="items-center px-6 py-8">
      <View className="mb-4 h-[72px] w-[72px] items-center justify-center rounded-[22px]" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={32} color={c.dot === drv.accent ? drv.brand : c.dot} />
      </View>
      <Text className="text-center font-m800 text-[21px] text-[#0E1A13]">{title}</Text>
      {text ? (
        <Text className="mt-2 text-center font-m500 text-[15px] leading-[23px] text-ink2">{text}</Text>
      ) : null}
      {action && onAction ? (
        <View className="mt-6 w-full">
          <DButton label={action} icon={actionIcon} onPress={onAction} size="lg" />
        </View>
      ) : null}
      {secondary && onSecondary ? (
        <View className="mt-2 w-full">
          <DButton label={secondary} variant="ghost" size="md" onPress={onSecondary} haptic={false} />
        </View>
      ) : null}
    </View>
  );
}

// ─── Bottom sheet ────────────────────────────────────────────────────────────

/** Tasdiqlash / qaror uchun pastki panel (maketdagi .sheet). Scrim bosilsa yopiladi. */
export function Sheet({
  open,
  onClose,
  icon,
  tone = 'green',
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  icon?: IconName;
  tone?: ChipTone;
  title: string;
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const c = CHIP[tone];
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 justify-end">
        <Pressable
          accessibilityLabel={t.cancel}
          onPress={onClose}
          className="absolute inset-0"
          style={{ backgroundColor: 'rgba(9,20,14,0.5)' }}
        />
        <View
          accessibilityViewIsModal
          className="rounded-t-[26px] bg-white px-5 pt-2.5"
          style={{ maxHeight: height - insets.top - 24, ...drvShadow.md }}
        >
          <View className="mx-auto mb-3.5 mt-1 h-[5px] w-11 rounded-full bg-[#DAE1DB]" />
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 22 }}
          >
            {icon ? (
              <View
                className="mx-auto mb-3.5 h-[60px] w-[60px] items-center justify-center rounded-[18px]"
                style={{ backgroundColor: c.bg }}
              >
                <Ionicons name={icon} size={30} color={c.dot === drv.accent ? drv.brand : c.dot} />
              </View>
            ) : null}
            <Text accessibilityRole="header" className="text-center font-m800 text-[24px] leading-[30px] text-[#0E1A13]">
              {title}
            </Text>
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ─── Summary rows ────────────────────────────────────────────────────────────

export function SumRow({ k, v, accent, last }: { k: string; v: string; accent?: boolean; last?: boolean }) {
  return (
    <View className={`flex-row items-center justify-between py-3.5 ${last ? '' : 'border-b border-dline'}`}>
      <Text className="font-m600 text-[16px] text-ink2">{k}</Text>
      <Text className="ml-3 flex-shrink text-right font-m700 text-[16px]" style={{ color: accent ? drv.brand : drv.ink }} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

// ─── Driver tab bar (expo-router Tabs `tabBar`) ─────────────────────────────

const TAB_ICONS: Record<string, { off: IconName; on: IconName; label: string }> = {
  index: { off: 'home-outline', on: 'home', label: t.tabHome },
  history: { off: 'time-outline', on: 'time', label: t.tabHistory },
  profile: { off: 'person-outline', on: 'person', label: t.tabProfile },
};

/** Maketdagi .tabbar — Bosh sahifa / Tarix / Profil. Haqiqiy Tabs navigator
 *  holatidan ishlaydi (router.replace emas) — Android "orqaga" to'g'ri ishlaydi. */
export function DriverTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t border-dline bg-white pt-2"
      style={{ paddingBottom: Math.max(insets.bottom, 8) }}
    >
      {state.routes.map((route, i) => {
        const meta = TAB_ICONS[route.name];
        if (!meta) return null;
        const on = state.index === i;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={meta.label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!on && !event.defaultPrevented) {
                Haptics.selectionAsync().catch(() => {});
                navigateToTab(route.key);
              }
            }}
            className="min-h-[60px] flex-1 items-center justify-center px-1 active:opacity-70"
          >
            <View className="h-8 w-16 items-center justify-center rounded-pill" style={on ? { backgroundColor: drv.accentSoft } : undefined}>
              <Ionicons name={on ? meta.on : meta.off} size={25} color={on ? drv.brand : drv.ink2} />
            </View>
            <Text className="mt-[3px] font-m700 text-[14px]" style={{ color: on ? drv.brand : drv.ink2 }} numberOfLines={1}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── List item (maketdagi .li) ───────────────────────────────────────────────

export function ListItem({
  icon,
  iconTone = 'green',
  title,
  sub,
  right,
  onPress,
  chevron,
  flat,
  last,
}: {
  icon: IconName;
  iconTone?: ChipTone;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  /** Karta ichidagi qator (chegarasiz, pastki chiziq bilan). */
  flat?: boolean;
  last?: boolean;
}) {
  const c = CHIP[iconTone];
  const body = (
    <>
      <View className="mr-[13px] h-12 w-12 items-center justify-center rounded-dsm" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={24} color={iconTone === 'green' ? drv.brand : c.dot} />
      </View>
      <View className="flex-1">
        <Text className="font-m700 text-[16px] leading-[23px] text-[#0E1A13]" numberOfLines={2}>
          {title}
        </Text>
        {sub ? (
          <Text className="mt-0.5 font-m500 text-[14px] leading-[21px] text-ink2" numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={22} color={drv.ink2} style={{ marginLeft: 6 }} /> : null}
    </>
  );
  const cls = flat
    ? `min-h-[72px] flex-row items-center bg-white px-4 py-[15px] ${last ? '' : 'border-b border-dline'}`
    : 'min-h-[72px] flex-row items-center rounded-dmd border border-dline bg-white px-4 py-[15px]';
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={sub ? `${title}, ${sub}` : title} className={cls}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={sub ? `${title}, ${sub}` : title}
      onPress={onPress}
      className={`${cls} active:bg-[#F5F8F5]`}
    >
      {body}
    </Pressable>
  );
}

// ─── Map overlays ────────────────────────────────────────────────────────────

/** Xarita ustidagi oq karta (maketdagi .mapcard). */
export function MapCard({
  eyebrow,
  eyebrowColor = drv.ink2,
  title,
}: {
  eyebrow: string;
  eyebrowColor?: string;
  title: string;
}) {
  return (
    <View className="flex-shrink rounded-dmd px-[13px] py-2.5" style={[{ backgroundColor: 'rgba(255,255,255,0.96)' }, drvShadow.sm]}>
      <Text className="font-m800 text-[14px]" style={{ color: eyebrowColor }} numberOfLines={1}>
        {eyebrow}
      </Text>
      <Text className="font-m800 text-[17px] leading-[23px] text-[#0E1A13]" numberOfLines={2}>
        {title}
      </Text>
    </View>
  );
}

/** To'q yashil pill (maketdagi .gps-pill). */
export function GpsPill({ label, live = true }: { label: string; live?: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={label}
      className="ml-2 flex-row items-center self-start rounded-pill bg-dark px-3 py-2"
      style={drvShadow.sm}
    >
      <View className="mr-[7px] h-[7px] w-[7px] rounded-full" style={{ backgroundColor: live ? drv.accent : drv.ink3 }} />
      <Text className="font-m700 text-[14px] text-white" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Xarita pastidagi panel (maketdagi .bottom-panel). Oddiy oqimda (absolute
 *  EMAS) — xarita bilan hech qachon ustma-ust tushmaydi; -24 margin bilan
 *  yumaloq burchaklar xarita ustiga chiqadi. */
export function BottomPanel({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="-mt-6 rounded-t-[24px] bg-white px-4 pt-3.5"
      style={{
        paddingBottom: insets.bottom + 14,
        shadowColor: drv.dark,
        shadowOpacity: 0.14,
        shadowRadius: 30,
        shadowOffset: { width: 0, height: -8 },
        elevation: 12,
      }}
    >
      {children}
    </View>
  );
}

/** Spinner + matn qatori ("… hududiga ketilmoqda…"). */
export function BusyLine({ text }: { text: string }) {
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center justify-center px-2 py-3">
      <ActivityIndicator size="small" color={drv.brand} />
      <Text className="ml-[9px] flex-shrink font-m700 text-[16px] leading-[23px] text-[#0E1A13]" numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

/** Dumaloq ikonka "pop" animatsiyasi bilan (maketdagi .success-ic). */
export function PopIcon({
  icon,
  size = 88,
  bg,
  color,
}: {
  icon: IconName;
  size?: number;
  bg: string;
  color: string;
}) {
  const [scale] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
  }, [scale]);
  return (
    <Animated.View
      style={{
        width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center',
        backgroundColor: bg, transform: [{ scale }],
      }}
    >
      <Ionicons name={icon} size={size * 0.48} color={color} />
    </Animated.View>
  );
}

/** Yakunlash ekrani qahramon bloki (maketdagi .success-hero). */
export function SuccessHero({ title, sub }: { title: string; sub: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="items-center px-6 pb-[34px]"
      style={[{ paddingTop: insets.top + 40 }, gradient('linear-gradient(160deg, #0F7A3C, #0A5A2C)', drv.brand)]}
    >
      <PopIcon icon="checkmark" bg="rgba(255,255,255,0.16)" color={drv.white} />
      <Text accessibilityRole="header" className="mt-[18px] text-center font-m800 text-[24px] text-white">
        {title}
      </Text>
      <Text className="mt-1.5 text-center font-m600 text-[16px] text-white/80">{sub}</Text>
    </View>
  );
}

// ─── Toast (maketdagi .toast) ────────────────────────────────────────────────

/** Qisqa xabar: `show(text)` → 2.4 s ko'rinadi. `node`ni ekran ildiziga
 *  qo'ying; `bottom` — pastki panel ustida turishi uchun. */
export function useToast(bottom: number) {
  const [msg, setMsg] = useState<string | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = React.useCallback(
    (text: string, ms = 2400) => {
      if (timer.current) clearTimeout(timer.current);
      setMsg(text);
      Animated.timing(anim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(anim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setMsg(null));
      }, ms);
    },
    [anim],
  );
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] });
  const node = msg ? (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      // Animated.View className'ni qabul qilmaydi — joylashuv inline (aks holda
      // toast ekrandan tashqariga chiqib, xabarlar ko'rinmasdi).
      style={{ position: 'absolute', left: 24, right: 24, alignItems: 'center', bottom, opacity: anim, transform: [{ translateY }] }}
    >
      <View className="rounded-dmd bg-dark px-[18px] py-3" style={drvShadow.md}>
        <Text className="text-center font-m600 text-[15px] leading-[22px] text-white">{msg}</Text>
      </View>
    </Animated.View>
  ) : null;
  return { show, node };
}
