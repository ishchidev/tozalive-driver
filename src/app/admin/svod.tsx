// Svod: Telegram nazorat pushlarining hisobot ko'rinishi (09:00 / 10:00 texnika,
// 10:00 MFY, 14:00 va 18:00 sifat, bartaraf etilmagan kamchiliklar).
// GET /schedule/monitor/digest-report.
// Tepada: kun va hisobot turi. Asosiy ko'rsatkich katta, qolgan raqamlar bitta
// jadvalda, tumanlar foizi bilan (bosilsa to'liq matn ochiladi). Pastda doim:
// Excel, PDF va matnni ulashish.
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { SERVICED_TUMANS, adminKeys, fetchDigest, tashkentDate, type DigestKind, type DigestReport } from '@/api/admin';
import { HazardBand, PillButton, StateView } from '@/components/drv';
import { PaintedRoad, Pills } from '@/components/admin-ui';
import { exportPdf, exportXlsx } from '@/lib/report-export';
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

const pctOf = (v: string | number): number | null => {
  const m = String(v).match(/(\d+(?:[.,]\d+)?)\s*%/);
  return m ? Number(m[1].replace(',', '.')) : null;
};
/** Telegram pushidagi rang: 90% dan yuqori yashil, 70% gacha sariq, undan past qizil. */
const pctColor = (p: number) => (p >= 90 ? drv.brandInk : p >= 70 ? drv.warn : drv.danger);

function DayStepper({ shift, date, onShift }: { shift: number; date: string; onShift: (n: number) => void }) {
  useAppearance();
  const btn = 'h-12 w-12 items-center justify-center rounded-full bg-white/10';
  return (
    <View className="flex-row items-center">
      <Pressable accessibilityRole="button" accessibilityLabel={t.svodPrevDay} onPress={() => onShift(shift - 1)} className={`${btn} active:bg-white/20`}>
        <Ionicons name="chevron-back" size={22} color={drv.white} />
      </Pressable>
      <View className="mx-3 flex-1 items-center">
        <Text className="font-m800 text-[17px] text-white">
          {shift === 0 ? t.adminToday : shift === -1 ? t.svodYesterday : date.split('-').reverse().join('.')}
        </Text>
        {shift >= -1 ? <Text className="font-m600 text-[13px] text-white/65">{date.split('-').reverse().join('.')}</Text> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.svodNextDay}
        accessibilityState={{ disabled: shift >= 0 }}
        disabled={shift >= 0}
        onPress={() => onShift(Math.min(0, shift + 1))}
        className={`${btn} ${shift >= 0 ? 'opacity-30' : 'active:bg-white/20'}`}
      >
        <Ionicons name="chevron-forward" size={22} color={drv.white} />
      </Pressable>
    </View>
  );
}

/** Bosiladigan qator: yopiq holda sarlavha (va foiz), ochilganda to'liq matn. */
function Expandable({ title, pct, text, first }: { title: string; pct?: number | null; text: string; first?: boolean }) {
  useAppearance();
  const [open, setOpen] = useState(false);
  return (
    <View className={first ? '' : 'border-t border-dline'}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={pct != null ? `${title}, ${pct}%` : title}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          setOpen((o) => !o);
        }}
        className="min-h-[56px] flex-row items-center px-4 py-3 active:bg-pressed"
      >
        {pct != null ? <View className="mr-3 h-3 w-3 rounded-full" style={{ backgroundColor: pctColor(pct) }} /> : null}
        <Text className="flex-1 font-m800 text-[16px] text-dink">{title}</Text>
        {pct != null ? (
          <Text className="mr-2 font-m800 text-[16px]" style={{ color: pctColor(pct) }}>
            {pct}%
          </Text>
        ) : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={drv.ink3} />
      </Pressable>
      {open ? (
        <Text selectable className="px-4 pb-4 font-m500 text-[14px] leading-[21px] text-dink">
          {nameText(text)}
        </Text>
      ) : null}
    </View>
  );
}

