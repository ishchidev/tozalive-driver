import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { useOfflineQueue } from '@/lib/offline-queue';
import { prettyUzPhone } from '@/lib/phone';
import { fmtPlate, fmtVehicleType } from '@/lib/format';
import { AppBar, DButton, DCard, ListItem, PlateBadge, Sheet } from '@/components/drv';
import { t } from '@/lib/i18n';

export default function DriverProfile() {
  const { user, signOut } = useAuth();
  const { vehicle, profile, locked, clear } = useSelectedVehicle();
  const [confirm, setConfirm] = useState(false);
  const { pending, failedCount, flushNow } = useOfflineQueue();
  const unsent = pending + failedCount;

  const name = profile?.fullName || vehicle?.haydovchi || t.driver;
  const phone = prettyUzPhone(profile?.phone) ?? t.notSet;
  const vehicleLine = vehicle ? fmtVehicleType(vehicle.turi) || fmtPlate(vehicle.plate) : t.noVehicleTitle;
  const version = Constants.expoConfig?.version ?? '';
  const canSwitchMode = !!(user?.canMap && user?.canDrive);

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.profileTitle} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <DCard className="p-[18px]">
          <Text accessibilityRole="header" className="font-m800 text-[26px] leading-[32px] text-[#0E1A13]" numberOfLines={3}>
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
          <ListItem flat last icon="location-outline" title={t.districtRow} sub={vehicle?.tuman ?? t.notSet} />
        </DCard>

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
        {unsent > 0 ? (
          <View accessibilityRole="alert" className="mt-3.5 rounded-dlg border border-[#F0DCB3] bg-warnSoft p-4">
            <Text className="font-m700 text-[15px] leading-[22px] text-[#8A5A0A]">
              {unsent} {t.signOutPendingNote}
            </Text>
          </View>
        ) : null}
        <View className="mt-5">
          <DButton
            label={t.signOutConfirmYes}
            variant="danger"
            size="xl"
            onPress={() => {
              setConfirm(false);
              void signOut();
            }}
          />
          <View className="mt-1.5">
            <DButton label={t.cancel} variant="ghost" size="md" haptic={false} onPress={() => setConfirm(false)} />
          </View>
        </View>
      </Sheet>
    </View>
  );
}
