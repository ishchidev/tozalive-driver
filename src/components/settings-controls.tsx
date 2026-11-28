// Til va ko'rinish tanlagichlari — sozlamalar va kirish ekranida bir xil.
// Tanlov bitta bosishda, hammasi ko'rinib turadi (ochiladigan ro'yxat yo'q).
import React from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { IconName } from '@/components/drv';
import { LANGS, setLang, setThemeMode, useAppearance, type ThemeMode } from '@/lib/appearance';
import { t } from '@/lib/i18n';
import { drv } from '@/theme/tokens';

function Choice({
  label,
  icon,
  selected,
  compact,
  onPress,
}: {
  label: string;
  icon?: IconName;
  selected: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  useAppearance();
  const { width } = useWindowDimensions();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      className={`flex-1 items-center justify-center rounded-dmd border-[1.5px] px-0.5 py-2 active:opacity-80 ${
        compact ? 'min-h-[48px]' : icon ? 'min-h-[84px]' : 'min-h-[58px]'
      } ${selected ? 'border-brandInk bg-accentSoft' : 'border-dline bg-surface'}`}
    >
      {icon ? <Ionicons name={icon} size={26} color={selected ? drv.brandInk : drv.ink2} /> : null}
      <Text
        className={`text-center font-m700 leading-[19px] ${icon ? 'mt-1.5' : ''}`}
        style={{ color: selected ? drv.accentInk : drv.ink, fontSize: width < 350 ? 13.5 : 15 }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function LanguagePicker({ compact }: { compact?: boolean }) {
  const { lang } = useAppearance();
  return (
    // To'rt til — 2×2: "O‘zbekcha" / "Ўзбекча" tor telefonda ham to'liq o'qiladi.
    <View accessibilityRole="radiogroup" accessibilityLabel={t.language} className="gap-2">
      {[LANGS.slice(0, 2), LANGS.slice(2)].map((row, i) => (
        <View key={i} className="flex-row gap-2">
          {row.map((l) => (
            <Choice key={l.code} label={l.label} compact={compact} selected={lang === l.code} onPress={() => setLang(l.code)} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Birinchi ochilish: uch katta tugma, bosilgan zahoti davom etadi. */
export function LanguageWelcome() {
  useAppearance();
  return (
    <View className="w-full" accessibilityRole="radiogroup">
      <View accessible accessibilityRole="header" className="mb-6">
        {LANGS.map((l) => (
          <Text key={l.code} className="text-center font-m700 text-[17px] leading-[25px] text-dink">
            {l.ask}
          </Text>
        ))}
      </View>
      {LANGS.map((l) => (
        <Pressable
          key={l.code}
          accessibilityRole="button"
          accessibilityLabel={l.label}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            setLang(l.code);
          }}
          className="mb-3 min-h-[76px] flex-row items-center justify-between rounded-dlg border-[1.5px] border-dline bg-surface px-5 active:border-brandInk active:bg-accentSoft"
        >
          <Text className="font-m800 text-[20px] text-dink">{l.label}</Text>
          <Ionicons name="chevron-forward" size={26} color={drv.brandInk} />
        </Pressable>
      ))}
    </View>
  );
}

const MODES: { mode: ThemeMode; icon: IconName; label: string }[] = [
  { mode: 'system', icon: 'phone-portrait-outline', get label() { return t.themeSystem; } },
  { mode: 'light', icon: 'sunny-outline', get label() { return t.themeLight; } },
  { mode: 'dark', icon: 'moon-outline', get label() { return t.themeDark; } },
];

export function ThemePicker() {
  const { mode } = useAppearance();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t.appearance} className="flex-row gap-2">
      {MODES.map((m) => (
        <Choice key={m.mode} label={m.label} icon={m.icon} selected={mode === m.mode} onPress={() => setThemeMode(m.mode)} />
      ))}
    </View>
  );
}
