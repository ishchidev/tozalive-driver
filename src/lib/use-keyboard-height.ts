import { useEffect, useState } from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';

/**
 * Ochiq klaviatura balandligi (yopiq — 0). Pastga yopishgan panel / Modal
 * ichidagi maydonni klaviatura ustiga ko'tarish uchun. KeyboardAvoidingView
 * `position: absolute` panelda va shaffof Modal ichida ishonchli ishlamaydi
 * (ayniqsa iOS'da va Android edge-to-edge rejimida), shuning uchun balandlik
 * to'g'ridan-to'g'ri tizim hodisalaridan olinadi.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const onShow = (e: KeyboardEvent) => setHeight(e.endCoordinates?.height ?? 0);
    const onHide = () => setHeight(0);
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', onShow);
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', onHide);
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}
