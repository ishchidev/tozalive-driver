// Boshqaruv moduli uchun kichik bloklar: diqqat qatori, bo'lim qatori, tanlov
// "tabletkalari" va mashina qatori. Haydovchi dizayn tizimida (drv tokenlari).
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ManagedVehicle } from '@/api/admin';
import { drv } from '@/theme/tokens';
import { nameText, tf } from '@/lib/i18n';
import { fmtVehicleType } from '@/lib/format';
import { PlateBadge } from '@/components/drv';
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

/** "Diqqat talab qiladi" qatori: rangli belgi + bitta aniq jumla. */
export function AttentionRow({
  icon,
  text,
  tone,
  onPress,
}: {
  icon: IconName;
  text: string;
  tone: Tone;
  onPress?: () => void;
}) {
  useAppearance();
  const c = TONE[tone];
  const body = (
    <>
      <View className="mr-3 h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: c.bg }}>
        <Ionicons name={icon} size={22} color={c.fg} />
      </View>
      <Text className="flex-1 font-m700 text-[15px] leading-[20px] text-dink">{text}</Text>
      {onPress ? <Ionicons name="chevron-forward" size={20} color={drv.ink3} style={{ marginLeft: 6 }} /> : null}
    </>
  );
  const cls = 'mb-2 min-h-[60px] flex-row items-center rounded-dmd border border-dline bg-surface px-3.5 py-2.5';
  if (!onPress) return <View className={cls}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={text}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      className={`${cls} active:bg-pressed`}
    >
      {body}
    </Pressable>
  );
}

