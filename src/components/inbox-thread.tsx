// Yozishma pufakchalari va topshiriq turlari — haydovchi pochtasi (/driver/inbox)
// va boshqaruv moduli (/admin/vehicle/[plate]) uchun umumiy.
import React from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { DriverTask, InboxMessage, TaskKind } from '@/api/inbox';
import { useMediaSource, type MediaScope } from '@/lib/use-media';
import { chatTime } from '@/lib/report-meta';
import { Chip } from '@/components/drv';
import { VoiceBubble } from '@/components/voice-bubble';
import { drv } from '@/theme/tokens';
import { nameText, t, type StringKey } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const TASK_KIND: Record<TaskKind, { label: StringKey; icon: IconName }> = {
  route_change: { label: 'taskKindRoute', icon: 'git-branch-outline' },
  school: { label: 'taskKindSchool', icon: 'school-outline' },
  kindergarten: { label: 'taskKindKindergarten', icon: 'happy-outline' },
  legal_entity: { label: 'taskKindLegal', icon: 'business-outline' },
  request: { label: 'taskKindRequest', icon: 'document-text-outline' },
  other: { label: 'taskKindOther', icon: 'clipboard-outline' },
};

export const TASK_STATUS: Record<DriverTask['status'], { label: StringKey; tone: React.ComponentProps<typeof Chip>['tone'] }> = {
  new: { label: 'taskStatusNew', tone: 'amber' },
  accepted: { label: 'taskStatusAccepted', tone: 'blue' },
  done: { label: 'taskStatusDone', tone: 'green' },
  declined: { label: 'taskStatusDeclined', tone: 'red' },
  cancelled: { label: 'taskStatusCancelled', tone: 'gray' },
};


// ─── Xabar pufakchalari ──────────────────────────────────────────────────────

export function ImageBubble({ plate, id, scope = 'driver', onOpen }: { plate: string; id: number; scope?: MediaScope; onOpen: (src: { uri: string; headers?: Record<string, string> }) => void }) {
  useAppearance();
  const { src, failed } = useMediaSource(plate, id, scope);
  if (failed) return <Text className="font-m600 text-[14px] text-white/80">{t.inboxMediaFailed}</Text>;
  if (!src) {
    return (
      <View className="items-center justify-center rounded-dsm" style={{ width: 240, height: 180, backgroundColor: 'rgba(255,255,255,0.12)' }}>
        <ActivityIndicator color={drv.accent} />
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={t.inboxPhoto} onPress={() => onOpen(src)} className="active:opacity-85">
      <Image source={src} resizeMode="cover" style={{ width: 240, height: 180, borderRadius: 12 }} accessibilityIgnoresInvertColors />
      <View className="absolute bottom-2 right-2 flex-row items-center rounded-pill px-2.5 py-1" style={{ backgroundColor: 'rgba(0,0,0,0.55)' }}>
        <Ionicons name="expand" size={14} color="#fff" />
        <Text className="ml-1 font-m700 text-[12px] text-white">{t.inboxTapToOpen}</Text>
      </View>
    </Pressable>
  );
}

export function MessageRow({
  m,
  plate,
  mine,
  who: whoLabel,
  scope = 'driver',
  status,
  task,
  onOpenImage,
}: {
  m: InboxMessage;
  plate: string;
  mine: boolean;
  /** Boshqaruv modulida: "Haydovchi" / "Siz" yorlig'i. */
  who?: string;
  scope?: MediaScope;
  status?: string;
  task: DriverTask | null;
  onOpenImage: (src: { uri: string; headers?: Record<string, string> }) => void;
}) {
  useAppearance();
  const who = whoLabel ?? (mine ? t.chatMe : m.authorName ? `${t.chatDispatcher}, ${m.authorName}` : t.chatDispatcher);
  return (
    <View className={`mb-4 ${mine ? 'items-end' : 'items-start'}`}>
      <Text className="mb-1 px-1 font-m700 text-[14px]" style={{ color: mine ? drv.brandInk : drv.ink2 }}>
        {who} · {chatTime(m.createdAt)}
      </Text>
      <View
        className="rounded-dmd px-3.5 py-3"
        style={[
          { maxWidth: '88%' },
          mine ? { backgroundColor: drv.surface, borderWidth: 1, borderColor: drv.line } : { backgroundColor: drv.dark },
        ]}
      >
        {m.kind === 'task' ? (
          <View className="flex-row items-center">
            <Ionicons name={TASK_KIND[task?.kind ?? 'other'].icon} size={20} color={mine ? drv.brandInk : drv.accent} />
            <Text className="ml-2 flex-shrink font-m700 text-[15px] leading-[20px]" style={{ color: mine ? drv.ink : drv.white }}>
              {t.inboxTaskMsg}: {nameText(m.body)}
            </Text>
          </View>
        ) : null}
        {m.kind === 'image' ? <ImageBubble plate={plate} id={m.id} scope={scope} onOpen={onOpenImage} /> : null}
        {m.kind === 'audio' ? <VoiceBubble plate={plate} id={m.id} scope={scope} durationMs={m.durationMs} dark={!mine} /> : null}
        {m.kind !== 'task' && m.body ? (
          <Text
            selectable
            className={`font-m500 text-[16px] leading-[23px] ${m.kind === 'text' ? '' : 'mt-2'}`}
            style={{ color: mine ? drv.ink : drv.white }}
          >
            {mine ? m.body : nameText(m.body)}
          </Text>
        ) : null}
      </View>
      {status ? <Text className="mt-1 px-1 font-m700 text-[13px] text-ink3">{status}</Text> : null}
    </View>
  );
}

