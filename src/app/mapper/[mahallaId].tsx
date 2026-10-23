import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteStreet,
  fetchMahalla,
  fetchStreets,
  mappingKeys,
  submitStreet,
  type ServiceStreet,
} from '@/api/mapping';
import { MapCanvas } from '@/components/MapCanvas';
import { RecordingFrame, RecordingPulse } from '@/components/recording-hud';
import { Button, Pill, StatBlock } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ModuleGate } from '@/lib/module-gate';
import { useRecorder } from '@/lib/recording/recording-store';
import { fmtAccuracy, fmtDistance, fmtDuration } from '@/lib/format';
import { colors, DEFAULT_CENTER } from '@/theme/tokens';
import { t } from '@/lib/i18n';

type Phase = 'idle' | 'recording' | 'review';

// Best-effort haptics (no-op on web / unsupported devices).
const haptic = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  press: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
};

/** Split metres into a big value + small unit for the recording hero readout. */
function splitDistance(m: number): { value: string; unit: string } {
  return m >= 1000
    ? { value: (m / 1000).toFixed(2), unit: 'km' }
    : { value: String(Math.round(m)), unit: 'm' };
}

/** Average pace (km/h) from distance & elapsed time — a live "how fast" cue. */
function avgSpeedKmh(distanceM: number, durationS: number): string {
  if (durationS < 3 || distanceM <= 0) return '0';
  return ((distanceM / durationS) * 3.6).toFixed(0);
}

