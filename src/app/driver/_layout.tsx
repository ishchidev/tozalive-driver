import React from 'react';
import { Stack } from 'expo-router';
import { ModuleGate } from '@/lib/module-gate';
import { TrackingProvider } from '@/lib/tracking/use-tracking';
import { drv } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

// Deep link (masalan /driver/session) to'g'ridan-to'g'ri ochilsa ham ostida
// Tabs (Bosh sahifa) bo'ladi — "orqaga" bosh sahifaga qaytaradi.
export const unstable_settings = {
  anchor: '(tabs)',
};

/**
 * HAYDOVCHI moduli navigatsiyasi:
 *   Stack
 *   ├─ (tabs)            Bosh sahifa / Tarix / Profil (Tabs, backBehavior=firstRoute)
 *   ├─ mahalla/[id]      DRV-03 topshiriq tafsilotlari
 *   ├─ navigate          DRV-04 hududga borish (+ "hududga kirdingiz" sheet)
 *   ├─ session           DRV-06 faol ish + DRV-08/09/10 poligon bosqichlari
 *   ├─ sessions/[id]     DRV-16 xulosa / tarix tafsiloti
 *   ├─ report            DRV-12/13 nosozlik / muammo xabari
 *   ├─ report-chat/[id]  muammo xabari bo'yicha dispetcher bilan yozishma
 *   ├─ schedule          haftalik marshrut
 *   └─ inbox             dispetcher topshiriqlari va xabarlari (matn/rasm/ovoz)
 * RBAC qo'riqchisi bitta joyda — butun modul uchun (deep link ham).
 */
export default function DriverLayout() {
  useAppearance();
  return (
    <ModuleGate need="drive">
      <TrackingProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: drv.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="mahalla/[id]" />
        <Stack.Screen name="navigate" />
        {/* Swipe-back / "Bosh sahifa" tugmasi sessiyani TUGATMAYDI — Home
            "ISHNI DAVOM ETTIRISH" ko'rsatadi. */}
        <Stack.Screen name="session" />
        <Stack.Screen name="sessions/[id]" />
        <Stack.Screen name="report" />
        <Stack.Screen name="report-chat/[id]" />
        <Stack.Screen name="schedule" />
        <Stack.Screen name="inbox" />
      </Stack>
      </TrackingProvider>
    </ModuleGate>
  );
}
