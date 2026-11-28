const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function load(rel) {
  const filename = path.resolve(__dirname, rel);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod._compile(out.outputText, filename);
  return mod.exports;
}

const { toCyrillicUz } = load('../src/lib/i18n/cyrillic.ts');
const { uz } = load('../src/lib/i18n/uz.ts');

test('Uzbek Latin becomes Cyrillic', () => {
  assert.equal(toCyrillicUz('Ishni boshlash'), 'Ишни бошлаш');
  assert.equal(toCyrillicUz('O‘zbekcha'), 'Ўзбекча');
  assert.equal(toCyrillicUz("Ma'lumot yuklanmadi"), 'Маълумот юкланмади');
  assert.equal(toCyrillicUz('Bog‘cha'), 'Боғча');
  assert.equal(toCyrillicUz('elektron'), 'электрон');
  assert.equal(toCyrillicUz('Qabul qildim'), 'Қабул қилдим');
  assert.equal(toCyrillicUz('Yo‘nalish o‘zgardi'), 'Йўналиш ўзгарди');
});

test('placeholders, plates, acronyms and brand stay as they are', () => {
  assert.equal(toCyrillicUz('Yangi topshiriq: {n}'), 'Янги топшириқ: {n}');
  assert.equal(toCyrillicUz('{name} hududiga'), '{name} ҳудудига');
  assert.equal(toCyrillicUz('GPS signali'), 'GPS сигнали');
  assert.equal(toCyrillicUz('Mashina GPS’i ishlayapti'), 'Машина GPS’и ишлаяпти');
  assert.equal(toCyrillicUz("SMS'lar keldi"), "SMS'лар келди");
  assert.equal(toCyrillicUz('Mashina 75/786 LAA'), 'Машина 75/786 LAA');
  assert.equal(toCyrillicUz('Tozalive-Driver'), 'Tozalive-Driver');
  assert.equal(toCyrillicUz('Bahor MFY,'), 'Баҳор МФЙ,');
  assert.equal(toCyrillicUz('🏁 KUN YAKUNI · 18:00'), '🏁 КУН ЯКУНИ · 18:00');
  assert.equal(toCyrillicUz('O‘ZBEKISTON'), 'ЎЗБЕКИСТОН');
});

test('every uz string transliterates without losing its placeholders or leaving Latin words', () => {
  for (const [key, value] of Object.entries(uz)) {
    const out = toCyrillicUz(value);
    const before = (value.match(/\{\w+\}/g) ?? []).sort();
    const after = (out.match(/\{\w+\}/g) ?? []).sort();
    assert.deepEqual(after, before, key);
    const leftover = out
      .replace(/\{\w+\}/g, '')
      .split(/\s+/)
      .filter((w) => /[a-z]/.test(w) && !/^(Tozalive|Google|Play|App|Store|iOS|Android|Wi-Fi|Excel|Telegram)/i.test(w.replace(/^[^\p{L}]+/u, '')));
    assert.deepEqual(leftover, [], `${key}: ${out}`);
  }
});
