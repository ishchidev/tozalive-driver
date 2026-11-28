// Svod → Excel/PDF: fayl ichini tekshiradi (expo modullari soxtalashtiriladi).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { unzipSync, strFromU8 } = require('fflate');

const STUBS = {
  'react-native': { Platform: { OS: 'ios' } },
  'expo-print': {},
  'expo-sharing': {},
  'expo-file-system': { File: class {}, Paths: {} },
};

function load(rel) {
  const filename = path.resolve(__dirname, rel);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = module.paths;
  const req = mod.require.bind(mod);
  mod.require = (id) => (id in STUBS ? STUBS[id] : req(id));
  mod._compile(out.outputText, filename);
  return mod.exports;
}

const { buildXlsx, buildReportHtml, reportFileName } = load('../src/lib/report-export.ts');

const report = {
  kind: 'quality_1800',
  date: '2026-11-27',
  at: '18:00',
  title: 'Kun yakuni · 18:00',
  kpis: [
    { label: 'Viloyat bo‘yicha', value: '92%' },
    { label: 'MFY rejada', value: 115 },
  ],
  summary: 'Umumiy matn',
  sections: [{ tuman: 'Denov', text: 'Denov — 90%' }],
  tables: [
    { title: 'Tumanlar: MFY', columns: ['Tuman', 'Reja', 'Foiz'], rows: [['Denov', 33, '90%'], ['Boysun & <Sherobod>', '7', null]] },
    // Excel ruxsat bermaydigan belgilar va 31 dan uzun nom.
    { title: 'Texnika [chiqmadi]: juda uzun sarlavha nomi bu yerda', columns: ['Raqam'], rows: [['75 786 LAA']] },
    { title: 'Tumanlar: MFY', columns: ['A'], rows: [] },
  ],
};

test('xlsx is a real workbook: one sheet per table, safe unique names, numbers as numbers', () => {
  const files = unzipSync(buildXlsx(report, ''));
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/_rels/workbook.xml.rels']) {
    assert.ok(files[name], name);
  }
  const wb = strFromU8(files['xl/workbook.xml']);
  const names = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(names.length, 4);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 4, 'unique');
  for (const n of names) {
    assert.ok(n.length <= 31, n);
    assert.ok(!/[[\]:*?/\\]/.test(n), n);
  }
  const s2 = strFromU8(files['xl/worksheets/sheet2.xml']);
  assert.match(s2, /<c r="B2"><v>33<\/v><\/c>/); // son — son
  assert.match(s2, /<c r="B3"><v>7<\/v><\/c>/); // "7" ham son
  assert.match(s2, /<t xml:space="preserve">90%<\/t>/); // foiz — matn
  assert.match(s2, /Boysun &amp; &lt;Sherobod&gt;/); // xml escape
  assert.match(s2, /—/); // bo'sh katak — tire
  // Har bir varaq XML sifatida yopiq (oddiy tekshiruv).
  for (let i = 1; i <= 4; i += 1) assert.match(strFromU8(files[`xl/worksheets/sheet${i}.xml`]), /<\/worksheet>$/);
  // Python/Excel bilan tekshirish uchun fayl (XLSX_OUT berilsa).
  if (process.env.XLSX_OUT) fs.writeFileSync(process.env.XLSX_OUT, buildXlsx(report, 'Denov'));
});

test('pdf html escapes text and lists every table', () => {
  const html = buildReportHtml(report, 'Denov');
  assert.match(html, /Boysun &amp; &lt;Sherobod&gt;/);
  assert.equal((html.match(/<table>/g) ?? []).length, 3);
  assert.match(html, /27\.11\.2026/);
});

test('file name is readable and safe', () => {
  assert.equal(reportFileName(report, '', 'xlsx'), 'svod_quality_1800_2026-11-27_viloyat.xlsx');
  assert.equal(reportFileName(report, 'Jarqo‘rg‘on', 'pdf'), 'svod_quality_1800_2026-11-27_Jarqo-rg-on.pdf');
  assert.ok(os.EOL); // os ishlatildi (lint)
});
