import React, { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { colors } from '@/theme/tokens';
import { useReducedMotion } from 'react-native-reanimated';
import { useAppearance } from '@/lib/appearance';

// Instrument-grade recording visuals for the mapper HUD. Pure RN Animated API
// (no Reanimated babel plugin needed) so the pulse is reliable in Expo Go.

/** Live "recording" dot with an expanding halo ring — the heartbeat of the HUD. */
export function RecordingPulse({ size = 12, color = colors.record }: { size?: number; color?: string }) {
  useAppearance();
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(t, {
        toValue: 1,
        duration: 1500,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 2.8] }) }],
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

/** A softly pulsing red frame around the whole screen — peripheral cue that the
 *  device is actively recording while the driver is watching the road. */
export function RecordingFrame() {
  useAppearance();
  // "Harakatni kamaytirish" yoqilgan bo'lsa — miltillamaydi, harakatsiz hoshiya (Pulse kabi).
  const reduced = useReducedMotion();
  const [o] = useState(() => new Animated.Value(0.3));
  useEffect(() => {
    if (reduced) {
      o.setValue(0.7);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 0.85, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.3, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [o, reduced]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        borderWidth: 3.5,
        borderColor: colors.record,
        opacity: o,
      }}
    />
  );
}
