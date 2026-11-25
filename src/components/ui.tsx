import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type PressableProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

type Variant = 'primary' | 'record' | 'ghost' | 'danger';

const VARIANT_BG: Record<Variant, string> = {
  primary: 'bg-primary',
  record: 'bg-record',
  ghost: 'bg-card border border-line',
  danger: 'bg-recordSoft border border-record',
};
const VARIANT_TEXT: Record<Variant, string> = {
  primary: 'text-white',
  record: 'text-white',
  ghost: 'text-ink',
  danger: 'text-record',
};

export function Button({
  label,
  variant = 'primary',
  loading,
  disabled,
  ...rest
}: {
  label: string;
  variant?: Variant;
  loading?: boolean;
} & PressableProps) {
  useAppearance();
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      className={`h-14 rounded-field items-center justify-center px-5 ${VARIANT_BG[variant]} ${
        isDisabled ? 'opacity-50' : 'active:opacity-90'
      }`}
      style={
        variant === 'primary' || variant === 'record'
          ? {
              shadowColor: variant === 'record' ? colors.record : colors.primaryDeep,
              shadowOpacity: 0.25,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 6 },
              elevation: 4,
            }
          : undefined
      }
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'ghost' ? colors.ink : colors.white} />
      ) : (
        <Text className={`text-center text-[15px] font-extrabold leading-[19px] tracking-wide ${VARIANT_TEXT[variant]}`}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Sub-ekranlar uchun yagona sarlavha (orqaga tugma + eyebrow + title + o'ng
 *  slot). Har ekran o'z-o'zicha header yasamasligi uchun — bir xil ritm/uslub. */
export function ScreenHeader({
  eyebrow,
  title,
  onBack,
  accent = 'primary',
  right,
}: {
  eyebrow: string;
  title: string;
  onBack?: () => void;
  accent?: 'primary' | 'record' | 'sky';
  right?: React.ReactNode;
}) {
  useAppearance();
  const accentColor =
    accent === 'record' ? colors.record : accent === 'sky' ? colors.sky : colors.primary;
  return (
    <View className="flex-row items-center px-5">
      {onBack ? (
        <Pressable
          onPress={onBack}
          className="mr-3 h-10 w-10 items-center justify-center rounded-full border border-line bg-card active:opacity-70"
        >
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </Pressable>
      ) : null}
      <View className="flex-1">
        <Text
          className="text-[11px] font-extrabold uppercase tracking-[2px]"
          style={{ color: accentColor }}
          numberOfLines={1}
        >
          {eyebrow}
        </Text>
        <Text className="text-[23px] font-black tracking-tight text-ink" numberOfLines={1}>
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View
      className={`bg-card rounded-card border border-line p-4 ${className}`}
      style={{
        shadowColor: '#0A1F14',
        shadowOpacity: 0.06,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 2,
      }}
    >
      {children}
    </View>
  );
}

export function StatBlock({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: 'record' | 'primary' | 'muted';
}) {
  const color =
    accent === 'record' ? 'text-record' : accent === 'primary' ? 'text-primary' : 'text-ink';
  return (
    <View className="flex-1">
      <Text className="text-[11px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </Text>
      <Text className={`mt-1 text-[22px] font-extrabold ${color}`}>{value}</Text>
    </View>
  );
}

export function Pill({
  label,
  tone = 'primary',
}: {
  label: string;
  tone?: 'primary' | 'record' | 'muted';
}) {
  const cls =
    tone === 'record'
      ? 'bg-record'
      : tone === 'muted'
        ? 'bg-canvas border border-line'
        : 'bg-primary';
  const txt = tone === 'muted' ? 'text-body' : 'text-white';
  return (
    <View className={`self-start rounded-pill px-3 py-1 ${cls}`}>
      <Text className={`text-[11px] font-extrabold uppercase tracking-widest ${txt}`}>
        {label}
      </Text>
    </View>
  );
}