function ReportBody({ r }: { r: DigestReport }) {
  useAppearance();
  // Asosiy ko'rsatkich — birinchi foizli (odatda "Viloyat bo'yicha"), bo'lmasa birinchisi.
  const leadIdx = Math.max(0, r.kpis.findIndex((k) => pctOf(k.value) != null));
  const lead = r.kpis[leadIdx];
  const rest = r.kpis.filter((_, i) => i !== leadIdx);
  const leadPct = lead ? pctOf(lead.value) : null;
  return (
    <>
      {lead ? (
        <View className="mb-5 rounded-dlg bg-dark p-4">
          <Text className="font-m800 text-[44px] leading-[50px] text-white" style={{ letterSpacing: -1 }}>
            {String(lead.value)}
          </Text>
          <Text className="mb-3 font-m600 text-[15px] text-white/80">{nameText(lead.label)}</Text>
          {leadPct != null ? <PaintedRoad value={leadPct / 100} /> : null}
        </View>
      ) : null}

      {rest.length ? (
        <>
          <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[18px] text-dink">
            {t.svodNumbers}
          </Text>
          <View className="mb-5 overflow-hidden rounded-dlg border border-dline bg-surface">
            {rest.map((k, i) => (
              <View key={k.label} className={`min-h-[48px] flex-row items-center px-4 py-2.5 ${i ? 'border-t border-dline' : ''}`}>
                <Text className="flex-1 font-m600 text-[15px] leading-[20px] text-ink2">{nameText(k.label)}</Text>
                <Text className="ml-3 font-m800 text-[17px] text-dink" style={{ fontVariant: ['tabular-nums'] }}>
                  {String(k.value)}
                </Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {r.sections.length ? (
        <>
          <Text accessibilityRole="header" className="mb-2.5 font-m800 text-[18px] text-dink">
            {t.svodByTuman}
          </Text>
          <View className="mb-5 overflow-hidden rounded-dlg border border-dline bg-surface">
            {r.sections.map((s, i) => (
              <Expandable key={s.tuman} first={i === 0} title={nameText(s.tuman)} pct={pctOf(s.text)} text={s.text} />
            ))}
          </View>
        </>
      ) : null}

      {r.summary ? (
        <View className="overflow-hidden rounded-dlg border border-dline bg-surface">
          <Expandable first title={t.svodFullText} text={r.summary} />
        </View>
      ) : null}
    </>
  );
}

function ExportButton({ icon, label, busy, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; busy: boolean; onPress: () => void }) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={onPress}
      className="min-h-[52px] flex-1 flex-row items-center justify-center rounded-dmd border-[1.5px] border-dlineStrong bg-surface px-2 active:bg-pressed"
    >
      {busy ? <ActivityIndicator color={drv.brandInk} /> : <Ionicons name={icon} size={20} color={drv.brandInk} />}
      <Text className="ml-1.5 font-m800 text-[15px] text-dink">{label}</Text>
    </Pressable>
  );
}

export default function AdminSvod() {
  useAppearance();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<DigestKind>('quality_1800');
  const [shift, setShift] = useState(-1);
  const [tuman, setTuman] = useState('');
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState(false);
  const date = tashkentDate(shift);
  const report = useQuery({
    queryKey: adminKeys.digest(kind, date, tuman),
    queryFn: () => fetchDigest(kind, date, tuman || undefined),
    retry: 1,
  });
  const r = report.data;
  const fullText = r ? [r.summary, ...r.sections.map((s) => s.text)].filter(Boolean).join('\n\n') : '';
  const errMsg = (report.error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;

  const run = async (what: 'xlsx' | 'pdf') => {
    if (!r || busy) return;
    setBusy(what);
    setExportError(false);
    try {
      await (what === 'xlsx' ? exportXlsx(r, tuman) : exportPdf(r, tuman));
    } catch {
      setExportError(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <View className="bg-dark px-4 pb-4" style={{ paddingTop: insets.top + 12 }}>
        <View className="w-full self-center" style={{ maxWidth: 728 }}>
          <View className="flex-row items-center">
            <PillButton iconOnly icon="chevron-back" label={t.back} tone="glass" onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))} style={{ marginRight: 12 }} />
            <Text accessibilityRole="header" className="flex-1 font-m800 text-[20px] leading-[25px] text-white" numberOfLines={2}>
              {t.adminSvod}
            </Text>
          </View>
          <View className="mt-4">
            <DayStepper shift={shift} date={date} onShift={setShift} />
          </View>
          <View className="mt-4">
            <Pills tone="dark" value={kind} onChange={setKind} options={reportKinds.map((k) => ({ value: k.value, label: k.label() }))} />
          </View>
        </View>
      </View>
      <HazardBand height={8} />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <View className="mb-4">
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
          <ReportBody r={r} />
        )}
      </ScrollView>

      {r ? (
        <View className="border-t border-dline bg-surface px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <View className="w-full self-center" style={{ maxWidth: 728 }}>
            {exportError ? <Text className="mb-2 font-m700 text-[14px] text-dangerInk">{t.svodExportFailed}</Text> : null}
            <View className="flex-row gap-2">
              <ExportButton icon="grid-outline" label={t.svodExcel} busy={busy === 'xlsx'} onPress={() => void run('xlsx')} />
              <ExportButton icon="document-outline" label={t.svodPdf} busy={busy === 'pdf'} onPress={() => void run('pdf')} />
              <ExportButton
                icon="share-social-outline"
                label={t.svodShare}
                busy={false}
                onPress={() => void Share.share({ message: fullText, title: r.title }).catch(() => {})}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