/** Bo'limlar ro'yxatidagi qator (bitta umumiy ramka ichida, oralarida chiziq). */
export function SectionRow({
  icon,
  title,
  sub,
  badge = 0,
  first,
  onPress,
}: {
  icon: IconName;
  title: string;
  sub?: string;
  badge?: number;
  first?: boolean;
  onPress: () => void;
}) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, sub, badge ? tf('homeInboxUnread', { n: badge }) : null].filter(Boolean).join('. ')}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      className={`min-h-[76px] flex-row items-center px-4 py-3.5 active:bg-pressed ${first ? '' : 'border-t border-dline'}`}
    >
      <Ionicons name={icon} size={26} color={drv.brandInk} style={{ width: 30, marginRight: 14 }} />
      <View className="flex-1">
        <Text className="font-m800 text-[16px] leading-[21px] text-dink">{title}</Text>
        {sub ? (
          <Text className="mt-0.5 font-m500 text-[14px] leading-[19px] text-ink2" numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {badge > 0 ? (
        <View className="ml-2 h-8 min-w-[32px] flex-row items-center justify-center rounded-full bg-danger px-2.5">
          <Ionicons name="chatbubble" size={13} color={drv.white} />
          <Text className="ml-1 font-m800 text-[14px] text-white">{badge}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={22} color={drv.ink3} style={{ marginLeft: 6 }} />
    </Pressable>
  );
}

/** Yo'l chizig'i: bo'sh qismi xira yo'l-yo'l, bajarilgani yashil-sariq bo'yoq. */
export function PaintedRoad({ value }: { value: number }) {
  useAppearance();
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      className="h-[18px] flex-row overflow-hidden rounded-[6px]"
      style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
    >
      <View className="absolute inset-0 flex-row" style={{ opacity: 0.22 }}>
        {Array.from({ length: 48 }, (_, i) => (
          <View key={i} style={{ width: 10, height: 24, marginTop: -3, marginRight: 14, backgroundColor: drv.accent, transform: [{ skewX: '-38deg' }] }} />
        ))}
      </View>
      {v > 0 ? <View style={{ width: `${Math.max(v * 100, 2)}%`, backgroundColor: drv.accent, borderRadius: 6 }} /> : null}
    </View>
  );
}

/** Teng bo'lingan tanlagich (yorliqlar): hammasi doim ko'rinadi, aylantirilmaydi.
 *  To'q sarlavha ichida ishlatiladi. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; badge?: number }[];
  onChange: (v: T) => void;
}) {
  useAppearance();
  return (
    <View accessibilityRole="tablist" className="flex-row rounded-dmd p-1" style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.badge ? `${o.label}, ${o.badge}` : o.label}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            className={`min-h-[44px] flex-1 flex-row items-center justify-center rounded-[10px] px-1.5 ${on ? '' : 'active:bg-white/10'}`}
            style={on ? { backgroundColor: drv.accent } : undefined}
          >
            <Text className="font-m800 text-[14px]" style={{ color: on ? drv.dark : 'rgba(255,255,255,0.85)' }} numberOfLines={1}>
              {o.label}
            </Text>
            {o.badge ? (
              <View className="ml-1 h-5 min-w-[20px] items-center justify-center rounded-full px-1" style={{ backgroundColor: on ? drv.dark : drv.accent }}>
                <Text className="font-m800 text-[12px]" style={{ color: on ? drv.accent : drv.dark }}>
                  {o.badge}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Gorizontal tanlov (tuman, hisobot turi, sana). */
export function Pills<T extends string>({
  value,
  options,
  onChange,
  tone = 'light',
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  /** 'dark' — to'q yashil sarlavha ichida. */
  tone?: 'light' | 'dark';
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
            className={`min-h-[48px] justify-center rounded-pill border px-3.5 ${
              tone === 'dark'
                ? on
                  ? 'border-transparent'
                  : 'border-white/15 bg-white/5 active:bg-white/15'
                : on
                  ? 'border-brandInk bg-accentSoft'
                  : 'border-dline bg-surface active:bg-pressed'
            }`}
            style={tone === 'dark' && on ? { backgroundColor: drv.accent } : undefined}
          >
            <Text
              className={`font-m700 text-[14px] ${tone === 'dark' ? (on ? '' : 'text-white/85') : on ? 'text-accentInk' : 'text-ink2'}`}
              style={tone === 'dark' && on ? { color: drv.dark } : undefined}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Mashina qatori: tanish davlat raqami plitasi, ostida haydovchi va turi.
 *  `group` berilsa — umumiy ramka ichidagi qator (birinchi/oxirgisi yumaloq). */
export function VehicleRow({
  v,
  onPress,
  group,
}: {
  v: ManagedVehicle;
  onPress: () => void;
  group?: { first: boolean; last: boolean };
}) {
  useAppearance();
  const meta = [nameText(v.haydovchi), nameText(fmtVehicleType(v.turi)), group ? null : nameText(v.tuman)].filter(Boolean).join(' · ');
  const shape = group
    ? `border-x border-dline ${group.first ? 'rounded-t-dlg border-t' : 'border-t'} ${group.last ? 'rounded-b-dlg border-b' : ''}`
    : 'mb-2 rounded-dmd border border-dline';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[v.raqam, v.haydovchi, fmtVehicleType(v.turi), v.tuman, v.unread ? tf('homeInboxUnread', { n: v.unread }) : null]
        .filter(Boolean)
        .join(', ')}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      className={`min-h-[76px] flex-row items-center bg-surface px-3.5 py-3 active:bg-pressed ${shape}`}
    >
      <View className="flex-1">
        {/* Belgilar raqam qatorida: pastdagi haydovchi va tur butun kenglikni oladi. */}
        <View className="flex-row items-center">
          <View className="flex-1">
            <PlateBadge plate={v.raqam} size="sm" />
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
            <View className="ml-2 flex-row items-center rounded-pill bg-danger px-2.5 py-1">
              <Ionicons name="chatbubble" size={13} color={drv.white} />
              <Text className="ml-1 font-m800 text-[13px] text-white">{v.unread}</Text>
            </View>
          ) : null}
        </View>
        <Text className="mt-1.5 font-m600 text-[14px] leading-[19px] text-ink2" numberOfLines={2}>
          {meta || '—'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={drv.ink3} style={{ marginLeft: 6 }} />
    </Pressable>
  );
}
