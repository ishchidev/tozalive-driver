import React from 'react';
import { Tabs } from 'expo-router/tabs';
import { DriverTabBar } from '@/components/drv';
import { drv } from '@/theme/tokens';

/** Maketdagi pastki tab bar: Bosh sahifa / Tarix / Profil.
 *  backBehavior="firstRoute": Tarix/Profil'da "orqaga" → Bosh sahifa;
 *  Bosh sahifada "orqaga" → ilovadan chiqish (index.tsx BackHandler). */
export default function DriverTabsLayout() {
  return (
    <Tabs
      backBehavior="firstRoute"
      tabBar={(props) => <DriverTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: drv.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
