// Mashinalar va haydovchilar. Qidiruv va tuman tanlovi to'q yashil sarlavha
// ichida; ro'yxat guruhlarga bo'lingan: avval yangi xabar yozganlar, keyin
// tumanlar. Har bir mashina tanish davlat raqami plitasi bilan.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SectionList, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { adminKeys, fetchManagedVehicles, type ManagedVehicle } from '@/api/admin';
import { HazardBand, PillButton, StateView } from '@/components/drv';
import { Pills, VehicleRow } from '@/components/admin-ui';
import { drv } from '@/theme/tokens';
import { nameText, t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { searchFold, searchMatchesAny } from '@/lib/search-fold';

/** "75 786 laa" va "75/786 LAA" bir xil: faqat harf va raqam. */
const compactPlate = (s: string) => searchFold(s).replace(/[^\p{L}\p{N}]/gu, '');

type Section = { key: string; title: string; data: ManagedVehicle[] };

export default function AdminVehicles() {
  useAppearance();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);
  const [tuman, setTuman] = useState('');
  // Qidiruv ilovada: server lotin/kirillni bir xil ko'rmaydi ("Ҳайдовчи" ≠ "Haydovchi").
  const list = useQuery({ queryKey: adminKeys.vehicles(''), queryFn: () => fetchManagedVehicles(''), refetchInterval: 20_000 });

  const tumans = useMemo(() => {
    const set = new Set<string>();
    for (const v of list.data ?? []) if (v.tuman) set.add(v.tuman);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [list.data]);

  const rows = useMemo(
    () =>
      (list.data ?? []).filter(
        (v) =>
          (!tuman || searchFold(v.tuman ?? '') === searchFold(tuman)) &&
          (!q ||
            searchMatchesAny([v.raqam, v.haydovchi, v.turi, v.tuman], q) ||
            (compactPlate(q).length > 0 && compactPlate(v.raqam).includes(compactPlate(q)))),
      ),
    [list.data, tuman, q],
  );

  // Yangi xabar yozganlar alohida guruhda tepada; qolganlari tuman bo'yicha.
  const sections = useMemo<Section[]>(() => {
    const unread = rows.filter((v) => v.unread > 0);
    const rest = rows.filter((v) => v.unread === 0);
    const byTuman = new Map<string, ManagedVehicle[]>();
    for (const v of rest) {
      const k = v.tuman ?? '';
      byTuman.set(k, [...(byTuman.get(k) ?? []), v]);
    }
    const out: Section[] = [];
    if (unread.length) out.push({ key: '__unread', title: t.adminNewMessages, data: unread });
    for (const [k, data] of [...byTuman.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      out.push({ key: k || '__none', title: k ? nameText(k) : '—', data });
    }
    return out;
  }, [rows]);

  const unreadCount = rows.filter((v) => v.unread > 0).length;
  const summary = list.data
    ? [tf('adminVehicleCount', { n: rows.length }), unreadCount ? tf('adminUnreadCount', { n: unreadCount }) : null].filter(Boolean).join(', ')
    : '';

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <View className="bg-dark px-4 pb-4" style={{ paddingTop: insets.top + 12 }}>
        <View className="w-full self-center" style={{ maxWidth: 728 }}>
          <View className="flex-row items-center">
            <PillButton iconOnly icon="chevron-back" label={t.back} tone="glass" onPress={() => (router.canGoBack() ? router.back() : router.replace('/admin'))} style={{ marginRight: 12 }} />
            <View className="flex-1">
              <Text accessibilityRole="header" className="font-m800 text-[20px] leading-[25px] text-white" numberOfLines={2}>
                {t.adminVehicles}
              </Text>
              {summary ? <Text className="mt-0.5 font-m600 text-[14px] text-white/70">{summary}</Text> : null}
            </View>
          </View>

          <View className="mt-4 min-h-[52px] flex-row items-center rounded-dmd bg-white/10 px-3.5">
            <Ionicons name="search" size={20} color="rgba(255,255,255,0.7)" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t.adminSearch}
              placeholderTextColor="rgba(255,255,255,0.55)"
              accessibilityLabel={t.adminSearch}
              autoCorrect={false}
              className="ml-2 flex-1 py-3 font-m600 text-[16px] text-white"
            />
            {search ? (
              <Ionicons
                name="close-circle"
                size={22}
                color="rgba(255,255,255,0.7)"
                accessibilityRole="button"
                accessibilityLabel={t.cancel}
                onPress={() => setSearch('')}
                style={{ padding: 6 }}
              />
            ) : null}
          </View>
          {tumans.length > 1 ? (
            <View className="mt-3">
              <Pills
                tone="dark"
                value={tuman}
                onChange={setTuman}
                options={[{ value: '', label: t.adminAllTumans }, ...tumans.map((x) => ({ value: x, label: nameText(x) }))]}
              />
            </View>
          ) : null}
        </View>
      </View>
      <HazardBand height={8} />

      {list.isLoading && !list.data ? (
        <ActivityIndicator color={drv.brandInk} style={{ marginTop: 32 }} />
      ) : list.isError && !list.data ? (
        <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} action={t.retry} onAction={() => list.refetch()} />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(v) => v.plate}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 32, width: '100%', maxWidth: 760, alignSelf: 'center' }}
          ListEmptyComponent={
            <View className="mt-10 items-center px-6">
              <Ionicons name="search-outline" size={40} color={drv.ink3} />
              <Text className="mt-3 text-center font-m700 text-[16px] text-dink">{t.adminNoVehicles}</Text>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View className="mb-2 mt-5 flex-row items-baseline justify-between px-1">
              <Text
                accessibilityRole="header"
                className={`font-m800 text-[17px] ${section.key === '__unread' ? 'text-dangerInk' : 'text-dink'}`}
              >
                {section.title}
              </Text>
              <Text className="font-m700 text-[15px] text-ink3">{section.data.length}</Text>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <VehicleRow
              v={item}
              group={{ first: index === 0, last: index === section.data.length - 1 }}
              onPress={() => router.push({ pathname: '/admin/vehicle/[plate]', params: { plate: item.plate } })}
            />
          )}
        />
      )}
    </View>
  );
}
