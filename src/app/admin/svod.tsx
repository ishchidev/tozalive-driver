// Svod: Telegram nazorat pushlarining hisobot ko'rinishi (09:00 / 10:00 texnika,
// 10:00 MFY, 14:00 va 18:00 sifat, bartaraf etilmagan kamchiliklar).
// GET /schedule/monitor/digest-report. "Ulashish" — matnni Telegram va
// boshqa ilovalarga yuboradi.
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SERVICED_TUMANS, adminKeys, fetchDigest, tashkentDate, type DigestKind } from '@/api/admin';
import { AppBar, StateView } from '@/components/drv';
import { Pills } from '@/components/admin-ui';
import { drv } from '@/theme/tokens';
import { nameText, serverText, t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

// Matn getter orqali — til almashganda yangisi o'qiladi.
const reportKinds: { value: DigestKind; label: () => string }[] = [
  { value: 'quality_1800', label: () => t.svodDayEnd },
  { value: 'quality_1400', label: () => t.svod1400 },
  { value: 'grafik_1000', label: () => t.svodMfy },
  { value: 'vehicles_1000', label: () => t.svodVehicles1000 },
  { value: 'vehicles_0900', label: () => t.svodVehicles0900 },
  { value: 'open_issues', label: () => t.svodIssues },
];

export default function AdminSvod() {
  useAppearance();
  const [kind, setKind] = useState<DigestKind>('quality_1800');
  const [shift, setShift] = useState(-1);
  const [tuman, setTuman] = useState('');
  const date = tashkentDate(shift);
  const report = useQuery({
    queryKey: adminKeys.digest(kind, date, tuman),
    queryFn: () => fetchDigest(kind, date, tuman || undefined),
    retry: 1,
  });
  const r = report.data;
  const fullText = r ? [r.summary, ...r.sections.map((s) => s.text)].filter(Boolean).join('\n\n') : '';
  const errMsg = (report.error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar
        title={t.adminSvod}
        sub={date.split('-').reverse().join('.')}
        onBack={() => router.back()}
        right={
          r ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.svodShare}
              onPress={() => void Share.share({ message: fullText, title: r.title }).catch(() => {})}
              className="h-12 flex-row items-center rounded-xl bg-white/15 px-3 active:opacity-70"
            >
              <Ionicons name="share-social" size={20} color={drv.white} />
              <Text className="ml-1.5 font-m700 text-[14px] text-white">{t.svodShare}</Text>
            </Pressable>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View className="mb-2.5">
          <Pills value={kind} onChange={setKind} options={reportKinds.map((k) => ({ value: k.value, label: k.label() }))} />
        </View>
        <View className="mb-2.5 flex-row items-center">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.svodPrevDay}
            onPress={() => setShift((s) => s - 1)}
            className="h-12 w-12 items-center justify-center rounded-pill border border-dline bg-surface active:bg-pressed"
          >
            <Ionicons name="chevron-back" size={20} color={drv.ink} />
          </Pressable>
          <Text className="mx-3 flex-1 text-center font-m800 text-[16px] text-dink">
            {shift === 0 ? t.adminToday : shift === -1 ? t.svodYesterday : date.split('-').reverse().join('.')}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.svodNextDay}
            disabled={shift >= 0}
            onPress={() => setShift((s) => Math.min(0, s + 1))}
            className={`h-12 w-12 items-center justify-center rounded-pill border border-dline bg-surface ${shift >= 0 ? 'opacity-40' : 'active:bg-pressed'}`}
          >
            <Ionicons name="chevron-forward" size={20} color={drv.ink} />
          </Pressable>
        </View>
        <View className="mb-3">
          <Pills
            value={tuman}
            onChange={setTuman}
            options={[{ value: '', label: t.adminAllTumans }, ...SERVICED_TUMANS.map((x) => ({ value: x, label: nameText(x) }))]}
          />
        </View>

        {report.isLoading ? (
          <View className="items-center py-10">
            <ActivityIndicator color={drv.brandInk} />
            <Text className="mt-3 font-m600 text-[14px] text-ink2">{t.svodLoading}</Text>
          </View>
        ) : report.isError || !r ? (
          <StateView
            icon="document-text-outline"
            tone="amber"
            title={typeof errMsg === 'string' ? serverText(errMsg) : t.loadFailed}
            action={t.retry}
            onAction={() => report.refetch()}
          />
        ) : (
          <>
            {r.kpis.length ? (
              <View className="mb-3 flex-row flex-wrap gap-2">
                {r.kpis.map((k) => (
                  <View key={k.label} className="min-w-[30%] flex-grow rounded-dmd border border-dline bg-surface px-3 py-2.5">
                    <Text className="font-m800 text-[18px] text-dink">{String(k.value)}</Text>
                    <Text className="font-m600 text-[12px] leading-[16px] text-ink2" numberOfLines={2}>
                      {nameText(k.label)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View className="mb-3 rounded-dmd border border-dline bg-surface p-4">
              <Text selectable className="font-m500 text-[15px] leading-[22px] text-dink">
                {nameText(r.summary)}
              </Text>
            </View>
            {r.sections.map((s) => (
              <View key={s.tuman} className="mb-3 rounded-dmd border border-dline bg-surface p-4">
                <Text selectable className="font-m500 text-[14px] leading-[21px] text-dink">
                  {nameText(s.text)}
                </Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}
