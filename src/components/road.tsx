// Yo'l ko'rsatish qismlari: masofa/vaqt qatori va keyingi burilish kartasi.
import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Metric, type IconName } from '@/components/drv';
import { clockAfter } from '@/lib/geo';
import { fmtRoadKm, turnKind, type RoadProgress, type TurnKind } from '@/lib/road-route';
import { fmtTrip, type RoadInfo } from '@/lib/use-road-route';
import { useAppearance } from '@/lib/appearance';
import { t } from '@/lib/i18n';
import { drv, drvShadow } from '@/theme/tokens';

/** Masofa, vaqt va yetib borish soati; yo'l hali aniq bo'lmasa — izoh. */
export function RoadMetrics({ road, kmLabel }: { road: RoadInfo; kmLabel?: string }) {
  useAppearance();
  const { meters, minutes } = road;
  const long = minutes != null && minutes >= 60;
  return (
    <>
      <View className="flex-row gap-2.5">
        <Metric center accent value={meters != null ? fmtRoadKm(meters) : '—'} label={kmLabel ?? t.kmLeft} />
        <Metric
          center
          compact={long}
          value={minutes == null ? '—' : long ? fmtTrip(minutes, '\n') : minutes}
          label={long ? t.onTheRoad : t.minutesUnit}
        />
        <Metric center value={minutes != null ? clockAfter(minutes) : '—'} label={t.arriveAt} />
      </View>
      {meters != null && !(road.exact && road.traffic) ? (
        <Text accessibilityLiveRegion="polite" className="mt-2 text-center font-m600 text-[14px] text-ink2">
          {road.exact ? t.noTrafficNote : road.loading ? t.routeLoading : t.estNote}
        </Text>
      ) : null}
    </>
  );
}

const TURN: Record<TurnKind, { icon: IconName; label: string }> = {
  left: { icon: 'return-up-back', get label() { return t.turnLeft; } },
  right: { icon: 'return-up-forward', get label() { return t.turnRight; } },
  uturn: { icon: 'return-down-back', get label() { return t.turnUturn; } },
  roundabout: { icon: 'sync', get label() { return t.turnRoundabout; } },
  straight: { icon: 'arrow-up', get label() { return t.turnStraight; } },
  arrive: { icon: 'flag', get label() { return t.turnArrive; } },
};

export const turnDistance = (m: number): string =>
  m >= 10_000 ? `${Math.round(m / 1000)} km` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;

/** "500 m — Chapga buriling" */
export function TurnCard({ progress }: { progress: RoadProgress }) {
  useAppearance();
  const turn = TURN[turnKind(progress.next.maneuver)];
  const dist = turnDistance(progress.next.meters);
  return (
    <View
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${dist}, ${turn.label}`}
      className="flex-shrink flex-row items-center rounded-dmd bg-dark px-3.5 py-3"
      style={drvShadow.md}
    >
      <Ionicons name={turn.icon} size={40} color={drv.white} />
      <View className="ml-3 flex-shrink">
        <Text className="font-m800 text-[22px] leading-[27px] text-white" numberOfLines={1}>
          {dist}
        </Text>
        <Text className="font-m700 text-[15px] leading-[20px] text-white" numberOfLines={2}>
          {turn.label}
        </Text>
      </View>
    </View>
  );
}
