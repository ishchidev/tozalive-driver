import '../global.css';
import '@/lib/tracking/tracker'; // fon GPS vazifasi (tizim ilovani ekransiz uyg'otishi mumkin)
import React from 'react';
import { Platform, View } from 'react-native';
import { vars } from 'nativewind';
import * as SystemUI from 'expo-system-ui';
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
import { useAppearance } from '@/lib/appearance';
import { useOrientationPolicy } from '@/components/layout';
import { drv, THEME_VARS } from '@/theme/tokens';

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

/** Rejim ranglari shu ildizdan tushadi. Web'da Modal (oyna) ildizdan tashqarida
 *  chiziladi, shuning uchun o'zgaruvchilar hujjatning o'ziga ham qo'yiladi. */
function Theme({ children }: { children: React.ReactNode }) {
  const { scheme } = useAppearance();
  const theme = THEME_VARS[scheme];
  React.useLayoutEffect(() => {
    if (Platform.OS === 'web') {
      const root = document.documentElement;
      for (const [k, v] of Object.entries(theme)) root.style.setProperty(k, v);
      root.style.colorScheme = scheme;
      document.body.style.backgroundColor = drv.bg;
    } else {
      SystemUI.setBackgroundColorAsync(drv.bg).catch(() => {});
    }
  }, [theme, scheme]);
  return <View style={[{ flex: 1, backgroundColor: drv.bg }, vars(theme)]}>{children}</View>;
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
  const { ready, scheme } = useAppearance();
  useOrientationPolicy();
  // Til va rejim diskdan o'qilguncha splash turadi — boshqa tilda "miltillamaydi".
  const fontsReady = (fontsLoaded || !!fontError) && ready;
  React.useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);
  if (!fontsReady) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Theme>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <SessionProviders>
                <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: drv.bg } }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="login" />
                  <Stack.Screen name="register" />
                  <Stack.Screen name="modules" />
                  <Stack.Screen name="settings" />
                  <Stack.Screen name="delete-account" />
                  <Stack.Screen name="mapper/index" />
                  <Stack.Screen name="mapper/[mahallaId]" />
                  {/* Haydovchi moduli — o'z Stack'i + Tabs (driver/_layout.tsx). */}
                  <Stack.Screen name="driver" />
                </Stack>
            </SessionProviders>
          </AuthProvider>
        </QueryClientProvider>
        </Theme>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
