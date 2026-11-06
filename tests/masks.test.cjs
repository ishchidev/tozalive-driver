const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTs(file) {
  const filename = path.resolve(__dirname, '../src/lib', file);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  mod._compile(output.outputText, filename);
  return mod.exports;
}
const { maskPlate, isPlateComplete, maskTechPassport, isTechPassportComplete } = loadTs('masks.ts');
const { formatUzPhone, phoneDigits } = loadTs('phone.ts');

/** Klaviaturada belgima-belgi yozishni takrorlaydi: har qadamda mask qaytgan qiymatga qo'shiladi. */
const type = (mask, keys) => [...keys].reduce((value, key) => mask(value + key), '');
const typePhone = (keys) => [...keys].reduce((d, key) => phoneDigits(formatUzPhone(d) + key), '');

test('plate: both Uzbek formats are spaced while typing', () => {
  assert.equal(type(maskPlate, '75269LAA'), '75 269 LAA');
  assert.equal(type(maskPlate, '75L269AA'), '75 L 269 AA');
  assert.equal(maskPlate('75269'), '75 269');
  assert.equal(maskPlate('75L'), '75 L');
});

test('plate: stops at the template end and drops wrong characters', () => {
  assert.equal(type(maskPlate, '75269LAA1234XYZ'), '75 269 LAA');
  assert.equal(type(maskPlate, '75L269AABBB99'), '75 L 269 AA');
  assert.equal(maskPlate('A75-269 laa!'), '75 269 LAA');
  assert.equal(maskPlate('75 2A69'), '75 269');
});

test('plate: backspace can change format and Cyrillic look-alikes convert', () => {
  assert.equal(maskPlate('75 L'.slice(0, -1)), '75');
  assert.equal(maskPlate('75 269 АВС'), '75 269 ABC');
});

test('plate: only a full number counts as complete', () => {
  assert.equal(isPlateComplete('75 269 LAA'), true);
  assert.equal(isPlateComplete('75 L 269 AA'), true);
  assert.equal(isPlateComplete('75 269 LA'), false);
});

test('tech passport: three letters, seven digits, nothing more', () => {
  assert.equal(type(maskTechPassport, 'aaf1234567'), 'AAF 1234567');
  assert.equal(type(maskTechPassport, 'AAF12345678999'), 'AAF 1234567');
  assert.equal(maskTechPassport('12AB3C'), 'ABC');
  assert.equal(isTechPassportComplete('AAF 1234567'), true);
  assert.equal(isTechPassportComplete('AAF 123456'), false);
});

test('phone: autofill and paste with the country code keep all nine digits', () => {
  assert.equal(phoneDigits('+998 88 318 20 03'), '883182003');
  assert.equal(phoneDigits('+998883182003'), '883182003');
  assert.equal(phoneDigits('998883182003'), '883182003');
  assert.equal(phoneDigits('+998 (88) 318-20-03'), '883182003');
  assert.equal(formatUzPhone(phoneDigits('+998 88 318 20 03')), '88 318 20 03');
});

test('phone: a typed 998 prefix never stays in the number', () => {
  assert.equal(typePhone('9987894565'), '7894565');
  assert.equal(typePhone('998883182003'), '883182003');
});

test('phone: national numbers stay intact and stop at nine digits', () => {
  assert.equal(typePhone('883182003'), '883182003');
  assert.equal(phoneDigits('88 318 20 03 77'), '883182003');
  assert.equal(phoneDigits('99 812 34 56'), '998123456');
});
