// Ish kuni: bitta katta tugma bilan boshlanadi, telefon butun kun GPS bo'ladi.
// Haydovchi bir qarashda ko'radi: ish kuni ochiqmi, joylashuv yozilyaptimi, nima
// qilish kerak. Holat faqat rang bilan emas — rasm va so'z bilan.
import React, { useCallback, useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { fetchActiveShift, shiftKeys } from '@/api/shift';
import { Banner, DButton, DCard, Sheet } from '@/components/drv';
import { TruckLink } from '@/components/truck-link';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { dayLinkState } from '@/lib/tracking/link-state';
import { clearSlept } from '@/lib/tracking/tracker';
import { useTracking } from '@/lib/tracking/use-tracking';
import { getWorkday, workday } from '@/lib/tracking/workday';
import { drv } from '@/theme/tokens';
import { t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';

const hhmm = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

export function useWorkDay(sessionActive: boolean) {
  const track = useTracking();
  const { user } = useAuth();
  const { vehicle } = useSelectedVehicle();
  const [starting, setStarting] = useState(false);
  const [sheet, setSheet] = useState(false);
  const { shift, shiftReady, beginShift, endShift } = track;

  // Ish kuni shu hisobda boshqa telefonda (yoki ilova qayta o'rnatilguncha) ochilganmi.
  const remote = useQuery({
    queryKey: shiftKeys.active(user?.id ?? ''),
    queryFn: fetchActiveShift,
    enabled: !!user?.canDriveEdit && shiftReady && !shift,
    staleTime: 30_000,
    retry: false,
  });

  const start = useCallback(() => {
    setStarting(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    void beginShift().finally(() => setStarting(false));
  }, [beginShift]);

  return {
    track,
    shift,
    starting,
    start,
    sheet,
    sessionActive,
    askEnd: useCallback(() => setSheet(true), []),
    closeSheet: useCallback(() => setSheet(false), []),
    end: useCallback(async () => {
      setSheet(false);
      await endShift();
      void remote.refetch();
    }, [endShift, remote]),
    canStart: shiftReady && !shift && !!vehicle,
    // Shu telefonda tugatilib, hali yuborilmagan kun "boshqa telefonda" deb ko'rinmasin.
    elsewhere:
      !shift && !!remote.data && remote.data.status === 'active' &&
      !getWorkday().ended.some((e) => e.id === remote.data?.id),
  };
}

export type WorkDay = ReturnType<typeof useWorkDay>;

/** Batareya cheklovi ro'yxati; telefon uni ochmasa — ilova sozlamalari. */
async function openBattery() {
  clearSlept();
  try {
    if (Platform.OS === 'android') {
      await Linking.sendIntent('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
      return;
    }
  } catch {
    // Ba'zi telefonlarda bu oyna yo'q.
  }
  await Linking.openSettings().catch(() => undefined);
}

export function WorkDayCard({ day, startInHero }: { day: WorkDay; startInHero: boolean }) {
  useAppearance();
  const { track, shift } = day;
  const notice = track.shiftNotice;

  return (
    <>
      {notice ? (
        <View className="mb-3">
          <Banner
            tone={notice.kind === 'auto' ? 'offline' : 'error'}
            text={
              notice.kind === 'auto' ? t.dayClosedAuto
                : notice.kind === 'refused' ? notice.message ?? t.dayRefused
                  : notice.kind === 'switched' ? t.dayClosedSwitched
                  : t.dayClosedHandover
            }
            action={t.dayOk}
            onAction={() => workday.dismissNotice()}
          />
        </View>
      ) : null}

      {shift ? (
        <DCard className="mb-3 p-3.5">
          <View className="mb-3 flex-row items-center">
            <View
              className="mr-3 h-12 w-12 items-center justify-center rounded-dsm"
              style={{ backgroundColor: drv.accentSoft }}
            >
              <Ionicons name="time" size={26} color={drv.brandInk} />
            </View>
            <View className="flex-1" accessible accessibilityLabel={`${t.dayOnSince} ${hhmm(shift.startedAt)}`}>
              <Text className="font-m600 text-[15px] leading-[20px] text-ink2">{t.dayOnSince}</Text>
              <Text className="font-m800 text-[24px] leading-[29px] text-dink">{hhmm(shift.startedAt)}</Text>
            </View>
            <View style={{ width: 132 }}>
              <DButton label={t.dayEndShort} variant="outline" size="lg" icon="stop" haptic={false} onPress={day.askEnd} />
            </View>
          </View>
          <TruckLink state={dayLinkState(track.ack, track.blocked)} onFix={track.fix} />
          {!shift.synced ? (
            <Text className="mt-2.5 font-m600 text-[14px] leading-[20px]" style={{ color: drv.warnInk }}>
              {t.dayNoNetwork}
            </Text>
          ) : null}
        </DCard>
      ) : day.elsewhere ? (
        <DCard className="mb-3 p-4">
          <Text className="font-m800 text-[18px] leading-[24px] text-dink">{t.dayElsewhere}</Text>
          <Text className="mb-3 mt-1 font-m600 text-[15px] leading-[21px] text-ink2">{t.dayElsewhereSub}</Text>
          <DButton label={t.dayContinueHere} size="lg" icon="phone-portrait" loading={day.starting} onPress={day.start} />
        </DCard>
      ) : day.canStart && !startInHero ? (
        <DCard className="mb-3 p-4">
          <DButton label={t.dayStart} size="xl" icon="play" loading={day.starting} onPress={day.start} />
          <Text className="mt-3 font-m600 text-[14px] leading-[20px] text-ink2">{t.dayConsent}</Text>
        </DCard>
      ) : null}

      {shift && track.sleptMin > 0 ? (
        <View accessibilityRole="alert" className="mb-3 rounded-dmd p-3.5" style={{ backgroundColor: drv.warnSoft }}>
          <View className="mb-1 flex-row items-center">
            <Ionicons name="battery-dead" size={24} color={drv.warnInk} />
            <Text className="ml-2.5 flex-1 font-m800 text-[17px] leading-[22px]" style={{ color: drv.warnInk }}>
              {t.sleptTitle}
            </Text>
          </View>
          <Text className="mb-3 font-m600 text-[15px] leading-[21px]" style={{ color: drv.warnInk }}>
            {tf('sleptText', { n: track.sleptMin })}
          </Text>
          <DButton label={t.sleptOpen} size="lg" icon="settings" onPress={() => void openBattery()} />
          <View className="mt-1.5">
            <DButton label={t.sleptLater} variant="ghost" size="md" haptic={false} onPress={clearSlept} />
          </View>
        </View>
      ) : null}

      <Sheet
        open={day.sheet}
        onClose={day.closeSheet}
        icon={day.sessionActive ? 'alert-circle' : 'stop-circle'}
        tone={day.sessionActive ? 'amber' : 'green'}
        title={t.dayEndTitle}
      >
        <Text className="mt-2 text-center font-m600 text-[16px] leading-[22px] text-ink2">
          {day.sessionActive ? t.dayEndBusy : t.dayEndSub}
        </Text>
        <View className="pt-5">
          {day.sessionActive ? null : (
            <DButton label={t.dayEndYes} size="xl" icon="stop" onPress={() => void day.end()} />
          )}
          <View className="mt-1.5">
            <DButton
              label={t.cancel}
              variant={day.sessionActive ? 'outline' : 'ghost'}
              size={day.sessionActive ? 'lg' : 'md'}
              haptic={false}
              onPress={day.closeSheet}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}
