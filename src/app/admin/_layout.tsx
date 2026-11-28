import React from 'react';
import { Stack } from 'expo-router';
import { ModuleGate } from '@/lib/module-gate';
import { drv } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

/**
 * BOSHQARUV moduli (super admin, dispetcher, tuman xodimi):
 *   index            kun holati + bo'limlar
 *   vehicles         mashinalar va haydovchilar (qidiruv, tuman)
 *   vehicle/[plate]  mashina: reja, topshiriqlar, yozishma, topshiriq berish
 *   svod             nazorat hisobotlari (09:00 / 10:00 / 14:00 / 18:00) + ulashish
 * Ruxsat: dispatch:view (backend tuman doirasini o'zi cheklaydi).
 */
export default function AdminLayout() {
  useAppearance();
  return (
    <ModuleGate need="manage">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: drv.bg } }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="vehicles" />
        <Stack.Screen name="vehicle/[plate]" />
        <Stack.Screen name="svod" />
      </Stack>
    </ModuleGate>
  );
}
