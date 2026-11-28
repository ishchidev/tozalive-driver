import React, { useState, useSyncExternalStore } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useOfflineQueue } from '@/lib/offline-queue';
import { prettyUzPhone } from '@/lib/phone';
import { fmtPlate, fmtVehicle } from '@/lib/format';
import { AppBar, DButton, DCard, ListItem, PlateBadge, Sheet } from '@/components/drv';
import { nameText, t, tf } from '@/lib/i18n';
import { useAppearance } from '@/lib/appearance';
import { getWorkday, subscribeWorkday } from '@/lib/tracking/workday';

export default function DriverProfile() {
  useAppearance();
  const { user, signOut } = useAuth();
  const { vehicle, profile, locked, clear } = useSelectedVehicle();
  const [confirm, setConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Chiqish ish kunini ham tugatadi — haydovchi buni oldindan bilsin.
  const dayOpen = !!useSyncExternalStore(subscribeWorkday, getWorkday, getWorkday).current;
  const { pending, failedCount, flushNow } = useOfflineQueue();
  const unsent = pending + failedCount;

  const name = profile?.fullName || vehicle?.haydovchi || t.driver;
  const phone = prettyUzPhone(profile?.phone) ?? t.notSet;
  const vehicleLine = vehicle ? fmtVehicle(vehicle).join('\n') || fmtPlate(vehicle.plate) : t.noVehicleTitle;
  const version = Constants.expoConfig?.version ?? '';
  const canSwitchMode = !!(user?.canMap && user?.canDrive);

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar maxWidth={680} title={t.profileTitle} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, width: '100%', maxWidth: 680, alignSelf: 'center' }} showsVerticalScrollIndicator={false}>
        <DCard className="p-[18px]">
          <Text accessibilityRole="header" className="font-m800 text-[24px] leading-[30px] text-dink" numberOfLines={3}>
            {name}
          </Text>
          {vehicle ? (
            <View className="mt-3">
              <PlateBadge plate={vehicle.plate} size="lg" />
            </View>
          ) : null}
        </DCard>

        <DCard className="mt-3 overflow-hidden">
          <ListItem flat icon="bus-outline" title={t.vehicleRow} sub={vehicleLine} />
          <ListItem flat icon="call-outline" title={t.phoneRow} sub={phone} />
          <ListItem flat last icon="location-outline" title={t.districtRow} sub={vehicle?.tuman ? nameText(vehicle.tuman) : t.notSet} />
        </DCard>

        <View className="mt-3">
          <ListItem icon="settings-outline" title={t.settingsTitle} sub={t.settingsSub} chevron onPress={() => router.push('/settings')} />
        </View>

        {canSwitchMode ? (
          <View className="mt-3">
            <ListItem
              icon="swap-horizontal"
              title={t.switchMode}
              sub={t.switchModeSub}
              chevron
              onPress={() => router.dismissTo('/modules')}
            />
          </View>
        ) : null}

        {!locked && vehicle ? (
          <View className="mt-3">
            <ListItem
              icon="car-outline"
              title={t.changeVehicle}
              sub={t.changeVehicleSub}
              chevron
              onPress={() => {
                void clear();
                router.navigate('/driver');
              }}
            />
          </View>
        ) : null}

        <View className="mt-4">
          <DButton label={t.signOut} variant="dangerOutline" size="lg" icon="log-out-outline" onPress={() => {
              // Chiqishdan oldin navbatni yuborishga urinamiz (javobni kutmaymiz).
              void flushNow();
              setConfirm(true);
            }} />
        </View>
        <Text className="mt-4 text-center font-m500 text-[14px] text-ink2">
          {t.appVersionRow} {version}
        </Text>
      </ScrollView>

      <Sheet open={confirm} onClose={() => setConfirm(false)} icon="log-out-outline" tone="red" title={t.signOutConfirmTitle}>
        {dayOpen ? (
          <View accessibilityRole="alert" className="mt-3.5 rounded-dlg border border-warnLine bg-warnSoft p-4">
            <Text className="font-m700 text-[14px] leading-[20px] text-warnInk">{t.signOutEndsDay}</Text>
          </View>
        ) : null}
        {unsent > 0 ? (
          <View accessibilityRole="alert" className="mt-3.5 rounded-dlg border border-warnLine bg-warnSoft p-4">
            <Text className="font-m700 text-[14px] leading-[20px] text-warnInk">
              {tf('signOutPending', { n: unsent })}
            </Text>
          </View>
        ) : null}
        <View className="mt-5">
          <DButton
            label={t.signOutConfirmYes}
            variant="danger"
            size="xl"
            loading={leaving}
            onPress={() => {
              // Oyna yuborish tugaguncha ochiq turadi (2–4 soniya): "hech narsa bo'lmadi" deb qayta bosilmasin.
              if (leaving) return;
              setLeaving(true);
              void signOut().finally(() => {
                setLeaving(false);
                setConfirm(false);
              });
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} disabled={leaving} onPress={() => setConfirm(false)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
