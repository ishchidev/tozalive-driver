// Kengaytiruvchi Expo config: app.json ni asos qilib oladi va Google Maps API
// kalitini ENV'dan (EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) injeksiya qiladi — kalit
// hech qachon tracked faylga yozilmaydi.
//
// MUHIM: bu android.config.googleMaps.apiKey faqat ALOHIDA build (dev/prod,
// `expo prebuild`/EAS) uchun kuchga kiradi. Expo Go'da react-native-maps
// Expo'ning o'z bundled kalitidan foydalanadi (bu yerdagi kalit e'tiborsiz
// qoldiriladi) — shuning uchun Expo Go'da xarita baribir ishlaydi.

module.exports = ({ config: base }) => {
  const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  return {
    ...base,
    android: {
      ...base.android,
      config: {
        ...(base.android && base.android.config),
        ...(key ? { googleMaps: { apiKey: key } } : {}),
      },
    },
    // iOS'da native kalit berilmaydi: xarita WebView'da. Kalit berilsa Expo
    // `react-native-google-maps` podini qo'shadi, react-native-maps 1.29 da u yo'q
    // va `pod install` yiqiladi.
  };
};
