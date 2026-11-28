import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  type PressableProps,
} from 'react-native';
import { colors } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

type Variant = 'primary' | 'record' | 'ghost' | 'danger';

const VARIANT_BG: Record<Variant, string> = {
  primary: 'bg-primary',
  record: 'bg-record',
  ghost: 'bg-card border-[1.5px] border-dlineStrong',
  danger: 'bg-recordSoft border border-record',
};
const VARIANT_TEXT: Record<Variant, string> = {
  primary: 'text-white',
  record: 'text-white',
  ghost: 'text-ink',
  danger: 'text-recordInk',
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
      className={`min-h-[54px] rounded-dmd items-center justify-center px-5 py-1.5 ${VARIANT_BG[variant]} ${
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
        <Text className={`text-center font-m700 text-[16px] leading-[20px] ${VARIANT_TEXT[variant]}`}>
          {label}
        </Text>
      )}
    </Pressable>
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
    accent === 'record' ? 'text-recordInk' : accent === 'primary' ? 'text-primaryInk' : 'text-ink';
  return (
    <View className="flex-1">
      <Text className="font-m600 text-[14px] leading-[18px] text-muted">
        {label}
      </Text>
      <Text className={`mt-1 font-m800 text-[20px] ${color}`}>{value}</Text>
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
      <Text className={`font-m700 text-[13px] ${txt}`}>
        {label}
      </Text>
    </View>
  );
}
