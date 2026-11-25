import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, BackHandler, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteStreet,
  fetchMahalla,
  fetchStreets,
  mappingKeys,
  submitStreet,
  updateStreet,
  type LatLng,
  type LngLat,
  type ServiceStreet,
} from '@/api/mapping';
import { MapCanvas } from '@/components/MapCanvas';
import { RecordingFrame, RecordingPulse } from '@/components/recording-hud';
import { KeyboardSafeModal } from '@/components/keyboard-safe-modal';
import { Button, StatBlock } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { ModuleGate } from '@/lib/module-gate';
import { useRecorder } from '@/lib/recording/recording-store';
import { fmtAccuracy, fmtDistance, fmtDuration } from '@/lib/format';
import { colors, DEFAULT_CENTER } from '@/theme/tokens';
import { t, tf } from '@/lib/i18n';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import {
  canEditStreet,
  historyPush,
  historyStart,
  historyUndo,
  isSavablePath,
  lineLengthMeters,
  reversePath,
  type EditHistory,
} from '@/lib/street-edit';
import { smoothStreet } from '@/lib/street-smooth';
import { useAppearance } from '@/lib/appearance';
import { useLayout } from '@/components/layout';

type Phase = 'idle' | 'detail' | 'recording' | 'review' | 'edit';

/** Chiziq tahrirlovchisi nima uchun ochilgan. */
type EditorTarget =
  | { kind: 'street'; streetId: string }
  | { kind: 'new'; name: string }
  | { kind: 'review' };

/** Xaritadagi chiziqlar qalinligi sozlamasi — telefonda saqlanadi (har kim
 *  o'ziga qulayini tanlaydi). Yetti bosqich; qiymat — MapCanvas ko'paytuvchisi. */
const LINE_SETTINGS_KEY = 'mapper_line_settings_v2';
const LINE_SCALES = [0.4, 0.6, 0.8, 1, 1.3, 1.6, 2] as const;
const LINE_DEFAULT = 3;
interface LineSettings {
  street: number;
  boundary: number;
}
const LINE_SETTINGS_DEFAULT: LineSettings = { street: LINE_DEFAULT, boundary: LINE_DEFAULT };
const clampLevel = (n: unknown) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < LINE_SCALES.length ? n : LINE_DEFAULT;

type NameModal = { mode: 'new' } | { mode: 'rename'; streetId: string } | null;

// Best-effort haptics (no-op on web / unsupported devices).
const haptic = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  press: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
};

/** Tasdiqlash oynasi — mobil: Alert; web: window.confirm (RN-web Alert tugmasiz). */
function confirmAction(title: string, message: string, ok: string, onOk: () => void, destructive = false) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [
    { text: t.cancel, style: 'cancel' },
    { text: ok, style: destructive ? 'destructive' : 'default', onPress: onOk },
  ]);
}

