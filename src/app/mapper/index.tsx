import { searchMatches } from '@/lib/search-fold';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createMahalla, fetchMahallas, mappingKeys, type Mahalla } from '@/api/mapping';
import { Button, Card } from '@/components/ui';
import { KeyboardSafeModal } from '@/components/keyboard-safe-modal';
import { Toggle } from '@/components/toggle';
import { usePullRefresh } from '@/lib/use-pull-refresh';
import { quickPosition } from '@/lib/quick-position';
import { ModuleGate } from '@/lib/module-gate';
import { useAuth } from '@/lib/auth';
import { colors } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { useLayout } from '@/components/layout';

function StatCard({
  icon,
  value,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
}) {
  useAppearance();
  return (
    <Card className="flex-1 flex-row items-center">
      <View className="mr-2.5 h-10 w-10 items-center justify-center rounded-2xl bg-primarySoft">
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <View className="flex-1">
        <Text className="text-[22px] font-black leading-7 text-ink">{value}</Text>
        <Text className="text-[13px] font-semibold uppercase tracking-wide text-muted" numberOfLines={2}>
          {label}
        </Text>
      </View>
    </Card>
  );
}

function TumanChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className={`h-12 items-center justify-center rounded-pill border px-4 active:opacity-80 ${
        active ? 'border-primary bg-primary' : 'border-line bg-card'
      }`}
    >
      <Text
        className={`text-[14px] font-bold ${active ? 'text-white' : 'text-body'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function MahallaRow({ item, onPress }: { item: Mahalla; onPress: () => void }) {
  useAppearance();
  const has = item.streetCount > 0;
  return (
    <Pressable
      onPress={onPress}
      className="mb-2.5 flex-row items-center rounded-card border border-line bg-card p-3.5 active:opacity-90"
      style={{ shadowColor: '#0A1F14', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 }}
    >
      <View
        className={`mr-3 h-12 w-12 items-center justify-center rounded-2xl ${has ? 'bg-primary' : 'bg-primarySoft'}`}
      >
        <Ionicons name="location" size={20} color={has ? colors.white : colors.primary} />
      </View>
      <View className="flex-1">
        <Text className="text-[15px] font-bold text-ink" numberOfLines={1}>
          {item.nomi}
        </Text>
        <View className="mt-1 flex-row items-center">
          {item.tuman ? (
            <View className="mr-2 rounded-pill border border-line bg-canvas px-2 py-0.5">
              <Text className="text-[13px] font-semibold text-body">{item.tuman}</Text>
            </View>
          ) : null}
          <Text className="text-[13px] text-muted">
            {item.streetCount} {t.streetsUnit}
          </Text>
        </View>
      </View>
      {has ? (
        <View className="mr-1.5 h-7 min-w-[28px] items-center justify-center rounded-pill bg-primarySoft px-2">
          <Text className="text-[14px] font-extrabold text-primaryInk">{item.streetCount}</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

function MapperHomeScreen() {
  useAppearance();
  const { width } = useLayout();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const canRecord = !!user?.canRecord; // mapping:edit — yangi mahalla qo'shish
  const [search, setSearch] = useState('');
  const [tuman, setTuman] = useState<string | null>(null);

  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newTuman, setNewTuman] = useState('');
  const [useLoc, setUseLoc] = useState(true);
  const [locating, setLocating] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: mappingKeys.mahallas(undefined, undefined),
    queryFn: () => fetchMahallas(),
  });
  // Spinner faqat qo'lda tortilganda (fondagi so'rovlarda kontent surilmasin).
  const pull = usePullRefresh(refetch);

  const addMutation = useMutation({
    mutationFn: async () => {
      let lat: number | undefined;
      let lng: number | undefined;
      if (useLoc) {
        setLocating(true);
        try {
          // Ixtiyoriy: ko'pi bilan ~8 s; GPS o'chiq bo'lsa ham mahalla qo'shiladi.
          const pos = await quickPosition();
          lat = pos?.lat;
          lng = pos?.lng;
        } finally {
          setLocating(false);
        }
      }
      return createMahalla({
        nomi: newName.trim(),
        tuman: newTuman.trim() || undefined,
        lat,
        lng,
      });
    },
    onSuccess: async (created) => {
      await qc.invalidateQueries({ queryKey: ['mapping', 'mahallas'] });
      setAddOpen(false);
      setNewName('');
      setNewTuman('');
      setAddError(null);
      router.push(`/mapper/${created.id}`);
    },
    onError: () => setAddError(t.addMahallaFailed),
  });

  const askSignOut = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(t.signOutConfirmTitle)) void signOut();
      return;
    }
    Alert.alert(t.signOutConfirmTitle, undefined, [
      { text: t.cancel, style: 'cancel' },
      { text: t.signOutConfirmYes, style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const openAdd = () => {
    setNewName('');
    setNewTuman('');
    setUseLoc(true);
    setAddError(null);
    setAddOpen(true);
  };

  // Serviced tumans present in the data (backend already limits to the 7), with
  // a mahalla count each — powers the district filter chips.
  const tumans = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of data ?? []) {
      if (!m.tuman) continue;
      counts.set(m.tuman, (counts.get(m.tuman) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [data]);

  const filtered = useMemo(() => {
    let list = data ?? [];
    if (tuman) list = list.filter((m) => m.tuman === tuman);
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) => searchMatches(m.nomi, q) || searchMatches(m.tuman ?? '', q),
      );
    }
    return list;
  }, [data, search, tuman]);

  const totalStreets = useMemo(
    () => (data ?? []).reduce((sum, m) => sum + (m.streetCount ?? 0), 0),
    [data],
  );

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: insets.top + 12 }}>
      <View className="w-full self-center px-5" style={{ maxWidth: 760 }}>
        <View className="flex-row items-center">
          {/* Faqat xaritalovchi roli bo'lsa orqada ekran yo'q — "orqaga" o'rnida
              tizimdan chiqish turadi (boshqa joyda chiqish tugmasi yo'q). */}
          {router.canGoBack() ? (
            <Pressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel={t.back}
              className="mr-2 h-12 w-12 justify-center active:opacity-60"
            >
              <Ionicons name="chevron-back" size={26} color={colors.ink} />
            </Pressable>
          ) : (
            <Pressable
              onPress={askSignOut}
              accessibilityRole="button"
              accessibilityLabel={t.signOut}
              className="mr-2 h-12 w-12 items-center justify-center rounded-pill border border-line bg-card active:opacity-60"
            >
              <Ionicons name="log-out-outline" size={22} color={colors.ink} />
            </Pressable>
          )}
          <View className="flex-1">
            <Text
              className="text-[13px] font-extrabold uppercase tracking-[2px] text-primaryInk"
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {t.appName}
            </Text>
            <Text className="text-[22px] font-black tracking-tight text-ink" numberOfLines={1} adjustsFontSizeToFit>{t.mapping}</Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel={t.settingsTitle}
            className="mr-2 h-12 w-12 items-center justify-center rounded-pill border border-line bg-card active:opacity-60"
          >
            <Ionicons name="settings-outline" size={22} color={colors.ink} />
          </Pressable>
          {/* Mahalla qo'shish = yozish (mapping:edit). Faqat-ko'rish yashiradi. */}
          {canRecord ? (
            <Pressable
              onPress={openAdd}
              accessibilityRole="button"
              accessibilityLabel={t.addMahalla}
              className={`h-12 flex-row items-center justify-center rounded-pill bg-primary active:opacity-90 ${width >= 420 ? 'px-4' : 'w-12'}`}
            >
              <Ionicons name="add" size={width >= 420 ? 18 : 24} color={colors.white} />
              {/* Tor ekranda sarlavha siqilib qolmasin — faqat belgi. */}
              {width >= 420 ? <Text className="ml-1 text-[14px] font-extrabold text-white">{t.addMahalla}</Text> : null}
            </Pressable>
          ) : (
            <View className="h-11 flex-row items-center rounded-pill border border-line bg-card px-3">
              <Ionicons name="eye-outline" size={15} color={colors.muted} />
              <Text className="ml-1 text-[13px] font-bold text-muted">{t.viewOnly}</Text>
            </View>
          )}
        </View>

        <View className="mt-4 flex-row gap-3">
          <StatCard icon="map" value={String((data ?? []).length)} label={t.assignedAreas} />
          <StatCard icon="git-branch" value={String(totalStreets)} label={t.streetsRow} />
        </View>

        <View className="mt-4 mb-2 flex-row items-center rounded-field border border-line bg-card px-3">
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t.searchMahalla}
            placeholderTextColor={colors.muted}
            className="ml-2 h-12 flex-1 text-[14px] text-ink"
          />
        </View>

        {/* Serviced-tuman filter chips (7 xizmat tumani) */}
        {tumans.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            className="-mx-5 mb-1"
            contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
          >
            <TumanChip
              label={t.allTumans}
              active={tuman === null}
              onPress={() => setTuman(null)}
            />
            {tumans.map((tm) => (
              <TumanChip
                key={tm.name}
                label={`${tm.name} (${tm.count})`}
                active={tuman === tm.name}
                onPress={() => setTuman(tm.name)}
              />
            ))}
          </ScrollView>
        )}
      </View>

      {isLoading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : isError ? (
        <View className="flex-1 items-center justify-center px-8">
          <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-recordSoft">
            <Ionicons name="cloud-offline-outline" size={28} color={colors.record} />
          </View>
          <Text className="text-center text-[14px] font-bold text-ink">{t.loadFailed}</Text>
          <Text className="mt-1 text-center text-[14px] leading-5 text-muted">{t.loadFailedHint}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => refetch()}
            className="mt-5 min-h-[52px] flex-row items-center rounded-field bg-primary px-5 py-3 active:opacity-90"
          >
            <Ionicons name="refresh" size={16} color={colors.white} />
            <Text className="ml-1.5 font-bold text-white">{t.retry}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 760, alignSelf: 'center' }}
          refreshing={pull.refreshing}
          onRefresh={pull.onRefresh}
          ListHeaderComponent={
            <Text className="mb-3 text-[14px] font-bold uppercase tracking-wider text-muted">
              {t.selectMahalla}
            </Text>
          }
          ListEmptyComponent={
            <View className="mt-16 items-center px-8">
              <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-primarySoft">
                <Ionicons name="search" size={28} color={colors.primary} />
              </View>
              <Text className="text-[14px] font-bold text-ink">{t.noMahallas}</Text>
              <Text className="mt-1 text-center text-[14px] leading-5 text-muted">
                {t.noMahallasHint}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <MahallaRow item={item} onPress={() => router.push(`/mapper/${item.id}`)} />
          )}
        />
      )}

      <KeyboardSafeModal visible={addOpen} onClose={() => setAddOpen(false)}>
            {/* Header */}
            <View className="mb-5 flex-row items-center">
              <View className="mr-3 h-12 w-12 items-center justify-center rounded-2xl bg-primarySoft">
                <Ionicons name="add" size={24} color={colors.primary} />
              </View>
              <View className="flex-1">
                <Text className="text-[18px] font-black text-ink">{t.newMahalla}</Text>
                <Text className="mt-0.5 text-[13px] text-muted">{t.newMahallaSub}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.close}
                onPress={() => setAddOpen(false)}
                className="h-12 w-12 items-center justify-center rounded-full bg-canvas active:opacity-70"
              >
                <Ionicons name="close" size={20} color={colors.ink} />
              </Pressable>
            </View>

            {/* Name */}
            <Text className="mb-1.5 text-[13px] font-semibold uppercase tracking-wider text-muted">
              {t.mahallaNameLabel}
            </Text>
            <View className="mb-3 h-14 flex-row items-center rounded-field border border-line bg-canvas px-3.5">
              <Ionicons name="location-outline" size={19} color={colors.muted} />
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder={t.mahallaNamePlaceholder}
                placeholderTextColor={colors.muted}
                autoFocus
                returnKeyType="next"
                className="ml-2.5 h-full flex-1 text-[15px] font-semibold text-ink"
              />
            </View>

            {/* Tuman */}
            <Text className="mb-1.5 text-[13px] font-semibold uppercase tracking-wider text-muted">
              {t.tumanLabel}
            </Text>
            <View className="mb-4 h-14 flex-row items-center rounded-field border border-line bg-canvas px-3.5">
              <Ionicons name="map-outline" size={19} color={colors.muted} />
              <TextInput
                value={newTuman}
                onChangeText={setNewTuman}
                placeholder={t.tumanPlaceholder}
                placeholderTextColor={colors.muted}
                className="ml-2.5 h-full flex-1 text-[15px] text-ink"
              />
            </View>

            {/* GPS location toggle */}
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel={t.useCurrentLocation}
              accessibilityState={{ checked: useLoc, disabled: locating }}
              disabled={locating}
              onPress={() => setUseLoc((v) => !v)}
              className="mb-5 flex-row items-center rounded-field border border-line bg-canvas px-3.5 py-3 active:opacity-80"
            >
              <View className="mr-3 h-9 w-9 items-center justify-center rounded-xl bg-primarySoft">
                <Ionicons name="navigate" size={17} color={colors.primary} />
              </View>
              <View className="flex-1 pr-2">
                <Text className="text-[14px] font-bold text-ink">{t.useCurrentLocation}</Text>
                <Text className="mt-0.5 text-[13px] leading-4 text-muted">
                  {locating ? t.gettingLocation : t.locationHelper}
                </Text>
              </View>
              {locating ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <Toggle value={useLoc} on={colors.primary} off={colors.muted} />
              )}
            </Pressable>

            {addError ? (
              <View className="mb-3 flex-row items-center rounded-field bg-recordSoft px-3 py-2.5">
                <Ionicons name="alert-circle" size={16} color={colors.record} />
                <Text className="ml-2 flex-1 text-[14px] font-medium text-recordInk">{addError}</Text>
              </View>
            ) : null}

            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button label={t.cancel} variant="ghost" onPress={() => setAddOpen(false)} disabled={addMutation.isPending} />
              </View>
              <View className="flex-[1.4]">
                <Button
                  label={t.add}
                  onPress={() => addMutation.mutate()}
                  loading={addMutation.isPending}
                  disabled={newName.trim().length < 1}
                />
              </View>
            </View>
      </KeyboardSafeModal>
    </View>
  );
}

export default function MapperHome() {
  return (
    <ModuleGate need="map">
      <MapperHomeScreen />
    </ModuleGate>
  );
}
