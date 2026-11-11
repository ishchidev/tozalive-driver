import React, { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';

const W = 52;
const H = 30;
const PAD = 3;
const KNOB = H - PAD * 2;

/**
 * Yoqish/o'chirish belgisi (faqat ko'rinish — bosish butun qatorda).
 * Tizim `Switch` o'rniga: iOS 26'da uning o'lchami o'zgargan va kartadan
 * chiqib, cho'zilgan holda ko'rinardi; bu esa har ikki platformada bir xil.
 * Animated.View className qabul qilmaydi — uslublar inline.
 */
export function Toggle({ value, on, off }: { value: boolean; on: string; off: string }) {
  const [anim] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(anim, {
      toValue: value ? 1 : 0,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [anim, value]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        width: W,
        height: H,
        borderRadius: H / 2,
        padding: PAD,
        backgroundColor: anim.interpolate({ inputRange: [0, 1], outputRange: [off, on] }),
      }}
    >
      <Animated.View
        style={{
          width: KNOB,
          height: KNOB,
          borderRadius: KNOB / 2,
          backgroundColor: '#FFFFFF',
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: 1 },
          elevation: 2,
          transform: [{ translateX: anim.interpolate({ inputRange: [0, 1], outputRange: [0, W - KNOB - PAD * 2] }) }],
        }}
      />
    </Animated.View>
  );
}
