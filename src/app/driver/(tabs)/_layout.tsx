import React from 'react';
import { Tabs } from 'expo-router/tabs';
import { DriverTabBar } from '@/components/drv';
import { useLayout } from '@/components/layout';
import { drv } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

/** Maketdagi pastki tab bar (planshetda — chapda): Bosh sahifa / Tarix / Profil.
 *  backBehavior="firstRoute": Tarix/Profil'da "orqaga" → Bosh sahifa;
 *  Bosh sahifada "orqaga" → ilovadan chiqish (index.tsx BackHandler). */
export default function DriverTabsLayout() {
  useAppearance();
  const { wide } = useLayout();
  return (
    <Tabs
      backBehavior="firstRoute"
      tabBar={(props) => <DriverTabBar {...props} />}
      screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom', sceneStyle: { backgroundColor: drv.bg } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
