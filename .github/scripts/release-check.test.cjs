const test = require('node:test');
const assert = require('node:assert/strict');
const { check, applySubmit } = require('./release-check.cjs');

const app = () => ({
  expo: {
    name: 'Driver', slug: 'driver', owner: 'org', extra: { eas: { projectId: '00000000-0000-0000-0000-000000000000' } },
    android: { package: 'uz.example.driver' }, ios: { bundleIdentifier: 'uz.example.driver' },
  },
});
const eas = () => ({
  build: {
    preview: { env: { EXPO_PUBLIC_API_URL: 'https://api.example.uz/api/v1' } },
    production: { env: { EXPO_PUBLIC_API_URL: 'https://api.example.uz/api/v1' } },
  },
  submit: { production: { android: { track: 'internal' }, ios: {} } },
});
const env = () => ({
  EXPO_TOKEN: 'x', RELEASE_ENABLED: 'true', GOOGLE_SERVICE_ACCOUNT_KEY: '{}', APPLE_ID: 'a', APPLE_APP_SPECIFIC_PASSWORD: 'b', ASC_APP_ID: '123',
});
const run = (over = {}) => check({ app: app(), eas: eas(), env: env(), platform: 'all', profile: 'production', ...over });

test("hammasi joyida — xato yo'q", () => {
  assert.deepEqual(run(), []);
});

test('preview: do\'kon kalitlari ham, ruxsat ham shart emas', () => {
  assert.deepEqual(run({ profile: 'preview', env: { EXPO_TOKEN: 'x' } }), []);
});

test('aab: faqat Android, do\'kon kalitisiz; production sozlamasi tekshiriladi', () => {
  const only = { EXPO_TOKEN: 'x' };
  assert.deepEqual(run({ profile: 'aab', platform: 'android', env: only }), []);
  for (const platform of ['ios', 'all']) {
    assert.ok(run({ profile: 'aab', platform, env: only }).some((e) => e.includes('aab')), platform);
  }
  const e = eas();
  e.build.production.env = {};
  assert.ok(run({ profile: 'aab', platform: 'android', env: only, eas: e }).some((x) => x.includes('EXPO_PUBLIC_API_URL')));
  assert.ok(run({ profile: 'aab', platform: 'android', env: {} }).some((x) => x.includes('EXPO_TOKEN')));
});

test('production ruxsatsiz (RELEASE_ENABLED != true) chiqmaydi', () => {
  for (const v of [undefined, '', 'false', 'TRUE']) {
    assert.ok(run({ env: { ...env(), RELEASE_ENABLED: v } }).some((e) => e.includes('DRIVER_RELEASE_ENABLED')), String(v));
  }
});

test('Expo loyihasi ulanmagan (projectId/owner) — aniq xabar', () => {
  const a = app();
  delete a.expo.extra;
  delete a.expo.owner;
  const errs = run({ app: a });
  assert.ok(errs.some((e) => e.includes('projectId')));
  assert.ok(errs.some((e) => e.includes('owner')));
});

test("API manzili yo'q yoki https emas — ilova localhost'ga urilardi", () => {
  for (const url of [undefined, 'http://api.example.uz', 'https://localhost:3000']) {
    const e = eas();
    e.build.production.env = url ? { EXPO_PUBLIC_API_URL: url } : {};
    assert.ok(run({ eas: e }).some((x) => x.includes('EXPO_PUBLIC_API_URL')), String(url));
  }
});

test('platformaga mos kalitlar: android — Google, ios — Apple va ASC ID', () => {
  const none = { EXPO_TOKEN: 'x', RELEASE_ENABLED: 'true' };
  const a = run({ platform: 'android', env: none });
  assert.ok(a.some((e) => e.includes('GOOGLE_SERVICE_ACCOUNT_KEY')) && !a.some((e) => e.includes('APPLE')));
  const i = run({ platform: 'ios', env: none });
  assert.ok(i.some((e) => e.includes('APPLE_ID')) && i.some((e) => e.includes('ASC_APP_ID')) && !i.some((e) => e.includes('GOOGLE')));
});

test("EXPO_TOKEN yo'q — xato; noma'lum platforma/profil — xato", () => {
  assert.ok(run({ env: { ...env(), EXPO_TOKEN: '' } }).some((e) => e.includes('EXPO_TOKEN')));
  assert.ok(run({ platform: 'web' }).length > 0);
  assert.ok(run({ profile: 'staging' }).length > 0);
});

test('xabarlarda sir qiymati chiqmaydi', () => {
  const errs = run({ env: { EXPO_TOKEN: 'SIRLI-QIYMAT', GOOGLE_SERVICE_ACCOUNT_KEY: 'SIRLI-QIYMAT' } });
  assert.ok(errs.length > 0 && !errs.join('\n').includes('SIRLI-QIYMAT'));
});

test('applySubmit: kalit yo\'li va ASC ID qo\'shiladi, qolgani o\'zgarmaydi', () => {
  const src = eas();
  const out = applySubmit(src, { keyPath: '/tmp/k.json', ascAppId: '123' });
  assert.equal(out.submit.production.android.serviceAccountKeyPath, '/tmp/k.json');
  assert.equal(out.submit.production.android.track, 'internal');
  assert.equal(out.submit.production.ios.ascAppId, '123');
  assert.equal(src.submit.production.ios.ascAppId, undefined);
});