function MappingScreen() {
  const { mahallaId } = useLocalSearchParams<{ mahallaId: string }>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const rec = useRecorder();
  const { user } = useAuth();
  // mapping:edit — chizish / ko'cha yuborish / o'chirish. Faqat-ko'rish (mapping:view)
  // chizuvchi xaritani va ko'chalarni KO'RADI, lekin yoza olmaydi.
  const canRecord = !!user?.canRecord;

  const phase: Phase = rec.mahallaId !== mahallaId ? 'idle' :
    rec.status === 'recording' ? 'recording' :
    rec.status === 'finished' && rec.coordinates.length > 0 ? 'review' : 'idle';
  const [nameModal, setNameModal] = useState(false);
  const [streetName, setStreetName] = useState('');
  const [startError, setStartError] = useState<string | null>(null);

  const { data: mahalla } = useQuery({
    queryKey: mappingKeys.mahalla(mahallaId!),
    queryFn: () => fetchMahalla(mahallaId!),
    enabled: !!mahallaId,
  });

  const { data: streets } = useQuery({
    queryKey: mappingKeys.streets(mahallaId!),
    queryFn: () => fetchStreets(mahallaId!),
    enabled: !!mahallaId,
  });

  const suggestedName = useMemo(() => {
    const base = mahalla?.nomi ?? 'Ko‘cha';
    const n = (streets?.length ?? 0) + 1;
    return `${base} ${n}-ko‘cha`;
  }, [mahalla?.nomi, streets?.length]);

  const center = mahalla?.center ?? DEFAULT_CENTER;

  const totalLength = useMemo(
    () => (streets ?? []).reduce((sum, s) => sum + (s.lengthMeters ?? 0), 0),
    [streets],
  );
  const approvedCount = useMemo(
    () => (streets ?? []).filter((s) => s.status === 'approved').length,
    [streets],
  );

  const saveMutation = useMutation({
    mutationFn: () =>
      submitStreet({
        mahallaId: mahallaId!,
        sessionId: rec.sessionId ?? undefined,
        name: streetName.trim() || suggestedName,
        coordinates: rec.toLineString(),
        status: 'submitted',
      }),
    onSuccess: async () => {
      haptic.success();
      await rec.discard();
      await qc.invalidateQueries({ queryKey: mappingKeys.streets(mahallaId!) });
      await qc.invalidateQueries({ queryKey: mappingKeys.mahalla(mahallaId!) });
      await qc.invalidateQueries({ queryKey: ['mapping', 'mahallas'] });
      setStreetName('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteStreet(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: mappingKeys.streets(mahallaId!) });
      await qc.invalidateQueries({ queryKey: mappingKeys.mahalla(mahallaId!) });
      await qc.invalidateQueries({ queryKey: ['mapping', 'mahallas'] });
    },
    onError: () => Alert.alert(t.deleteFailed),
  });

  const confirmDelete = (s: ServiceStreet) => {
    Alert.alert(
      t.deleteStreetTitle,
      `"${s.name}" ${t.deleteStreetMsg}`,
      [
        { text: t.cancel, style: 'cancel' },
        {
          text: t.delete,
          style: 'destructive',
          onPress: () => {
            haptic.tap();
            deleteMutation.mutate(s.id);
          },
        },
      ],
    );
  };

  const openNameModal = () => {
    setStreetName(suggestedName);
    setStartError(null);
    setNameModal(true);
  };

  const beginRecording = async () => {
    setNameModal(false);
    const res = await rec.start(mahallaId!);
    if (!res.ok) {
      setStartError(res.error ?? 'Xatolik');
      return;
    }
    haptic.press();
  };

  const finishRecording = async () => {
    haptic.success();
    await rec.stop();
  };

  const redraw = async () => {
    await rec.discard();
    openNameModal();
  };

  return (
    <View className="flex-1 bg-canvas">
      {/* MAP (fills the screen — map-first) */}
      <View className="absolute inset-0">
        <MapCanvas
          center={center}
          live={rec.coordinates}
          saved={streets ?? []}
          boundary={mahalla?.boundary ?? []}
          follow={phase === 'recording'}
        />
      </View>

      {/* Peripheral "recording" cue — a pulsing red frame while driving. */}
      {phase === 'recording' && <RecordingFrame />}

      {/* TOP overlay: identity + status */}
      <View style={{ paddingTop: insets.top + 8 }} className="px-4">
        <View className="flex-row items-start justify-between">
          <View
            className="max-w-[74%] rounded-card bg-card/95 px-4 py-3"
            style={{ shadowColor: '#0A1F14', shadowOpacity: 0.14, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 }}
          >
            <View className="flex-row items-center">
              <View className="mr-2 h-7 w-7 items-center justify-center rounded-xl bg-primarySoft">
                <Ionicons name="location" size={15} color={colors.primary} />
              </View>
              <Text className="flex-1 text-[17px] font-black text-ink" numberOfLines={1}>
                {mahalla?.nomi ?? '...'}
              </Text>
            </View>
            {mahalla?.tuman ? (
              <Text className="mt-1 text-[12px] font-medium text-muted" numberOfLines={1}>
                {mahalla.tuman}
              </Text>
            ) : null}
            <View className="mt-2 flex-row items-center gap-1.5">
              <Pill label={t.badge} tone="primary" />
              {mahalla && mahalla.streetCount > 0 ? (
                <Pill label={`${mahalla.streetCount} ${t.streetsShort}`} tone="muted" />
              ) : null}
            </View>
          </View>

          <Pressable
            onPress={() => (phase === 'recording' ? undefined : router.back())}
            disabled={phase === 'recording'}
            className={`h-11 w-11 items-center justify-center rounded-full bg-card/95 ${phase === 'recording' ? 'opacity-40' : 'active:opacity-70'}`}
            style={{ shadowColor: '#0A1F14', shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 }}
          >
            <Ionicons name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>

        {/* GPS quality + connectivity chips */}
        <View className="mt-2 flex-row gap-2">
          <GpsChip accuracy={rec.lastAccuracy} weak={rec.weakGps} recording={phase === 'recording'} />
          {phase === 'recording' && !rec.online && (
            <StatusChip icon="cloud-offline" text={t.offline} tone="record" />
          )}
          {rec.syncing && <StatusChip icon="sync" text={t.syncing} tone="primary" />}
        </View>
      </View>

      {/* BOTTOM sheet */}
      <View
        className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-card px-5 pt-4"
        style={{
          paddingBottom: insets.bottom + 16,
          shadowColor: '#0A1F14',
          shadowOpacity: 0.15,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: -8 },
          elevation: 12,
        }}
      >
        {phase === 'idle' && (
          <>
            <View className="mb-3 h-1.5 w-12 self-center rounded-full bg-line" />

            {streets && streets.length > 0 ? (
              <>
                {/* Qisqa yakuniy statistika */}
                <View className="mb-4 flex-row">
                  <StatBlock label={t.mappedStreets} value={String(streets.length)} accent="primary" />
                  <StatBlock label={t.totalLength} value={fmtDistance(totalLength)} />
                  <StatBlock label={t.approved} value={String(approvedCount)} />
                </View>

                {/* Chizilgan ko'chalar ro'yxati + o'chirish */}
                <View className="mb-3 flex-row items-center justify-between">
                  <Text className="text-[12px] font-semibold uppercase tracking-wider text-muted">
                    {t.drawnStreets}
                  </Text>
                  <View className="rounded-pill bg-primarySoft px-2 py-0.5">
                    <Text className="text-[12px] font-extrabold text-primary">{streets.length}</Text>
                  </View>
                </View>
                <ScrollView style={{ maxHeight: 190 }} showsVerticalScrollIndicator={false}>
                  {streets.map((s) => (
                    <StreetRow
                      key={s.id}
                      street={s}
                      canDelete={canRecord}
                      onDelete={() => confirmDelete(s)}
                      deleting={deleteMutation.isPending && deleteMutation.variables === s.id}
                    />
                  ))}
                </ScrollView>
              </>
            ) : (
              /* Bo'sh holat — hali ko'cha chizilmagan */
              <View className="mb-4 items-center py-3">
                <View className="mb-3 h-14 w-14 items-center justify-center rounded-full bg-primarySoft">
                  <Ionicons name="git-branch-outline" size={26} color={colors.primary} />
                </View>
                <Text className="text-[15px] font-bold text-ink">{t.noStreetsYet}</Text>
                <Text className="mt-1 px-6 text-center text-[13px] leading-5 text-muted">
                  {t.noStreetsHint}
                </Text>
              </View>
            )}

            {startError ? (
              <Text className="mb-2 mt-1 text-center text-[13px] text-record">{startError}</Text>
            ) : null}
            <View className="mt-2">
              {canRecord ? (
                <Button label={t.newStreet} onPress={openNameModal} />
              ) : (
                <View className="flex-row items-center justify-center rounded-field border border-line bg-canvas px-4 py-3.5">
                  <Ionicons name="eye-outline" size={16} color={colors.muted} />
                  <Text className="ml-2 text-[13px] font-bold text-muted">{t.viewOnly}</Text>
                </View>
              )}
            </View>
          </>
        )}

        {phase === 'recording' && (
          <>
            {/* Status row: live pulse + elapsed clock */}
            <View className="mb-4 flex-row items-center justify-between">
              <View className="flex-row items-center">
                <RecordingPulse />
                <Text className="ml-2.5 text-[13px] font-extrabold uppercase tracking-[3px] text-record">
                  {t.recording}
                </Text>
              </View>
              <View className="flex-row items-center rounded-pill bg-canvas px-3 py-1">
                <Ionicons name="time-outline" size={14} color={colors.body} />
                <Text className="ml-1.5 text-[15px] font-black text-ink" style={{ fontVariant: ['tabular-nums'] }}>
                  {fmtDuration(rec.durationSeconds)}
                </Text>
              </View>
            </View>

            {/* Hero distance readout */}
            <View className="mb-4 items-center">
              <View className="flex-row items-baseline">
                <Text className="text-[52px] font-black leading-none text-ink" style={{ fontVariant: ['tabular-nums'] }}>
                  {splitDistance(rec.distanceMeters).value}
                </Text>
                <Text className="ml-2 text-[22px] font-extrabold text-muted">
                  {splitDistance(rec.distanceMeters).unit}
                </Text>
              </View>
              <Text className="mt-1 text-[11px] font-bold uppercase tracking-[2px] text-muted">
                {t.distance}
              </Text>
            </View>

            {/* Secondary metrics */}
            <View className="mb-4 flex-row gap-2.5">
              <HudMetric icon="git-commit-outline" value={String(rec.pointCount)} label={t.points} />
              <HudMetric icon="speedometer-outline" value={`${avgSpeedKmh(rec.distanceMeters, rec.durationSeconds)} km/h`} label={t.speedAvg} />
              <HudMetric
                icon="locate"
                value={rec.lastAccuracy != null ? fmtAccuracy(rec.lastAccuracy) : '—'}
                label={t.accuracy}
                tone={rec.weakGps ? 'record' : 'default'}
              />
            </View>

            {/* Finish — large, unmistakable */}
            <Pressable
              onPress={finishRecording}
              className="h-16 flex-row items-center justify-center rounded-field bg-record active:opacity-90"
              style={{ shadowColor: colors.record, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 5 }}
            >
              <Ionicons name="stop-circle" size={24} color={colors.white} />
              <Text className="ml-2 text-[16px] font-black uppercase tracking-wide text-white">
                {t.finishDrawing}
              </Text>
            </Pressable>
          </>
        )}

        {phase === 'review' && (
          <>
            <View className="mb-3 h-1.5 w-12 self-center rounded-full bg-line" />
            {/* Success header */}
            <View className="mb-4 flex-row items-center">
              <View className="mr-2.5 h-9 w-9 items-center justify-center rounded-full bg-primarySoft">
                <Ionicons name="checkmark-done" size={20} color={colors.primary} />
              </View>
              <View className="flex-1">
                <Text className="text-[15px] font-black text-ink">{t.drawingDone}</Text>
                <Text className="text-[12px] text-muted">
                  {fmtDistance(rec.distanceMeters)} · {fmtDuration(rec.durationSeconds)} · {rec.pointCount} {t.points}
                </Text>
              </View>
            </View>
            <Text className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
              {t.streetName}
            </Text>
            <TextInput
              value={streetName}
              onChangeText={setStreetName}
              placeholder={suggestedName}
              placeholderTextColor={colors.muted}
              className="mb-4 h-14 rounded-field border border-line bg-canvas px-4 text-[16px] font-semibold text-ink"
            />
            {saveMutation.isError ? (
              <Text className="mb-2 text-center text-[13px] text-record">{t.saveFailed}</Text>
            ) : null}
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button label={t.redraw} variant="ghost" onPress={redraw} disabled={saveMutation.isPending} />
              </View>
              <View className="flex-[1.4]">
                <Button
                  label={t.saveAndSend}
                  onPress={() => saveMutation.mutate()}
                  loading={saveMutation.isPending}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {/* NAME + START modal */}
      <Modal visible={nameModal} transparent animationType="slide" onRequestClose={() => setNameModal(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <View
            className="rounded-t-3xl bg-card px-5 pt-5"
            style={{ paddingBottom: insets.bottom + 20 }}
          >
            <View className="mb-4 h-1.5 w-12 self-center rounded-full bg-line" />
            <Text className="mb-1 text-[20px] font-black text-ink">{t.newStreet.replace('+ ', '')}</Text>
            <Text className="mb-4 text-[13px] text-muted">{mahalla?.nomi ?? ''}</Text>

            <Text className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
              {t.streetName}
            </Text>
            <TextInput
              value={streetName}
              onChangeText={setStreetName}
              placeholder={suggestedName}
              placeholderTextColor={colors.muted}
              autoFocus
              className="mb-5 h-14 rounded-field border border-line bg-canvas px-4 text-[16px] font-semibold text-ink"
            />
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Button label={t.cancel} variant="ghost" onPress={() => setNameModal(false)} />
              </View>
              <View className="flex-[1.4]">
                <Button label={t.startDrawing} onPress={beginRecording} />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function StreetRow({
  street,
  onDelete,
  deleting,
  canDelete,
}: {
  street: ServiceStreet;
  onDelete: () => void;
  deleting: boolean;
  canDelete: boolean;
}) {
  const approved = street.status === 'approved';
  const dotColor = approved ? colors.primary : colors.amber;
  // O'chirish faqat: mapping:edit bor + ko'cha hali tasdiqlanmagan. Aks holda
  // (tasdiqlangan YOKI faqat-ko'rish) — qulf ikonkasi (read-only).
  const showDelete = canDelete && !approved;
  return (
    <View className="mb-2 flex-row items-center rounded-field border border-line bg-canvas px-3 py-2.5">
      <View style={{ backgroundColor: dotColor }} className="mr-2.5 h-2.5 w-2.5 rounded-full" />
      <View className="flex-1">
        <Text className="text-[14px] font-bold text-ink" numberOfLines={1}>
          {street.name}
        </Text>
        <Text className="text-[12px] text-muted">
          {fmtDistance(street.lengthMeters)}
          {approved ? ` · ${t.approved}` : ''}
        </Text>
      </View>
      {showDelete ? (
        <Pressable
          onPress={onDelete}
          disabled={deleting}
          className={`h-9 w-9 items-center justify-center rounded-full ${deleting ? 'opacity-40' : 'active:bg-recordSoft'}`}
        >
          <Ionicons name="trash-outline" size={18} color={colors.record} />
        </Pressable>
      ) : (
        <View className="h-9 w-9 items-center justify-center">
          <Ionicons name="lock-closed" size={16} color={colors.muted} />
        </View>
      )}
    </View>
  );
}

function HudMetric({
  icon,
  value,
  label,
  tone = 'default',
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  tone?: 'default' | 'record';
}) {
  const valueColor = tone === 'record' ? 'text-record' : 'text-ink';
  const iconColor = tone === 'record' ? colors.record : colors.primary;
  return (
    <View className="flex-1 rounded-field border border-line bg-canvas px-3 py-2.5">
      <View className="flex-row items-center">
        <Ionicons name={icon} size={13} color={iconColor} />
        <Text
          className={`ml-1.5 flex-1 text-[15px] font-black ${valueColor}`}
          numberOfLines={1}
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {value}
        </Text>
      </View>
      <Text className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted" numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function GpsChip({
  accuracy,
  weak,
  recording,
}: {
  accuracy: number | null;
  weak: boolean;
  recording: boolean;
}) {
  if (accuracy == null) {
    return <StatusChip icon="locate" text={t.gpsWaiting} tone="muted" />;
  }
  return (
    <StatusChip
      icon="locate"
      text={`${t.accuracy}: ${fmtAccuracy(accuracy)}`}
      tone={weak ? 'record' : recording ? 'primary' : 'muted'}
    />
  );
}

function StatusChip({
  icon,
  text,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  tone: 'primary' | 'record' | 'muted';
}) {
  const bg = tone === 'record' ? colors.record : tone === 'primary' ? colors.primary : colors.card;
  const fg = tone === 'muted' ? colors.body : colors.white;
  return (
    <View
      className="flex-row items-center self-start rounded-pill px-3 py-1.5"
      style={{ backgroundColor: tone === 'muted' ? 'rgba(255,255,255,0.95)' : bg }}
    >
      <Ionicons name={icon} size={13} color={fg} />
      <Text className="ml-1.5 text-[12px] font-bold" style={{ color: fg }}>
        {text}
      </Text>
    </View>
  );
}

export default function MappingScreenRoute() {
  return (
    <ModuleGate need="map">
      <MappingScreen />
    </ModuleGate>
  );
}