const STATUS_LABEL: Record<string, string> = {
  get draft() { return t.st_draft; },
  get submitted() { return t.st_submitted; },
  get approved() { return t.st_approved; },
  get rejected() { return t.st_rejected; },
};
const STATUS_COLOR: Record<string, string> = {
  draft: '#9AA7A0',
  get submitted() { return colors.amber; },
  get approved() { return colors.primary; },
  get rejected() { return colors.record; },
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

const toLatLngs = (path: LngLat[]): LatLng[] => path.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
const EMPTY: LatLng[] = [];

function MappingScreen() {
  useAppearance();
  const { width } = useLayout();
  const { mahallaId } = useLocalSearchParams<{ mahallaId: string }>();
  const insets = useSafeAreaInsets();
  // Klaviatura ochilsa pastki panel uning ustiga ko'tariladi (ko'cha nomi ko'rinsin).
  const keyboard = useKeyboardHeight();
  const qc = useQueryClient();
  const rec = useRecorder();
  const { user } = useAuth();
  // mapping:edit — chizish / tahrirlash / o'chirish. Faqat-ko'rish (mapping:view)
  // chizuvchi xaritani va ko'chalarni KO'RADI, lekin yoza olmaydi.
  const canRecord = !!user?.canRecord;

  // GPS titrog'i olingan yozuv: xaritada ko'ringan chiziqning aynan o'zi saqlanadi.
  const recPath = useMemo(
    () => smoothStreet(rec.coordinates.map((c): LngLat => [c.longitude, c.latitude])),
    [rec.coordinates],
  );
  /** Pastki panel balandligi — xarita uning ustidagi bo'sh joyga moslanadi. */
  const [sheetH, setSheetH] = useState(0);

  const recPhase: 'idle' | 'recording' | 'review' = rec.mahallaId !== mahallaId ? 'idle' :
    rec.status === 'recording' ? 'recording' :
    rec.status === 'finished' && rec.coordinates.length > 0 ? 'review' : 'idle';

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [history, setHistory] = useState<EditHistory>(() => historyStart([]));
  const [appendMode, setAppendMode] = useState(false);
  // Yozib olingan chiziq qo'lda tuzatilgan bo'lsa — saqlashda shu ishlatiladi.
  const [reviewPath, setReviewPath] = useState<LngLat[] | null>(null);
  const [nameModal, setNameModal] = useState<NameModal>(null);
  const [streetName, setStreetName] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [startError, setStartError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lines, setLines] = useState<LineSettings>(LINE_SETTINGS_DEFAULT);
  const [linesOpen, setLinesOpen] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(LINE_SETTINGS_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Partial<LineSettings> | null;
        setLines({ street: clampLevel(saved?.street), boundary: clampLevel(saved?.boundary) });
      })
      .catch(() => {});
  }, []);
  const changeLines = (next: LineSettings) => {
    haptic.tap();
    setLines(next);
    AsyncStorage.setItem(LINE_SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
  };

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

  const selected = useMemo(
    () => (selectedId ? streets?.find((s) => s.id === selectedId) ?? null : null),
    [streets, selectedId],
  );

  const phase: Phase =
    recPhase === 'recording' ? 'recording' :
    editor ? 'edit' :
    recPhase === 'review' ? 'review' :
    selected ? 'detail' : 'idle';

  const recording = phase === 'recording';
  const editing = phase === 'edit';
  const dirty = editing && history.past.length > 0;

  const closeEditor = useCallback(() => {
    setEditor(null);
    setAppendMode(false);
    setActionError(null);
  }, []);

  const leaveEditor = useCallback(() => {
    if (!dirty) {
      closeEditor();
      return;
    }
    confirmAction(t.discardChangesTitle, t.discardChangesMsg, t.leave, closeEditor, true);
  }, [dirty, closeEditor]);

  // Android "orqaga": yozish paytida — bloklanadi; tahrirlash / tanlangan ko'cha —
  // avval shu holat yopiladi (ekrandan chiqib ketilmaydi).
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (recording) {
          Alert.alert(t.finishDrawing, t.finishBeforeLeave);
          return true;
        }
        if (editing) {
          leaveEditor();
          return true;
        }
        if (selectedId) {
          setSelectedId(null);
          return true;
        }
        return false;
      });
      return () => sub.remove();
    }, [recording, editing, selectedId, leaveEditor]),
  );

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

  const refreshStreets = useCallback(async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: mappingKeys.streets(mahallaId!) }),
      qc.invalidateQueries({ queryKey: mappingKeys.mahalla(mahallaId!) }),
      qc.invalidateQueries({ queryKey: ['mapping', 'mahallas'] }),
    ]);
  }, [qc, mahallaId]);

  // ── GPS yozuvini saqlash (qoralama yoki ko'rib chiqishga) ─────────────────
  const saveMutation = useMutation({
    mutationFn: (status: 'draft' | 'submitted') =>
      submitStreet({
        mahallaId: mahallaId!,
        sessionId: rec.sessionId ?? undefined,
        name: streetName.trim() || suggestedName,
        coordinates: reviewPath ?? recPath,
        status,
      }),
    onSuccess: async () => {
      haptic.success();
      await rec.discard();
      setReviewPath(null);
      await refreshStreets();
      setStreetName('');
    },
  });

  // ── Mavjud ko'chani o'zgartirish (nom / chiziq / holat) ───────────────────
  const updateMutation = useMutation({
    mutationFn: (v: { id: string; patch: Parameters<typeof updateStreet>[1] }) => updateStreet(v.id, v.patch),
    onSuccess: async () => {
      haptic.success();
      setActionError(null);
      await refreshStreets();
    },
    onError: () => setActionError(t.saveFailed),
  });

  // ── Qo'lda chizilgan yangi ko'cha ─────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: (v: { name: string; coordinates: LngLat[]; status: 'draft' | 'submitted' }) =>
      submitStreet({ mahallaId: mahallaId!, ...v }),
    onSuccess: async (created) => {
      haptic.success();
      closeEditor();
      await refreshStreets();
      setSelectedId(created.id);
    },
    onError: () => setActionError(t.saveFailed),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteStreet(id),
    onSuccess: async () => {
      setSelectedId(null);
      await refreshStreets();
    },
    onError: () => Alert.alert(t.deleteFailed),
  });

  const confirmDelete = (s: ServiceStreet) => {
    confirmAction(t.deleteStreetTitle, tf('deleteStreetAsk', { name: s.name }), t.delete, () => {
      haptic.tap();
      deleteMutation.mutate(s.id);
    }, true);
  };

  // ── Yangi ko'cha: nom → GPS yoki qo'lda ───────────────────────────────────
  const openNewStreet = () => {
    setStreetName(suggestedName);
    setStartError(null);
    setSelectedId(null);
    setNameModal({ mode: 'new' });
  };

  const beginRecording = async () => {
    setNameModal(null);
    setReviewPath(null);
    const res = await rec.start(mahallaId!);
    if (!res.ok) {
      setStartError(res.error ?? 'Xatolik');
      return;
    }
    haptic.press();
  };

  const beginManual = () => {
    setNameModal(null);
    setSelectedId(null);
    setHistory(historyStart([]));
    setAppendMode(true);
    setActionError(null);
    setEditor({ kind: 'new', name: streetName.trim() || suggestedName });
  };

  const finishRecording = async () => {
    const { empty } = await rec.stop();
    if (empty) {
      setStartError(t.noGpsPoints);
      return;
    }
    haptic.success();
  };

  // Yozilgan chiziq o'chadi va uni qaytarib bo'lmaydi — avval so'raymiz.
  const redraw = () => {
    confirmAction(t.redrawTitle, t.redrawMsg, t.redrawOk, () => {
      void rec.discard().then(() => {
        setReviewPath(null);
        openNewStreet();
      });
    }, true);
  };

  // ── Tahrirlovchini ochish ─────────────────────────────────────────────────
  const editStreetLine = (s: ServiceStreet) => {
    setHistory(historyStart(s.coordinates ?? []));
    setAppendMode(false);
    setActionError(null);
    setEditor({ kind: 'street', streetId: s.id });
  };

  const editReviewLine = () => {
    setHistory(historyStart(reviewPath ?? recPath));
    setAppendMode(false);
    setActionError(null);
    setEditor({ kind: 'review' });
  };

  const onEditChange = useCallback((path: LngLat[]) => {
    setHistory((h) => historyPush(h, path));
  }, []);

  const saveEditor = (status: 'draft' | 'submitted' = 'submitted') => {
    if (!editor) return;
    const path = history.path;
    if (!isSavablePath(path)) {
      setActionError(t.needTwoPoints);
      return;
    }
    if (editor.kind === 'review') {
      setReviewPath(path);
      closeEditor();
      return;
    }
    if (editor.kind === 'street') {
      if (!dirty) {
        closeEditor();
        return;
      }
      updateMutation.mutate(
        { id: editor.streetId, patch: { coordinates: path } },
        { onSuccess: () => closeEditor() },
      );
      return;
    }
    createMutation.mutate({ name: editor.name, coordinates: path, status });
  };

  const openRename = (s: ServiceStreet) => {
    setRenameValue(s.name);
    setActionError(null);
    setNameModal({ mode: 'rename', streetId: s.id });
  };

  const saveRename = () => {
    if (nameModal?.mode !== 'rename') return;
    const name = renameValue.trim();
    if (!name) return;
    const id = nameModal.streetId;
    setNameModal(null);
    updateMutation.mutate({ id, patch: { name } });
  };

  // ── Xarita holati ─────────────────────────────────────────────────────────
  const editingStreetId = editor?.kind === 'street' ? editor.streetId : null;
  const mapSaved = useMemo(
    () => (streets ?? []).filter((s) => s.id !== editingStreetId),
    [streets, editingStreetId],
  );
  const mapLive = useMemo(() => {
    if (phase === 'recording') return toLatLngs(recPath);
    if (phase === 'review') return toLatLngs(reviewPath ?? recPath);
    return EMPTY;
  }, [phase, recPath, reviewPath]);
  const mapEdit = useMemo(
    () => (editing ? { path: history.path, append: appendMode } : null),
    [editing, history.path, appendMode],
  );
  // Ko'cha tanlanganda / tahrirlovchi ochilganda xarita o'sha chiziqqa yaqinlashadi.
  const fitKey = editing
    ? `edit:${editor?.kind}:${editingStreetId ?? ''}`
    : selected ? `sel:${selected.id}`
      : phase === 'review' ? `review:${rec.sessionId ?? ''}`
        // Chegara, ko'chalar va panel tayyor bo'lgach (har biri alohida keladi) qayta moslanadi.
        : `all:${mahalla?.boundary?.length ?? 0}:${streets ? 1 : 0}:${sheetH}`;
  // Yuqori qator 44 px; yozish va ko'rib chiqishda ostida GPS belgisi ham bor.
  const padTop = insets.top + (phase === 'recording' || phase === 'review' ? 108 : 68);
  const fitPadding = useMemo(
    () => ({ top: padTop, right: 24, bottom: (editing ? 236 : sheetH || 320) + 20, left: 24 }),
    // Tahrirda panel balandligi xato matni bilan o'zgaradi — xarita qimirlamasin.
    [padTop, sheetH, editing],
  );
  const focus = useMemo(() => {
    if (editing) return history.path.length >= 2 ? history.path : null;
    if (phase === 'review') return reviewPath ?? recPath;
    return selected?.coordinates ?? null;
    // Faqat fitKey o'zgarganda ishlatiladi — har nuqta o'zgarishida qayta moslanmaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);
  const onSavedPress = useCallback(
    (id: string) => {
      if (phase !== 'idle' && phase !== 'detail') return;
      haptic.tap();
      setActionError(null);
      setSelectedId(id);
    },
    [phase],
  );

  const editLength = lineLengthMeters(history.path);
  const busy = updateMutation.isPending || createMutation.isPending;

  return (
    <View className="flex-1 bg-canvas">
      {/* MAP (fills the screen — map-first) */}
      <View className="absolute inset-0">
        <MapCanvas
          center={center}
          live={mapLive}
          saved={mapSaved}
          boundary={mahalla?.boundary ?? []}
          follow={phase === 'recording'}
          onSavedPress={phase === 'idle' || phase === 'detail' ? onSavedPress : undefined}
          selectedId={phase === 'detail' ? selectedId : null}
          edit={mapEdit}
          onEditChange={onEditChange}
          fitKey={fitKey}
          focus={focus}
          lineScale={LINE_SCALES[lines.street]}
          boundaryScale={LINE_SCALES[lines.boundary]}
          fitPadding={fitPadding}
          spotlight
        />
      </View>

      {/* Peripheral "recording" cue — a pulsing red frame while driving. */}
      <Stack.Screen options={{ gestureEnabled: !recording && !editing }} />
      {phase === 'recording' && <RecordingFrame />}

      {/* TOP overlay: identity + status */}
      <View style={{ paddingTop: insets.top + 8 }} className="px-4" pointerEvents="box-none">
        {/* Bitta ixcham qator: xaritaga joy qolsin. Ko'cha soni pastki panelda bor. */}
        <View className="flex-row items-center gap-2" pointerEvents="box-none">
          <View className="flex-1 flex-row" pointerEvents="none">
            <View
              className="h-11 shrink flex-row items-center rounded-pill bg-card/95 pl-3 pr-4"
              style={{ shadowColor: '#0A1F14', shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 }}
            >
              <Ionicons name="location" size={17} color={colors.primary} />
              <View className="ml-2 shrink">
                <Text className="text-[15px] font-black leading-[18px] text-ink" numberOfLines={1}>
                  {mahalla?.nomi ?? '...'}
                </Text>
                {mahalla?.tuman ? (
                  <Text className="text-[11px] font-semibold leading-[14px] text-muted" numberOfLines={1}>
                    {mahalla.tuman}
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

          {/* Chiziqlarni sozlash: bir bosish ochadi, yana bosish yopadi (ochiqligida yashil). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={linesOpen ? t.lineSettingsClose : t.lineSettings}
            accessibilityState={{ expanded: linesOpen }}
            onPress={() => {
              haptic.tap();
              setLinesOpen((v) => !v);
            }}
            className={`h-11 w-11 items-center justify-center rounded-full active:opacity-70 ${
              linesOpen ? 'bg-primary' : 'bg-card/95'
            }`}
            style={{ shadowColor: '#0A1F14', shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 }}
          >
            <Ionicons name="options-outline" size={21} color={linesOpen ? colors.white : colors.ink} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editing || selected ? t.cancel : t.back}
            onPress={() => {
              if (recording) return;
              if (editing) leaveEditor();
              else if (selected) setSelectedId(null);
              else router.back();
            }}
            disabled={recording}
            className={`h-11 w-11 items-center justify-center rounded-full bg-card/95 ${recording ? 'opacity-40' : 'active:opacity-70'}`}
            style={{ shadowColor: '#0A1F14', shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 }}
          >
            <Ionicons name="close" size={22} color={colors.ink} />
          </Pressable>
        </View>

        <View className="items-end" pointerEvents="box-none">
          {linesOpen ? (
            <View
              className="mt-2 w-[268px] rounded-card bg-card px-3.5 pb-2 pt-3"
              style={{ shadowColor: '#0A1F14', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 6 }}
            >
              <Text accessibilityRole="header" className="mb-2.5 text-[16px] font-black text-ink">
                {t.lineSettings}
              </Text>
              <LineStepper
                label={t.lineStreet}
                level={lines.street}
                color="#22E584"
                base={5}
                onChange={(street) => changeLines({ ...lines, street })}
              />
              <LineStepper
                label={t.lineBoundary}
                level={lines.boundary}
                color="#22E0F5"
                base={3}
                onChange={(boundary) => changeLines({ ...lines, boundary })}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.lineReset}
                disabled={lines.street === LINE_DEFAULT && lines.boundary === LINE_DEFAULT}
                onPress={() => changeLines(LINE_SETTINGS_DEFAULT)}
                className={`h-11 flex-row items-center ${
                  lines.street === LINE_DEFAULT && lines.boundary === LINE_DEFAULT ? 'opacity-40' : 'active:opacity-60'
                }`}
              >
                <Ionicons name="refresh" size={17} color={colors.body} />
                <Text className="ml-2 text-[14px] font-bold text-body">{t.lineReset}</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* GPS quality + connectivity chips */}
        {phase === 'recording' || phase === 'review' ? (
          <View className="mt-2 flex-row gap-2" pointerEvents="none">
            <GpsChip accuracy={rec.lastAccuracy} weak={rec.weakGps} recording={phase === 'recording'} />
            {phase === 'recording' && !rec.online && (
              <StatusChip icon="cloud-offline" text={t.offline} tone="record" />
            )}
            {rec.syncing && <StatusChip icon="sync" text={t.syncing} tone="primary" />}
          </View>
        ) : null}
      </View>

      {/* BOTTOM sheet */}
      <View
        onLayout={(e) => setSheetH(Math.round(e.nativeEvent.layout.height))}
        className="absolute bottom-0 rounded-t-3xl bg-card px-5 pt-4"
        style={{
          // Planshetda panel markazda, ekran bo'ylab cho'zilmaydi.
          width: Math.min(width, 680),
          left: Math.max(0, (width - 680) / 2),
          paddingBottom: (keyboard > 0 ? keyboard : insets.bottom) + 16,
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
                  <StatBlock label={t.streetsShort} value={String(streets.length)} accent="primary" />
                  <StatBlock label={t.totalLength} value={fmtDistance(totalLength)} />
                  <StatBlock label={t.approved} value={String(approvedCount)} />
                </View>

                {/* Chizilgan ko'chalar ro'yxati — bosilsa: tanlash / tahrirlash */}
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
                      editable={canEditStreet(user, s)}
                      mine={!!user && s.createdBy === user.id}
                      onPress={() => onSavedPress(s.id)}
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
                <Button label={t.newStreet} onPress={openNewStreet} />
              ) : (
                <View className="flex-row items-center justify-center rounded-field border border-line bg-canvas px-4 py-3.5">
                  <Ionicons name="eye-outline" size={16} color={colors.muted} />
                  <Text className="ml-2 text-[13px] font-bold text-muted">{t.viewOnly}</Text>
                </View>
              )}
            </View>
          </>
        )}

        {phase === 'detail' && selected && (
          <StreetDetail
            street={selected}
            editable={canEditStreet(user, selected)}
            mine={!!user && selected.createdBy === user.id}
            busy={busy || deleteMutation.isPending}
            error={actionError}
            onRename={() => openRename(selected)}
            onEditLine={() => editStreetLine(selected)}
            onSubmit={() => updateMutation.mutate({ id: selected.id, patch: { status: 'submitted' } })}
            onToDraft={() => updateMutation.mutate({ id: selected.id, patch: { status: 'draft' } })}
            onDelete={() => confirmDelete(selected)}
            onClose={() => setSelectedId(null)}
          />
        )}

        {phase === 'edit' && editor && (
          <>
            <View className="mb-2 flex-row items-center">
              <View className="mr-2.5 h-9 w-9 items-center justify-center rounded-full" style={{ backgroundColor: '#FFF6CC' }}>
                <Ionicons name={appendMode ? 'add-circle' : 'create'} size={20} color="#9A7A00" />
              </View>
              <View className="flex-1">
                <Text className="text-[15px] font-black text-ink" numberOfLines={1}>
                  {editor.kind === 'new' ? `${t.editorNewTitle}: ${editor.name}` : t.editorTitle}
                </Text>
                <Text className="text-[12px] font-semibold text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                  {fmtDistance(editLength)} · {history.path.length} {t.pointsShort}
                </Text>
              </View>
            </View>
            <Text className="mb-3 text-[13px] leading-[19px] text-body">
              {appendMode ? t.editorHintAdd : t.editorHintEdit}
            </Text>

            {/* Asboblar */}
            <View className="mb-3 flex-row gap-2">
              <ToolButton
                icon="add-circle-outline"
                label={t.addPoints}
                active={appendMode}
                onPress={() => setAppendMode((v) => !v)}
              />
              <ToolButton
                icon="arrow-undo"
                label={t.undo}
                disabled={history.past.length === 0}
                onPress={() => setHistory((h) => historyUndo(h))}
              />
              <ToolButton
                icon="swap-horizontal"
                label={t.reverse}
                disabled={history.path.length < 2}
                onPress={() => setHistory((h) => historyPush(h, reversePath(h.path)))}
              />
              <ToolButton
                icon="trash-outline"
                label={t.clearLine}
                tone="record"
                disabled={history.path.length === 0}
                onPress={() => {
                  setHistory((h) => historyPush(h, []));
                  setAppendMode(true);
                }}
              />
            </View>

            {actionError ? (
              <Text accessibilityRole="alert" className="mb-2 text-center text-[13px] font-semibold text-record">{actionError}</Text>
            ) : null}

            {editor.kind === 'new' ? (
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <Button label={t.saveDraft} variant="ghost" onPress={() => saveEditor('draft')} disabled={busy} />
                </View>
                <View className="flex-[1.4]">
                  <Button label={t.saveAndSend} onPress={() => saveEditor('submitted')} loading={busy} />
                </View>
              </View>
            ) : (
              <View className="flex-row gap-2.5">
                <View className="flex-1">
                  <Button label={t.cancel} variant="ghost" onPress={leaveEditor} disabled={busy} />
                </View>
                <View className="flex-[1.4]">
                  <Button
                    label={editor.kind === 'review' ? t.editorDone : t.save}
                    onPress={() => saveEditor()}
                    loading={busy}
                  />
                </View>
              </View>
            )}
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
              <HudMetric icon="speedometer-outline" value={avgSpeedKmh(rec.distanceMeters, rec.durationSeconds)} label={`${t.speedAvg}, km/h`} />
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
                  {reviewPath
                    ? `${fmtDistance(lineLengthMeters(reviewPath))} · ${reviewPath.length} ${t.pointsShort}`
                    : `${fmtDistance(rec.distanceMeters)} · ${fmtDuration(rec.durationSeconds)} · ${rec.pointCount} ${t.pointsShort}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.editLine}
                onPress={editReviewLine}
                className="h-11 flex-row items-center rounded-pill border border-line bg-canvas px-3 active:opacity-70"
              >
                <Ionicons name="create-outline" size={16} color={colors.primary} />
                <Text className="ml-1.5 text-[13px] font-extrabold text-primary">{t.editLine}</Text>
              </Pressable>
            </View>
            <Text className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
              {t.streetName}
            </Text>
            <TextInput
              value={streetName}
              onChangeText={setStreetName}
              placeholder={suggestedName}
              placeholderTextColor={colors.muted}
              returnKeyType="done"
              className="mb-4 h-14 rounded-field border border-line bg-canvas px-4 text-[16px] font-semibold text-ink"
            />
            {saveMutation.isError ? (
              <Text className="mb-2 text-center text-[13px] text-record">{t.saveFailed}</Text>
            ) : null}
            <View className="mb-2.5">
              <Button
                label={t.saveAndSend}
                onPress={() => saveMutation.mutate('submitted')}
                loading={saveMutation.isPending && saveMutation.variables === 'submitted'}
                disabled={saveMutation.isPending}
              />
            </View>
            <View className="flex-row gap-2.5">
              <View className="flex-1">
                <Button label={t.redraw} variant="ghost" onPress={redraw} disabled={saveMutation.isPending} />
              </View>
              <View className="flex-1">
                <Button
                  label={t.saveDraft}
                  variant="ghost"
                  onPress={() => saveMutation.mutate('draft')}
                  loading={saveMutation.isPending && saveMutation.variables === 'draft'}
                  disabled={saveMutation.isPending}
                />
              </View>
            </View>
          </>
        )}
      </View>

      {/* NEW STREET: nom + qanday chizish */}
      <KeyboardSafeModal visible={nameModal?.mode === 'new'} onClose={() => setNameModal(null)}>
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
          returnKeyType="done"
          className="mb-5 h-14 rounded-field border border-line bg-canvas px-4 text-[16px] font-semibold text-ink"
        />
        <Text className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-muted">{t.howToDraw}</Text>
        <ModeOption icon="navigate" title={t.drawByGps} hint={t.drawByGpsHint} onPress={beginRecording} primary />
        <ModeOption icon="hand-left-outline" title={t.drawByHand} hint={t.drawByHandHint} onPress={beginManual} />
        <View className="mt-2">
          <Button label={t.cancel} variant="ghost" onPress={() => setNameModal(null)} />
        </View>
      </KeyboardSafeModal>

      {/* RENAME */}
      <KeyboardSafeModal visible={nameModal?.mode === 'rename'} onClose={() => setNameModal(null)}>
        <Text className="mb-4 text-[20px] font-black text-ink">{t.rename}</Text>
        <Text className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
          {t.streetName}
        </Text>
        <TextInput
          value={renameValue}
          onChangeText={setRenameValue}
          autoFocus
          maxLength={160}
          returnKeyType="done"
          onSubmitEditing={saveRename}
          className="mb-5 h-14 rounded-field border border-line bg-canvas px-4 text-[16px] font-semibold text-ink"
        />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t.cancel} variant="ghost" onPress={() => setNameModal(null)} />
          </View>
          <View className="flex-[1.4]">
            <Button label={t.save} onPress={saveRename} disabled={!renameValue.trim()} />
          </View>
        </View>
      </KeyboardSafeModal>
    </View>
  );
}

function StreetRow({
  street,
  editable,
  mine,
  onPress,
}: {
  street: ServiceStreet;
  editable: boolean;
  mine: boolean;
  onPress: () => void;
}) {
  useAppearance();
  const dotColor = STATUS_COLOR[street.status] ?? colors.amber;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${street.name}, ${STATUS_LABEL[street.status] ?? street.status}`}
      onPress={onPress}
      className="mb-2 flex-row items-center rounded-field border border-line bg-canvas px-3 py-2.5 active:opacity-80"
    >
      <View style={{ backgroundColor: dotColor }} className="mr-2.5 h-2.5 w-2.5 rounded-full" />
      <View className="flex-1">
        <Text className="text-[14px] font-bold text-ink" numberOfLines={1}>
          {street.name}
        </Text>
        <Text className="text-[12px] text-muted" numberOfLines={1}>
          {fmtDistance(street.lengthMeters)} · {STATUS_LABEL[street.status] ?? street.status}
          {mine ? ` · ${t.ofMine}` : ''}
        </Text>
      </View>
      <Ionicons name={editable ? 'chevron-forward' : 'lock-closed'} size={editable ? 18 : 15} color={colors.muted} />
    </Pressable>
  );
}

function StreetDetail({
  street,
  editable,
  mine,
  busy,
  error,
  onRename,
  onEditLine,
  onSubmit,
  onToDraft,
  onDelete,
  onClose,
}: {
  street: ServiceStreet;
  editable: boolean;
  mine: boolean;
  busy: boolean;
  error: string | null;
  onRename: () => void;
  onEditLine: () => void;
  onSubmit: () => void;
  onToDraft: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  useAppearance();
  const color = STATUS_COLOR[street.status] ?? colors.amber;
  return (
    <>
      <View className="mb-3 h-1.5 w-12 self-center rounded-full bg-line" />
      <View className="mb-3 flex-row items-start">
        <View className="mr-3 mt-1 h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
        <View className="flex-1">
          <Text className="text-[18px] font-black text-ink" numberOfLines={2}>{street.name}</Text>
          <Text className="mt-0.5 text-[13px] font-semibold text-muted">
            {fmtDistance(street.lengthMeters)} · {(street.coordinates ?? []).length} {t.pointsShort}
            {mine ? ` · ${t.ofMine}` : ''}
          </Text>
        </View>
        <View className="rounded-pill px-2.5 py-1" style={{ backgroundColor: `${color}22` }}>
          <Text className="text-[12px] font-extrabold" style={{ color }}>{STATUS_LABEL[street.status] ?? street.status}</Text>
        </View>
      </View>

      {street.status === 'rejected' && editable ? (
        <View className="mb-3 flex-row items-start rounded-field bg-recordSoft px-3 py-2.5">
          <Ionicons name="alert-circle" size={16} color={colors.record} />
          <Text className="ml-2 flex-1 text-[13px] leading-[18px] text-record">{t.rejectedHint}</Text>
        </View>
      ) : null}

      {editable ? (
        <>
          <View className="mb-2.5 flex-row gap-2.5">
            <ActionTile icon="text" label={t.rename} onPress={onRename} disabled={busy} />
            <ActionTile icon="git-branch-outline" label={t.editLine} onPress={onEditLine} disabled={busy} />
          </View>
          <View className="mb-2.5 flex-row gap-2.5">
            {street.status === 'draft' || street.status === 'rejected' ? (
              <ActionTile icon="send" label={t.sendForReview} onPress={onSubmit} disabled={busy} accent />
            ) : street.status === 'submitted' ? (
              <ActionTile icon="document-outline" label={t.backToDraft} onPress={onToDraft} disabled={busy} />
            ) : null}
            <ActionTile icon="trash-outline" label={t.delete} onPress={onDelete} disabled={busy} danger />
          </View>
        </>
      ) : (
        <View className="mb-3 flex-row items-start rounded-field border border-line bg-canvas px-3 py-3">
          <Ionicons name="lock-closed" size={16} color={colors.muted} />
          <Text className="ml-2 flex-1 text-[13px] leading-[18px] text-body">
            {street.status === 'approved' ? t.lockedApproved : t.lockedForeign}
          </Text>
        </View>
      )}

      {error ? (
        <Text accessibilityRole="alert" className="mb-2 text-center text-[13px] font-semibold text-record">{error}</Text>
      ) : null}
      <Button label={t.back} variant="ghost" onPress={onClose} />
    </>
  );
}

function ActionTile({
  icon,
  label,
  onPress,
  disabled,
  accent,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accent?: boolean;
  danger?: boolean;
}) {
  useAppearance();
  const fg = danger ? colors.record : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={`min-h-[56px] flex-1 flex-row items-center rounded-field border px-3 py-2.5 ${
        danger ? 'border-record/40 bg-recordSoft' : accent ? 'border-primary bg-primarySoft' : 'border-line bg-canvas'
      } ${disabled ? 'opacity-50' : 'active:opacity-80'}`}
    >
      <Ionicons name={icon} size={20} color={fg} />
      <Text className="ml-2 flex-1 text-[14px] font-extrabold" style={{ color: danger ? colors.record : colors.ink }} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Bitta chiziq turi uchun qalinlik: − / + va o'rtada xaritadagi bilan bir xil
 *  qalinlikdagi namuna chiziq (raqam emas — ko'z bilan tanlanadi). */
function LineStepper({
  label,
  level,
  color,
  base,
  onChange,
}: {
  label: string;
  level: number;
  color: string;
  /** Odatdagi (1x) qalinlik, px — MapCanvas'dagi bilan bir xil. */
  base: number;
  onChange: (level: number) => void;
}) {
  useAppearance();
  const px = Math.max(1, Math.round(base * LINE_SCALES[level]));
  const atMin = level <= 0;
  const atMax = level >= LINE_SCALES.length - 1;
  const step = (icon: 'remove' | 'add', off: boolean, to: number, hint: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${hint}`}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => onChange(to)}
      className={`h-11 w-11 items-center justify-center rounded-full border border-line bg-canvas ${
        off ? 'opacity-35' : 'active:opacity-70'
      }`}
    >
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
  return (
    <View className="mb-2.5">
      <Text className="mb-1.5 text-[14px] font-bold text-body">{label}</Text>
      <View className="flex-row items-center">
        {step('remove', atMin, level - 1, t.lineThinner)}
        <View
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 1, max: LINE_SCALES.length, now: level + 1 }}
          className="mx-2.5 h-11 flex-1 items-center justify-center rounded-field bg-[#2B3A33]"
        >
          <View style={{ width: '78%', height: px, borderRadius: px / 2, backgroundColor: color }} />
        </View>
        {step('add', atMax, level + 1, t.lineThicker)}
      </View>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  active,
  disabled,
  tone,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
  tone?: 'record';
}) {
  useAppearance();
  const fg = active ? colors.white : tone === 'record' ? colors.record : colors.ink;
  return (
    <Pressable
      accessibilityRole={active !== undefined ? 'switch' : 'button'}
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, checked: active }}
      disabled={disabled}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      className={`min-h-[60px] flex-1 items-center justify-center rounded-field border px-1 py-2 ${
        active ? 'border-primary bg-primary' : 'border-line bg-canvas'
      } ${disabled ? 'opacity-40' : 'active:opacity-80'}`}
    >
      <Ionicons name={icon} size={20} color={fg} />
      <Text className="mt-1 text-center text-[11px] font-bold" style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function ModeOption({
  icon,
  title,
  hint,
  onPress,
  primary,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  hint: string;
  onPress: () => void;
  primary?: boolean;
}) {
  useAppearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      className={`mb-2.5 min-h-[68px] flex-row items-center rounded-field border px-4 py-3 active:opacity-80 ${
        primary ? 'border-primary bg-primarySoft' : 'border-line bg-canvas'
      }`}
    >
      <View className={`mr-3 h-10 w-10 items-center justify-center rounded-full ${primary ? 'bg-primary' : 'bg-card'}`}>
        <Ionicons name={icon} size={20} color={primary ? colors.white : colors.primary} />
      </View>
      <View className="flex-1">
        <Text className="text-[15px] font-black text-ink">{title}</Text>
        <Text className="mt-0.5 text-[12px] leading-[17px] text-muted">{hint}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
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
  useAppearance();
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
      <Text className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted" numberOfLines={2}>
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
  useAppearance();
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
  useAppearance();
  const bg = tone === 'record' ? colors.record : tone === 'primary' ? colors.primary : colors.card;
  const fg = tone === 'muted' ? colors.body : colors.white;
  return (
    <View
      className="flex-row items-center self-start rounded-pill px-3 py-1.5"
      style={{ backgroundColor: tone === 'muted' ? colors.card : bg }}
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
