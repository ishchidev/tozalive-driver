import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useAuth } from '@/lib/auth';
import { useSelectedVehicle } from '@/lib/selected-vehicle';
import { prettyUzPhone } from '@/lib/phone';
import { fmtPlate, fmtVehicleType } from '@/lib/format';
import { AppBar, Chip, DButton, DCard, ListItem, Sheet } from '@/components/drv';
import { drv } from '@/theme/tokens';
import { t } from '@/lib/i18n';

export default function DriverProfile() {
  const { user, signOut } = useAuth();
  const { vehicle, profile, locked, clear } = useSelectedVehicle();
  const [confirm, setConfirm] = useState(false);

  const name = profile?.fullName || vehicle?.haydovchi || t.driver;
  const phone = prettyUzPhone(profile?.phone) ?? t.notSet;
  const vehicleLine = vehicle ? [fmtPlate(vehicle.plate), fmtVehicleType(vehicle.turi)].filter(Boolean).join(' · ') : t.noVehicleTitle;
  const version = Constants.expoConfig?.version ?? '';
  const canSwitchMode = !!(user?.canMap && user?.canDrive);

  return (
    <View className="flex-1 bg-dbg">
      <StatusBar style="light" />
      <AppBar title={t.profileTitle} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
        <DCard className="items-center px-4 pb-5 pt-5">
          <View className="mt-1 h-[76px] w-[76px] items-center justify-center rounded-full bg-accentSoft">
            <Ionicons name="person-outline" size={40} color={drv.brand} />
          </View>
          <Text accessibilityRole="header" className="mt-3 text-center font-m800 text-[19px] leading-[24px] text-[#0E1A13]" numberOfLines={3}>
            {name}
          </Text>
          <View className="mt-2">
            <Chip label={locked ? t.activeDriver : t.driver} tone="green" />
          </View>
        </DCard>

        <DCard className="mt-3 overflow-hidden">
          <ListItem flat icon="bus-outline" title={t.vehicleRow} sub={vehicleLine} />
          <ListItem flat icon="call-outline" title={t.phoneRow} sub={phone} />
          <ListItem flat icon="location-outline" title={t.districtRow} sub={vehicle?.tuman ?? t.notSet} />
          <ListItem flat last icon="time-outline" title={t.appVersionRow} sub={version} />
        </DCard>

        {canSwitchMode ? (
          <View className="mt-3">
            <ListItem
              icon="swap-horizontal"
              iconTone="blue"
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
              iconTone="blue"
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
          <DButton label={t.signOut} variant="dangerOutline" size="lg" icon="log-out-outline" onPress={() => setConfirm(true)} />
        </View>
      </ScrollView>

      <Sheet open={confirm} onClose={() => setConfirm(false)} icon="log-out-outline" tone="red" title={t.signOutConfirmTitle}>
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
