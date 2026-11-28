// "Meni bos" urg'usi: asosiy amal tugmasi atrofida to'lqin halqa tarqalib turadi
// va tugma sekin "nafas oladi". Keksa haydovchi keyingi qadam qaysi tugma
// ekanini darhol ko'radi. Telefonda "harakatni kamaytirish" yoqilgan bo'lsa —
// harakatsiz yorqin hoshiya qoladi.
import React, { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { drv } from '@/theme/tokens';
import { useAppearance } from '@/lib/appearance';

const PERIOD_MS = 1600;

export function Pulse({
  children,
  active = true,
  color,
  radius = 16,
  style,
}: {
  children: React.ReactNode;
  /** O'chirilsa — oddiy tugma (masalan yuklanayotganda). */
  active?: boolean;
  /** Halqa rangi; sukut — sariq-yashil urg'u. */
  color?: string;
  /** Tugma burchagi (rounded-dmd = 16). */
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  useAppearance();
  const reduced = useReducedMotion();
  const wave = useSharedValue(0);
  const breath = useSharedValue(0);
  const on = active && !reduced;

  useEffect(() => {
    if (!on) {
      cancelAnimation(wave);
      cancelAnimation(breath);
      wave.value = 0;
      breath.value = 0;
      return;
    }
    wave.value = withRepeat(withTiming(1, { duration: PERIOD_MS, easing: Easing.out(Easing.quad) }), -1, false);
    breath.value = withRepeat(
      withSequence(
        withTiming(1, { duration: PERIOD_MS / 2, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: PERIOD_MS / 2, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(wave);
      cancelAnimation(breath);
    };
  }, [on, wave, breath]);

  const ring = useAnimatedStyle(() => ({
    opacity: 0.75 * (1 - wave.value),
    transform: [{ scaleX: 1 + wave.value * 0.06 }, { scaleY: 1 + wave.value * 0.28 }],
  }));
  const body = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breath.value * 0.025 }],
  }));

  const tint = color ?? drv.accent;
  return (
    <View style={[{ position: 'relative' }, style]}>
      {active ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: -3,
              right: -3,
              top: -3,
              bottom: -3,
              borderRadius: radius + 3,
              borderWidth: 3,
              borderColor: tint,
            },
            on ? ring : { opacity: 0.9 },
          ]}
        />
      ) : null}
      <Animated.View style={on ? body : null}>{children}</Animated.View>
    </View>
  );
}
