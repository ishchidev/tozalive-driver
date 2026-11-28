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
  type PressableProps,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { drv, drvShadow, fixed } from '@/theme/tokens';
import { fmtPlate } from '@/lib/format';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { useLayout } from '@/components/layout';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Maketdagi gradientlar (RN New Arch `experimental_backgroundImage`). Qo'llab-
 *  quvvatlanmasa `backgroundColor` zaxira rangi ko'rinadi. */
export function gradient(css: string, fallback: string): ViewStyle {
  return { backgroundColor: fallback, experimental_backgroundImage: css } as ViewStyle;
}

const BRAND_MARK = require('../../assets/images/brand-mark.png');

// ─── Brand ───────────────────────────────────────────────────────────────────

/** Logo: qalqon + "TOZALIVE Driver". Qalqon o'z shakliga ega shaffof rasm,
 *  shuning uchun unga plitka, borderRadius yoki soya berilmaydi. */
export function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const sm = size === 'sm';
  const mark = sm ? 42 : 72;
  return (
    <View className="flex-row items-center" accessible accessibilityRole="image" accessibilityLabel="Tozalive Driver">
      <Image source={BRAND_MARK} style={{ width: mark * 0.86, height: mark }} resizeMode="cover" />
      <View className={sm ? 'ml-2' : 'ml-3'}>
        <Text className="font-m800 text-white" style={{ fontSize: sm ? 17 : 24, lineHeight: sm ? 20 : 28, letterSpacing: 0.5 }}>
          TOZALIVE
        </Text>
        <Text className="font-m700 text-accent" style={{ fontSize: sm ? 14 : 18, lineHeight: sm ? 17 : 22 }}>
          Driver
        </Text>
      </View>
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
  outline: 'bg-surface border-[1.5px] border-dlineStrong',
  ghost: 'bg-graySoft',
  warnOutline: 'bg-warnSoft border-[1.5px] border-warnLine',
  dangerOutline: 'bg-dangerSoft border-[1.5px] border-dangerLine',
};
const BTN_FG: Record<BtnVariant, string> = {
  get primary() { return drv.white; },
  get dark() { return drv.white; },
  get accent() { return drv.dark; },
  get danger() { return drv.white; },
  get outline() { return drv.ink; },
  get ghost() { return drv.ink2; },
  get warnOutline() { return drv.warnInk; },
  get dangerOutline() { return drv.dangerInk; },
};
// Masshtab 2026-11-27: ~7% ixchamroq (foydalanuvchi "juda katta, qo'pol" dedi).
const BTN_H: Record<BtnSize, number> = { xl: 62, lg: 54, md: 48 };
const BTN_FS: Record<BtnSize, number> = { xl: 19, lg: 16, md: 15 };

