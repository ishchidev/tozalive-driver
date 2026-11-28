// Mashinalar va haydovchilar: qidiruv (raqam yoki ism), tuman bo'yicha filtr.
// Yangi xabar yozganlar tepada. Bosilsa — mashina sahifasi.
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { adminKeys, fetchManagedVehicles } from '@/api/admin';
import { AppBar, StateView } from '@/components/drv';
import { Pills, VehicleRow } from '@/components/admin-ui';
import { drv } from '@/theme/tokens';
import { nameText, t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { searchFold } from '@/lib/search-fold';

export default function AdminVehicles() {
  useAppearance();
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);
  const [tuman, setTuman] = useState('');
  const list = useQuery({ queryKey: adminKeys.vehicles(q), queryFn: () => fetchManagedVehicles(q), refetchInterval: 20_000 });

  const tumans = useMemo(() => {
    const set = new Set<string>();
    for (const v of list.data ?? []) if (v.tuman) set.add(v.tuman);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [list.data]);
  const rows = useMemo(
    () => (list.data ?? []).filter((v) => !tuman || searchFold(v.tuman ?? '') === searchFold(tuman)),
    [list.data, tuman],
  );

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.adminVehicles} sub={list.data ? `${rows.length}` : undefined} onBack={() => router.back()} />
      <View className="w-full self-center px-4 pt-3" style={{ maxWidth: 760 }}>
        <View className="mb-2.5 min-h-[52px] flex-row items-center rounded-dmd border-[1.5px] border-dline bg-surface px-3.5">
          <Ionicons name="search" size={20} color={drv.ink3} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.adminSearch}
            placeholderTextColor={drv.ink3}
            accessibilityLabel={t.adminSearch}
            autoCorrect={false}
            className="ml-2 flex-1 py-3 font-m600 text-[16px] text-dink"
          />
        </View>
        {tumans.length > 1 ? (
          <View className="mb-2.5">
            <Pills
              value={tuman}
              onChange={setTuman}
              options={[{ value: '', label: t.adminAllTumans }, ...tumans.map((x) => ({ value: x, label: nameText(x) }))]}
            />
          </View>
        ) : null}
      </View>
      {list.isLoading && !list.data ? (
        <ActivityIndicator color={drv.brandInk} style={{ marginTop: 24 }} />
      ) : list.isError && !list.data ? (
        <StateView icon="cloud-offline-outline" tone="red" title={t.loadFailed} action={t.retry} onAction={() => list.refetch()} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(v) => v.plate}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' }}
          ListEmptyComponent={<Text className="mt-6 text-center font-m600 text-[15px] text-ink2">{t.adminNoVehicles}</Text>}
          renderItem={({ item }) => (
            <VehicleRow v={item} onPress={() => router.push({ pathname: '/admin/vehicle/[plate]', params: { plate: item.plate } })} />
          )}
        />
      )}
    </View>
  );
}
