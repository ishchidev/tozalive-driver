// Dispetcherning ovozli xabari: bitta katta "Eshitish" tugmasi, chiziq va vaqt.
// expo-audio yo'q eski build'da ilova yiqilmaydi — "ilovani yangilang" deydi.
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMediaSource, type MediaScope } from '@/lib/use-media';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

type AudioModule = typeof import('expo-audio');
type Player = ReturnType<AudioModule['createAudioPlayer']>;

let audio: AudioModule | null | undefined;
function audioMod(): AudioModule | null {
  if (audio === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- native modulsiz build'da yiqilmasin
      audio = require('expo-audio') as AudioModule;
      audio.setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => {});
    } catch {
      audio = null;
    }
  }
  return audio;
}

const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function VoiceBubble({
  plate,
  id,
  scope = 'driver',
  durationMs,
  dark,
}: {
  plate: string;
  id: number;
  scope?: MediaScope;
  durationMs: number | null;
  dark?: boolean;
}) {
  useAppearance();
  const { src, failed } = useMediaSource(plate, id, scope);
  const player = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState((durationMs ?? 0) / 1000);
  const [loading, setLoading] = useState(false);
  const mod = audioMod();

  useEffect(() => () => {
    player.current?.remove();
    player.current = null;
  }, []);

  const toggle = () => {
    if (!mod || !src) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    let p = player.current;
    if (!p) {
      setLoading(true);
      p = mod.createAudioPlayer({ uri: src.uri, headers: src.headers });
      p.addListener('playbackStatusUpdate', (s) => {
        setLoading(!s.isLoaded || s.isBuffering);
        setPlaying(s.playing);
        setPos(s.currentTime ?? 0);
        if (s.duration) setDur(s.duration);
        if (s.didJustFinish) {
          setPlaying(false);
          void p?.seekTo(0);
        }
      });
      player.current = p;
    }
    if (p.playing) p.pause();
    else p.play();
  };

  const fg = dark ? drv.white : drv.ink;
  const sub = dark ? 'rgba(255,255,255,0.75)' : drv.ink2;
  if (!mod) {
    return <Text className="font-m600 text-[14px]" style={{ color: sub }}>{t.inboxVoiceUpdate}</Text>;
  }
  if (failed) {
    return <Text className="font-m600 text-[14px]" style={{ color: sub }}>{t.inboxMediaFailed}</Text>;
  }
  const pct = dur > 0 ? Math.min(1, pos / dur) : 0;
  return (
    <View className="flex-row items-center" style={{ minWidth: 220 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? t.inboxPause : t.inboxListen}
        onPress={toggle}
        disabled={!src}
        className="h-14 w-14 items-center justify-center rounded-full active:opacity-80"
        style={{ backgroundColor: drv.accent }}
      >
        {loading && !playing ? (
          <ActivityIndicator color={drv.dark} />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={28} color={drv.dark} style={playing ? null : { marginLeft: 3 }} />
        )}
      </Pressable>
      <View className="ml-3 flex-1">
        <Text className="font-m700 text-[14px]" style={{ color: fg }}>
          {playing ? t.inboxPlaying : t.inboxVoice}
        </Text>
        <View className="mt-1.5 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: dark ? 'rgba(255,255,255,0.25)' : drv.line }}>
          <View className="h-full rounded-full" style={{ width: `${pct * 100}%`, backgroundColor: drv.accent }} />
        </View>
        <Text className="mt-1 font-m600 text-[14px]" style={{ color: sub }}>
          {clock(pos)} / {clock(dur)}
        </Text>
      </View>
    </View>
  );
}