const BTN_GLOW: Partial<Record<BtnVariant, object>> = {
  primary: { shadowColor: fixed.dark, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
  danger: { shadowColor: fixed.danger, shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 4 },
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
  useAppearance();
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
        faded ? 'opacity-60' : 'active:opacity-75'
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
  iconOnly = false,
}: {
  icon: IconName;
  label: string;
  /** Ekran o'quvchi uchun to'liqroq izoh (bo'lmasa `label`). */
  hint?: string;
  /** Tor ekranda faqat ikonka; `label` ekran o'quvchiga qoladi. */
  iconOnly?: boolean;
  tone?: 'light' | 'glass' | 'plain';
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  useAppearance();
  const fg = tone === 'glass' ? drv.white : drv.ink;
  const bg = tone === 'glass' ? 'bg-white/15' : tone === 'plain' ? 'bg-dbg' : 'bg-surface';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      onPress={onPress}
      hitSlop={6}
      className={`min-h-[48px] flex-row items-center rounded-full active:opacity-80 ${iconOnly ? 'min-w-[48px] justify-center' : 'pl-3 pr-4'} ${bg}`}
      style={[tone === 'light' ? drvShadow.md : null, style]}
    >
      <Ionicons name={icon} size={22} color={fg} />
      {iconOnly ? null : (
        <Text className="ml-1.5 font-m700 text-[14px]" style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
      )}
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
  maxWidth = 760,
}: {
  title?: string;
  sub?: string;
  tone?: 'dark' | 'plain';
  onBack?: () => void;
  right?: React.ReactNode;
  /** Sarlavha o'rniga ixtiyoriy kontent (masalan logo). */
  children?: React.ReactNode;
  /** Planshetda sarlavha ostidagi kontent bilan bir chiziqda tursin (Page max). */
  maxWidth?: number;
}) {
  useAppearance();
  const insets = useSafeAreaInsets();
  const dark = tone === 'dark';
  return (
    <View
      className={dark ? 'bg-dark' : 'border-b border-dline bg-surface'}
      style={{ paddingTop: insets.top + (dark ? 12 : 10), paddingBottom: dark ? 16 : 12 }}
    >
      <View className="w-full flex-row items-center self-center px-4" style={{ maxWidth }}>
        {onBack ? (
          <PillButton icon="chevron-back" label={t.back} tone={dark ? 'glass' : 'plain'} onPress={onBack} style={{ marginRight: 12 }} />
        ) : null}
        <View className="flex-1">
          {children ?? (
            <>
              {title ? (
                <Text
                  className={`font-m700 text-[18px] leading-[23px] ${dark ? 'text-white' : 'text-dink'}`}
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
  const type = { color: fixed.dink, fontSize, lineHeight: fontSize + 6 };
  return (
    <View
      accessible
      accessibilityLabel={text}
      className="flex-row items-stretch self-start overflow-hidden bg-white"
      style={{ borderRadius: small ? 6 : 8, borderWidth: edge, borderColor: fixed.dink }}
    >
      {region ? (
        <View className="justify-center" style={{ paddingHorizontal: pad, borderRightWidth: edge, borderRightColor: fixed.dink }}>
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
        <Text className="font-m800" style={{ color: fixed.dink, fontSize: small ? 8 : 9, lineHeight: small ? 10 : 12 }}>UZ</Text>
      </View>
    </View>
  );
}

/** Chiqindi mashinasi orqasidagi ogohlantirish chiziqlari — ilovaning belgisi. */
export function HazardBand({ height = 10 }: { height?: number }) {
  useAppearance();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="flex-row overflow-hidden"
      style={{ height, backgroundColor: drv.dark }}
    >
      {Array.from({ length: 64 }, (_, i) => (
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
    <View className={`rounded-dlg border border-dline bg-surface ${className}`} style={[drvShadow.sm, style]}>
      {children}
    </View>
  );
}

type ChipTone = 'green' | 'amber' | 'red' | 'gray' | 'blue';
const CHIP: Record<ChipTone, { bg: string; fg: string; dot: string }> = {
  get green() { return { bg: drv.accentSoft, fg: drv.accentInk, dot: drv.brandInk }; },
  get amber() { return { bg: drv.warnSoft, fg: drv.warnInk, dot: drv.warn }; },
  get red() { return { bg: drv.dangerSoft, fg: drv.dangerInk, dot: drv.danger }; },
  get gray() { return { bg: drv.graySoft, fg: drv.ink2, dot: drv.ink3 }; },
  get blue() { return { bg: drv.infoSoft, fg: drv.infoInk, dot: drv.info }; },
};

export function Chip({ label, tone = 'green', small }: { label: string; tone?: ChipTone; small?: boolean }) {
  useAppearance();
  const c = CHIP[tone];
  return (
    <View
      className={`flex-row items-center self-start rounded-pill ${small ? 'px-2.5 py-1' : 'px-3 py-1.5'}`}
      style={{ backgroundColor: c.bg }}
    >
      <View className="mr-1.5 h-[7px] w-[7px] rounded-full" style={{ backgroundColor: c.dot }} />
      <Text className="font-m700" style={{ color: c.fg, fontSize: small ? 14 : 15 }} numberOfLines={1}>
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
  useAppearance();
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      className={`flex-1 rounded-dmd border border-dline bg-surface py-3 ${center ? 'items-center px-2' : 'px-3'}`}
    >
      <Text
        className={`font-m800 ${center ? 'text-center' : ''}`}
        style={{
          color: accent ? drv.brandInk : drv.ink,
          letterSpacing: -0.3,
          fontSize: compact ? 19 : 26,
          lineHeight: compact ? 24 : 31,
        }}
        numberOfLines={2}
      >
        {value}
      </Text>
      <Text
        className={`mt-0.5 font-m600 text-[15px] leading-[20px] text-ink2 ${center ? 'text-center' : ''}`}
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
  useAppearance();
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
      className="overflow-hidden rounded-full bg-track"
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
  return <Text className="mb-2.5 font-m700 text-[15px] leading-[21px] text-ink2">{children}</Text>;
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
  useAppearance();
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <Text className="mb-1.5 font-m700 text-[15px] leading-[21px] text-ink2">{label}</Text>
      <View
        className={`h-[60px] flex-row items-center rounded-dmd border-[1.5px] bg-surface px-4 ${
          invalid ? 'border-danger' : focused ? 'border-brandInk' : 'border-dlineStrong'
        }`}
      >
        <Ionicons name={icon} size={22} color={drv.brandInk} />
        {prefix ? <Text className="ml-2.5 font-m700 text-[17px] text-dink">{prefix}</Text> : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={drv.ink3}
          className={`h-full flex-1 font-m600 text-[17px] text-dink outline-none ${prefix ? 'ml-1.5' : 'ml-2.5'}`}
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
// Palitradan (yorug'/qorong'i): yumshoq fon + to'q yozuv + 1px chegara.
const BANNER: Record<BannerTone, { bg: string; fg: string; line: string; icon: IconName }> = {
  get offline() { return { bg: drv.warnSoft, fg: drv.warnInk, line: drv.warnLine, icon: 'cloud-offline-outline' as IconName }; },
  get sync() { return { bg: drv.infoSoft, fg: drv.infoInk, line: drv.infoLine, icon: 'cloud-upload-outline' as IconName }; },
  get ok() { return { bg: drv.accentSoft, fg: drv.accentInk, line: drv.brandInk, icon: 'checkmark-circle' as IconName }; },
  get error() { return { bg: drv.dangerSoft, fg: drv.dangerInk, line: drv.dangerLine, icon: 'warning' as IconName }; },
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
  useAppearance();
  const b = BANNER[tone];
  return (
    <View
      accessibilityRole="alert"
      className="flex-row items-center rounded-dmd px-3.5 py-3"
      style={[{ backgroundColor: b.bg, borderWidth: 1, borderColor: b.line }, drvShadow.md]}
    >
      <Ionicons name={b.icon} size={18} color={b.fg} />
      <Text className="ml-2.5 flex-1 font-m600 text-[15px] leading-[21px]" style={{ color: b.fg }}>
        {text}
      </Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action}
          onPress={onAction}
          hitSlop={8}
          className="ml-2 min-h-[48px] justify-center rounded-pill px-3.5 py-1.5 active:opacity-70"
          style={{ backgroundColor: drv.surface, borderWidth: 1, borderColor: b.line }}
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
  useAppearance();
  const c = CHIP[tone];
  return (
    <View className="items-center px-6 py-8">
      <View className="mb-4 h-[72px] w-[72px] items-center justify-center rounded-[22px]" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={32} color={c.dot === drv.accent ? drv.brandInk : c.dot} />
      </View>
      <Text className="text-center font-m800 text-[20px] text-dink">{title}</Text>
      {text ? (
        <Text className="mt-2 text-center font-m500 text-[15px] leading-[21px] text-ink2">{text}</Text>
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
  useAppearance();
  const insets = useSafeAreaInsets();
  const { height, wide } = useLayout();
  const c = CHIP[tone];
  return (
    <Modal visible={open} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View className={wide ? 'flex-1 items-center justify-center px-6' : 'flex-1 justify-end'}>
        <Pressable
          accessibilityLabel={t.cancel}
          onPress={onClose}
          className="absolute inset-0"
          style={{ backgroundColor: 'rgba(9,20,14,0.5)' }}
        />
        <View
          accessibilityViewIsModal
          className={wide ? 'w-full rounded-[26px] bg-surface px-6 pt-6' : 'rounded-t-[26px] bg-surface px-5 pt-2.5'}
          style={{ maxHeight: height - insets.top - (wide ? 48 : 24), ...(wide ? { maxWidth: 520 } : null), ...drvShadow.md }}
        >
          {wide ? null : <View className="mx-auto mb-3.5 mt-1 h-[5px] w-11 rounded-full bg-dline" />}
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: (wide ? 0 : insets.bottom) + 22 }}
          >
            {icon ? (
              <View
                className="mx-auto mb-3.5 h-[60px] w-[60px] items-center justify-center rounded-[18px]"
                style={{ backgroundColor: c.bg }}
              >
                <Ionicons name={icon} size={30} color={c.dot === drv.accent ? drv.brandInk : c.dot} />
              </View>
            ) : null}
            <Text accessibilityRole="header" className="text-center font-m800 text-[22px] leading-[28px] text-dink">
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
  useAppearance();
  return (
    <View className={`flex-row items-center justify-between py-3.5 ${last ? '' : 'border-b border-dline'}`}>
      <Text className="font-m600 text-[15px] text-ink2">{k}</Text>
      <Text className="ml-3 flex-shrink text-right font-m700 text-[15px]" style={{ color: accent ? drv.brandInk : drv.ink }} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

// ─── Driver tab bar (expo-router Tabs `tabBar`) ─────────────────────────────

const TAB_ICONS: Record<string, { off: IconName; on: IconName; label: string }> = {
  index: { off: 'home-outline', on: 'home', get label() { return t.tabHome; } },
  history: { off: 'time-outline', on: 'time', get label() { return t.tabHistory; } },
  profile: { off: 'person-outline', on: 'person', get label() { return t.tabProfile; } },
};

/** Maketdagi .tabbar — Bosh sahifa / Tarix / Profil. Haqiqiy Tabs navigator
 *  holatidan ishlaydi (router.replace emas) — Android "orqaga" to'g'ri ishlaydi. */
export function DriverTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  useAppearance();
  const { wide } = useLayout();
  return (
    <View
      accessibilityRole="tablist"
      className={wide ? 'border-r border-dline bg-surface px-2' : 'flex-row border-t border-dline bg-surface pt-2'}
      style={
        wide
          ? { width: 104 + insets.left, paddingLeft: insets.left + 8, paddingTop: insets.top + 20, gap: 8 }
          : { paddingBottom: Math.max(insets.bottom, 8) }
      }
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
            className={`items-center justify-center px-1 active:opacity-70 ${wide ? 'min-h-[80px]' : 'min-h-[60px] flex-1'}`}
          >
            <View className="h-8 w-16 items-center justify-center rounded-pill" style={on ? { backgroundColor: drv.accentSoft } : undefined}>
              <Ionicons name={on ? meta.on : meta.off} size={25} color={on ? drv.brandInk : drv.ink2} />
            </View>
            <Text
              className="mt-[3px] text-center font-m700 text-[14px]"
              style={{ color: on ? drv.brandInk : drv.ink2 }}
              numberOfLines={wide ? 2 : 1}
              adjustsFontSizeToFit={!wide}
            >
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
  useAppearance();
  const c = CHIP[iconTone];
  const body = (
    <>
      <View className="mr-[13px] h-12 w-12 items-center justify-center rounded-dsm" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={24} color={iconTone === 'green' ? drv.brandInk : c.dot} />
      </View>
      <View className="flex-1">
        <Text className="font-m700 text-[15px] leading-[21px] text-dink" numberOfLines={2}>
          {title}
        </Text>
        {sub ? (
          <Text className="mt-0.5 font-m500 text-[15px] leading-[21px] text-ink2" numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={22} color={drv.ink2} style={{ marginLeft: 6 }} /> : null}
    </>
  );
  const cls = flat
    ? `min-h-[72px] flex-row items-center bg-surface px-4 py-[15px] ${last ? '' : 'border-b border-dline'}`
    : 'min-h-[72px] flex-row items-center rounded-dmd border border-dline bg-surface px-4 py-[15px]';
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
      className={`${cls} active:bg-pressed`}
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
  useAppearance();
  return (
    <View className="flex-shrink rounded-dmd px-[13px] py-2.5" style={[{ backgroundColor: drv.surface }, drvShadow.sm]}>
      <Text className="font-m800 text-[14px]" style={{ color: eyebrowColor }} numberOfLines={1}>
        {eyebrow}
      </Text>
      <Text className="font-m800 text-[16px] leading-[21px] text-dink" numberOfLines={2}>
        {title}
      </Text>
    </View>
  );
}

/** To'q yashil pill (maketdagi .gps-pill). */
export function GpsPill({ label, live = true }: { label: string; live?: boolean }) {
  useAppearance();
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
  useAppearance();
  const insets = useSafeAreaInsets();
  const { split, sideWidth } = useLayout();
  if (split) {
    return (
      <View className="border-l border-dline bg-surface" style={{ width: sideWidth + insets.right }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', padding: 20, paddingRight: 20 + insets.right, paddingBottom: insets.bottom + 20 }}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </View>
    );
  }
  return (
    <View
      className="-mt-6 rounded-t-[24px] bg-surface px-4 pt-3.5"
      style={{
        paddingBottom: insets.bottom + 14,
        shadowColor: drv.dark,
        shadowOpacity: 0.14,
        shadowRadius: 30,
        shadowOffset: { width: 0, height: -8 },
        elevation: 12,
      }}
    >
      <View className="w-full self-center" style={{ maxWidth: 680 }}>{children}</View>
    </View>
  );
}

/** Xarita va amallar: telefonda ustma-ust, yotiq planshetda yonma-yon. */
export function MapAndPanel({ children }: { children: React.ReactNode }) {
  const { split } = useLayout();
  return <View className={split ? 'flex-1 flex-row' : 'flex-1'}>{children}</View>;
}

/** Spinner + matn qatori ("… hududiga ketilmoqda…"). */
export function BusyLine({ text }: { text: string }) {
  useAppearance();
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center justify-center px-2 py-3">
      <ActivityIndicator size="small" color={drv.brandInk} />
      <Text className="ml-[9px] flex-shrink font-m700 text-[15px] leading-[21px] text-dink" numberOfLines={2}>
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
  useAppearance();
  const insets = useSafeAreaInsets();
  return (
    <View
      className="items-center px-6 pb-[34px]"
      style={[{ paddingTop: insets.top + 40 }, gradient(`linear-gradient(160deg, ${drv.brand}, ${drv.dark})`, drv.brand)]}
    >
      <PopIcon icon="checkmark" bg="rgba(255,255,255,0.16)" color={drv.white} />
      <Text accessibilityRole="header" className="mt-[18px] text-center font-m800 text-[22px] text-white">
        {title}
      </Text>
      <Text className="mt-1.5 text-center font-m600 text-[15px] text-white/80">{sub}</Text>
    </View>
  );
}

// ─── Toast (maketdagi .toast) ────────────────────────────────────────────────

/** Qisqa xabar: `show(text)` → 4.5 s ko'rinadi (keksa haydovchi o'qib ulgursin). `node`ni ekran ildiziga
 *  qo'ying; `bottom` — pastki panel ustida turishi uchun. */
export function useToast(bottom: number) {
  const [msg, setMsg] = useState<string | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = React.useCallback(
    (text: string, ms = 4500) => {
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
      <View className="rounded-dmd bg-dark px-[18px] py-3" style={[drvShadow.md, { maxWidth: 560 }]}>
        <Text className="text-center font-m700 text-[16px] leading-[22px] text-white">{msg}</Text>
      </View>
    </Animated.View>
  ) : null;
  return { show, node };
}
