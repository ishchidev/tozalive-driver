const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../app.config.js');

const KEY = 'AIzaSy' + 'A'.repeat(33);
const base = { name: 'x', android: { package: 'uz.tozalive.driver' } };

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) {
    saved[k] = process.env[k];
    if (env[k] === undefined) delete process.env[k];
    else process.env[k] = env[k];
  }
  try {
    return fn();
  } finally {
    for (const k of Object.keys(saved)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

test('xarita sozlamalari to‘liq bo‘lsa xato yo‘q', () => {
  assert.deepEqual(config.mapConfigErrors({ EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: KEY, EXPO_PUBLIC_MAPS_REFERRER: 'https://tozalive.uz' }), []);
});

test('kalit yoki referrer yo‘q/noto‘g‘ri — ikkalasi ham aytiladi, qiymat chop etilmaydi', () => {
  assert.equal(config.mapConfigErrors({}).length, 2);
  const errs = config.mapConfigErrors({ EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: 'secret-value', EXPO_PUBLIC_MAPS_REFERRER: 'http://tozalive.uz' });
  assert.equal(errs.length, 2);
  assert.ok(!errs.join(' ').includes('secret-value'));
  assert.equal(config.mapConfigErrors({ EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: KEY, EXPO_PUBLIC_MAPS_REFERRER: 'https://tozalive.uz/x' }).length, 1);
});

test('EAS build xaritasiz boshlanmaydi', () => {
  withEnv({ EAS_BUILD: 'true', EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: undefined, EXPO_PUBLIC_MAPS_REFERRER: undefined }, () => {
    assert.throws(() => config({ config: base }), /Xarita sozlanmagan/);
  });
  withEnv({ EAS_BUILD: 'true', EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: KEY, EXPO_PUBLIC_MAPS_REFERRER: 'https://tozalive.uz' }, () => {
    assert.deepEqual(config({ config: base }), base);
  });
});

test('lokal / CI eksport (EAS emas) kalitsiz ham ishlaydi, native kalit qo‘shilmaydi', () => {
  withEnv({ EAS_BUILD: undefined, EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: KEY }, () => {
    const out = config({ config: base });
    assert.equal(out.android.config, undefined);
  });
});
