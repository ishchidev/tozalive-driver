import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '@/lib/i18n';
import { useKeyboardHeight } from '@/lib/use-keyboard-height';
import { useAppearance } from '@/lib/appearance';

/**
 * Matn kiritiladigan oyna (yangi mahalla, ko'cha nomi). Karta ekran TEPASIDA
 * turadi: klaviatura pastdan chiqadi va maydonni hech qachon yopmaydi. Pastga
 * yopishgan Modal ichida klaviaturadan qochish iOS va Android'da turlicha
 * ishlaydi (shu sabab maydon klaviatura ortida qolardi). Kontent sig'masa —
 * klaviatura ustidagi joyda aylantiriladi. Fonni bosish — yopish.
 */
export function KeyboardSafeModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useAppearance();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const top = insets.top + 12;
  const maxHeight = Math.max(200, height - top - (keyboard > 0 ? keyboard : insets.bottom) - 12);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 bg-black/40 px-3" style={{ paddingTop: top }}>
        {/* Fon — alohida qatlam (tugma ichida tugma bo'lmasin): bosilsa yopiladi. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.close}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View className="overflow-hidden rounded-3xl bg-card" style={{ maxHeight }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
