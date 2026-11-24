import '../global.css';
import '@/lib/tracking/tracker'; // fon GPS vazifasi (tizim ilovani ekransiz uyg'otishi mumkin)
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Montserrat_500Medium,
  Montserrat_600SemiBold,
  Montserrat_700Bold,
  Montserrat_800ExtraBold,
} from '@expo-google-fonts/montserrat';
import { queryClient } from '@/lib/query-client';
import { AuthProvider, useAuth } from '@/lib/auth';
import { RecordingProvider } from '@/lib/recording/recording-store';
import { SelectedVehicleProvider } from '@/lib/selected-vehicle';
import { OfflineQueueProvider } from '@/lib/offline-queue';

function SessionProviders({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return (
    <RecordingProvider key={user?.id ?? 'signed-out'}>
      <SelectedVehicleProvider>
        <OfflineQueueProvider>{children}</OfflineQueueProvider>
      </SelectedVehicleProvider>
    </RecordingProvider>
  );
}

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // Haydovchi dizayn tizimi shrifti. Yuklanmaguncha splash turadi; xato bo'lsa
  // (masalan oflayn birinchi ishga tushirish) tizim shrifti bilan davom etamiz.
  const [fontsLoaded, fontError] = useFonts({
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Montserrat_800ExtraBold,
  });
  const fontsReady = fontsLoaded || !!fontError;
  React.useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);
  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <SessionProviders>
                <StatusBar style="dark" />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F5F7F5' } }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="login" />
                  <Stack.Screen name="register" />
                  <Stack.Screen name="modules" />
                  <Stack.Screen name="mapper/index" />
                  <Stack.Screen name="mapper/[mahallaId]" />
                  {/* Haydovchi moduli — o'z Stack'i + Tabs (driver/_layout.tsx). */}
                  <Stack.Screen name="driver" />
                </Stack>
            </SessionProviders>
          </AuthProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
