// Do'konga chiqarishdan oldingi tekshiruv: sozlama yetishmasa EAS build (pullik) boshlanmaydi.
// Ishlatish: node release-check.cjs <android|ios|all> <preview|aab|production>   (env — quyida; qiymatlar chop etilmaydi)
//   aab — production profili bilan Play uchun AAB, do'konga YUBORILMAYDI (qo'lda yuklanadi), shuning uchun do'kon kalitlari shart emas.
//   --apply <kalit-fayl>: eas.json ga Google kalit yo'li va ASC ID yoziladi (faqat CI ishchi nusxasida, commit qilinmaydi).
const fs = require('node:fs');
const path = require('node:path');

const PLATFORMS = ['android', 'ios', 'all'];
const PROFILES = ['preview', 'aab', 'production'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function publicHttps(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && u.hostname !== 'localhost' && !/^(127|10)\./.test(u.hostname);
  } catch {
    return false;
  }
}

/** Yetishmayotganlar ro'yxati (bo'sh — tayyor). Sir qiymatlari xabarlarga tushmaydi. */
function check({ app, eas, env, platform, profile }) {
  const errors = [];
  if (!PLATFORMS.includes(platform)) errors.push(`platforma noto'g'ri: ${PLATFORMS.join(' | ')}`);
  if (!PROFILES.includes(profile)) errors.push(`profil noto'g'ri: ${PROFILES.join(' | ')}`);
  if (profile === 'aab' && platform !== 'android') errors.push('aab faqat android uchun');
  if (errors.length) return errors;

  const easProfile = profile === 'aab' ? 'production' : profile;
  const android = platform !== 'ios';
  const ios = platform !== 'android';
  const expo = (app && app.expo) || {};
  const build = ((eas && eas.build) || {})[easProfile] || {};

  if (!env.EXPO_TOKEN) errors.push("EXPO_TOKEN secret'i yo'q");
  if (!expo.owner) errors.push("app.json: expo.owner yo'q");
  if (!UUID.test((((expo.extra || {}).eas || {}).projectId) || '')) {
    errors.push("app.json: expo.extra.eas.projectId yo'q — `eas init` bilan Expo loyihasini ulang");
  }
  if (android && !(expo.android || {}).package) errors.push("app.json: expo.android.package yo'q");
  if (ios && !(expo.ios || {}).bundleIdentifier) errors.push("app.json: expo.ios.bundleIdentifier yo'q");
  if (!publicHttps((build.env || {}).EXPO_PUBLIC_API_URL)) {
    errors.push(`eas.json: ${easProfile} profilida EXPO_PUBLIC_API_URL ochiq https manzil bo'lsin (aks holda ilova localhost'ga uriladi)`);
  }

  if (profile === 'production') {
    if (env.RELEASE_ENABLED !== 'true') errors.push("repo o'zgaruvchisi DRIVER_RELEASE_ENABLED=true emas: do'konga chiqarish yopiq");
    if (android && !env.GOOGLE_SERVICE_ACCOUNT_KEY) errors.push("GOOGLE_SERVICE_ACCOUNT_KEY secret'i yo'q (Play Market)");
    if (ios) {
      if (!env.APPLE_ID) errors.push("APPLE_ID secret'i yo'q (App Store)");
      if (!env.APPLE_APP_SPECIFIC_PASSWORD) errors.push("APPLE_APP_SPECIFIC_PASSWORD secret'i yo'q (App Store)");
      if (!/^\d+$/.test(env.ASC_APP_ID || '')) errors.push("repo o'zgaruvchisi ASC_APP_ID yo'q (App Store Connect'dagi ilova raqami)");
    }
  }
  return errors;
}

function applySubmit(eas, { keyPath, ascAppId }) {
  const out = JSON.parse(JSON.stringify(eas));
  out.submit ??= {};
  out.submit.production ??= {};
  if (keyPath) (out.submit.production.android ??= {}).serviceAccountKeyPath = keyPath;
  if (ascAppId) (out.submit.production.ios ??= {}).ascAppId = ascAppId;
  return out;
}

module.exports = { check, applySubmit };

if (require.main === module) {
  const [platform, profile, flag, keyPath] = process.argv.slice(2);
  const root = path.resolve(__dirname, '../..');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const errors = check({ app: read('app.json'), eas: read('eas.json'), env: process.env, platform, profile });
  if (errors.length) {
    for (const e of errors) console.log(`::error::${e}`);
    process.exit(1);
  }
  if (flag === '--apply') {
    const eas = applySubmit(read('eas.json'), { keyPath, ascAppId: process.env.ASC_APP_ID });
    fs.writeFileSync(path.join(root, 'eas.json'), `${JSON.stringify(eas, null, 2)}\n`);
  }
  console.log(`Tayyor: ${platform}, ${profile}`);
}
