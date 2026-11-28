// Boshqaruv moduli uchun kichik bloklar: KPI plitkasi, amal plitkasi, tanlov
// "tabletkalari" va mashina qatori. Haydovchi dizayn tizimida (drv tokenlari).
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ManagedVehicle } from '@/api/admin';
import { drv, drvShadow } from '@/theme/tokens';
import { nameText, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type Tone = 'green' | 'amber' | 'red' | 'blue' | 'gray';

const TONE = {
  get green() { return { bg: drv.accentSoft, fg: drv.brandInk }; },
  get amber() { return { bg: drv.warnSoft, fg: drv.warnInk }; },
  get red() { return { bg: drv.dangerSoft, fg: drv.danger }; },
  get blue() { return { bg: drv.infoSoft, fg: drv.infoInk }; },
  get gray() { return { bg: drv.graySoft, fg: drv.ink2 }; },
};

export function StatTile({
  icon,
  value,
  label,
  tone = 'green',
  onPress,
}: {
  icon: IconName;
  value: string | number;
  label: string;
  tone?: Tone;
  onPress?: () => void;
}) {
  useAppearance();
  const c = TONE[tone];
  const body = (
    <View className="min-h-[104px] flex-1 justify-between rounded-dmd border border-dline bg-surface p-3.5" style={drvShadow.sm}>
      <View className="h-10 w-10 items-center justify-center rounded-dsm" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={22} color={c.fg} />
      </View>
      <View>
        <Text className="mt-2 font-m800 text-[24px] leading-[28px] text-dink">{value}</Text>
        <Text className="font-m600 text-[13px] leading-[17px] text-ink2" numberOfLines={2}>
          {label}
        </Text>
      </View>
    </View>
  );
  if (!onPress) return <View className="flex-1">{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} className="flex-1 active:opacity-85">
      {body}
    </Pressable>
  );
}

export function ActionTile({
  icon,
  title,
  sub,
  badge = 0,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  badge?: number;
  onPress: () => void;
}) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, sub, badge ? String(badge) : null].filter(Boolean).join('. ')}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      className={`mb-2.5 min-h-[76px] flex-row items-center rounded-dmd border bg-surface px-3.5 py-3 active:bg-pressed ${badge > 0 ? 'border-[1.5px] border-danger' : 'border-dline'}`}
    >
      <View className="mr-3 h-12 w-12 items-center justify-center rounded-dsm bg-brand">
        <Ionicons name={icon} size={24} color={drv.white} />
      </View>
      <View className="flex-1">
        <Text className="font-m800 text-[16px] leading-[21px] text-dink">{title}</Text>
        {sub ? (
          <Text className="mt-0.5 font-m500 text-[13px] leading-[18px] text-ink2" numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {badge > 0 ? (
        <View className="mr-1.5 h-8 min-w-[32px] items-center justify-center rounded-full bg-danger px-2">
          <Text className="font-m800 text-[14px] text-white">{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={22} color={drv.ink3} />
    </Pressable>
  );
}

/** Gorizontal tanlov (tuman, hisobot turi, sana). */
export function Pills<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  useAppearance();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            className={`min-h-[40px] justify-center rounded-pill border px-3.5 ${on ? 'border-brandInk bg-accentSoft' : 'border-dline bg-surface active:bg-pressed'}`}
          >
            <Text className={`font-m700 text-[14px] ${on ? 'text-accentInk' : 'text-ink2'}`}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function VehicleRow({ v, onPress }: { v: ManagedVehicle; onPress: () => void }) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[v.raqam, v.haydovchi, v.tuman].filter(Boolean).join(', ')}
      onPress={onPress}
      className="mb-2 min-h-[68px] flex-row items-center rounded-dmd border border-dline bg-surface px-3.5 py-2.5 active:bg-pressed"
    >
      <View className="flex-1">
        <Text className="font-m800 text-[16px] text-dink">{v.raqam}</Text>
        <Text className="mt-0.5 font-m500 text-[13px] text-ink2" numberOfLines={1}>
          {[nameText(v.haydovchi), nameText(v.tuman), nameText(v.turi)].filter(Boolean).join(' · ') || '—'}
        </Text>
      </View>
      {v.openTasks > 0 ? (
        <View className="ml-2 flex-row items-center rounded-pill px-2.5 py-1" style={{ backgroundColor: drv.accentSoft }}>
          <Ionicons name="clipboard" size={14} color={drv.brandInk} />
          <Text className="ml-1 font-m800 text-[13px]" style={{ color: drv.brandInk }}>
            {v.openTasks}
          </Text>
        </View>
      ) : null}
      {v.unread > 0 ? (
        <View
          accessibilityLabel={tf('homeInboxUnread', { n: v.unread })}
          className="ml-2 flex-row items-center rounded-pill bg-danger px-2.5 py-1"
        >
          <Ionicons name="chatbubble" size={13} color={drv.white} />
          <Text className="ml-1 font-m800 text-[13px] text-white">{v.unread}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={20} color={drv.ink3} style={{ marginLeft: 6 }} />
    </Pressable>
  );
}
