// Kengaytiruvchi Expo config: app.json ni asos qilib oladi va Google Maps API
// kalitini ENV'dan (EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) injeksiya qiladi — kalit
// hech qachon tracked faylga yozilmaydi.
//
// Xarita WebView ichidagi Google Maps JS sahifasi (MapCanvas.tsx). Unga ikki
// qiymat kerak, ikkalasi ham BUILD paytida bundle'ga yoziladi:
//   EXPO_PUBLIC_GOOGLE_MAPS_API_KEY — brauzer kaliti (referrer bilan cheklangan);
//   EXPO_PUBLIC_MAPS_REFERRER       — kalitda ruxsat etilgan https origin.
// Ular faqat git-ignored .env da bo'lsa, EAS build'da (preview/production) xarita
// chiqmaydi: "Xarita sozlanmagan". Shuning uchun EAS ishchisida ular yo'q bo'lsa
// build shu yerda to'xtaydi — xaritasiz ilova sinovchilarga yetib bormaydi.
// Qo'shish: expo.dev → loyiha → Environment variables (preview va production),
// visibility "Plain text" yoki "Sensitive" (EXPO_PUBLIC_* baribir bundle'da ochiq).

/** Yetishmayotgan xarita sozlamalari (bo'sh — tayyor). Qiymatlar xabarga tushmaydi. */
function mapConfigErrors(env) {
  const errors = [];
  const key = (env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '').trim();
  if (!/^AIza[0-9A-Za-z_-]{30,}$/.test(key)) {
    errors.push("EXPO_PUBLIC_GOOGLE_MAPS_API_KEY yo'q yoki noto'g'ri (AIza... brauzer kaliti)");
  }
  const ref = (env.EXPO_PUBLIC_MAPS_REFERRER || '').trim();
  let okRef = false;
  try {
    const u = new URL(ref);
    okRef = u.protocol === 'https:' && u.pathname === '/' && !u.search && !u.hash;
  } catch {
    okRef = false;
  }
  if (!okRef) {
    errors.push("EXPO_PUBLIC_MAPS_REFERRER yo'q yoki noto'g'ri (kalitda ruxsat etilgan https://domen)");
  }
  return errors;
}

function config({ config: base }) {
  // EAS ishchisida (build serveri) — sinov/do'kon build'i. Lokal `expo start` va
  // CI'dagi `expo export` tekshiruvi bunga tushmaydi.
  if (process.env.EAS_BUILD === 'true') {
    const errors = mapConfigErrors(process.env);
    if (errors.length) {
      throw new Error(
        `Xarita sozlanmagan, build to'xtatildi:\n- ${errors.join('\n- ')}\n` +
          `expo.dev → Environment variables (${process.env.EAS_BUILD_PROFILE || 'profil'}) ga qo'shing.`,
      );
    }
  }
  // Native Google Maps kaliti (android.config.googleMaps / ios.config) BERILMAYDI:
  // native xarita kutubxonasi yo'q, xarita WebView'da. iOS'da kalit berilsa Expo
  // `react-native-google-maps` podini qo'shadi va `pod install` yiqiladi.
  return base;
}

module.exports = config;
module.exports.mapConfigErrors = mapConfigErrors;
