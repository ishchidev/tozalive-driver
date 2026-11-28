// Uch til va yorug'/qorong'i rejim qoidalari.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const SRC = path.resolve(__dirname, '../src');
const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []);
const rel = (f) => path.relative(SRC, f).split(path.sep).join('/');
const parse = (f) => ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

function load(file) {
  const filename = path.join(SRC, file);
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = new Module(filename, module);
  mod.paths = module.paths;
  mod._compile(out.outputText, filename);
  return mod.exports;
}
const { uz } = load('lib/i18n/uz.ts');
const { ru } = load('lib/i18n/ru.ts');
const { en } = load('lib/i18n/en.ts');
const { localizeServerText } = load('lib/i18n/server-text.ts');
const palette = require('../src/theme/palette.json');

test('three languages have the same keys and the same {values}, nothing empty', () => {
  const slots = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [name, dict] of [['ru', ru], ['en', en]]) {
    assert.deepEqual(Object.keys(dict).sort(), Object.keys(uz).sort(), name);
    for (const k of Object.keys(uz)) {
      assert.ok(dict[k].trim(), `${name}.${k}`);
      assert.equal(slots(dict[k]), slots(uz[k]), `${name}.${k}`);
    }
  }
  for (const [k, v] of Object.entries(en)) assert.doesNotMatch(v, /[Ѐ-ӿ]/, `en.${k}`);
});

test('server errors are translated; unknown ones are shown as they are', () => {
  assert.match(localizeServerText('Siz Avlod hududida emassiz (taxminan 12.3 km uzoqda). Hududga yetib kelgach ishni boshlang.', 'ru'), /Avlod/);
  assert.doesNotMatch(localizeServerText('Ish kuni topilmadi', 'en'), /topilmadi/);
  assert.equal(localizeServerText('Ish kuni topilmadi', 'uz'), 'Ish kuni topilmadi');
  assert.equal(localizeServerText('Noma’lum xabar 42', 'ru'), 'Noma’lum xabar 42');
});

/** Render paytida til/rangni o'qiydigan nomlar. */
const LIVE = new Set(['t', 'tf', 'drv', 'colors', 'weekdayFull', 'weekdayShort', 'monthsLong']);
function importedLive(s) {
  const out = new Set();
  for (const st of s.statements) {
    if (!ts.isImportDeclaration(st) || !st.importClause?.namedBindings || !ts.isNamedImports(st.importClause.namedBindings)) continue;
    for (const e of st.importClause.namedBindings.elements) if (LIVE.has(e.name.text)) out.add(e.name.text);
  }
  return out;
}
const isRef = (n, names) =>
  ts.isIdentifier(n) && names.has(n.text) &&
  !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) &&
  !ts.isImportSpecifier(n.parent) && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n);

test('no module-level constant freezes a text or colour at import time', () => {
  const bad = [];
  for (const f of walk(SRC)) {
    const s = parse(f);
    const names = importedLive(s);
    if (!names.size) continue;
    const visit = (n) => {
      // Funksiya va getter ichida — har safar yangidan o'qiladi.
      if (ts.isFunctionLike(n)) return;
      if (isRef(n, names)) bad.push(`${rel(f)}:${s.getLineAndCharacterOfPosition(n.getStart(s)).line + 1}`);
      ts.forEachChild(n, visit);
    };
    s.statements.forEach((st) => { if (!ts.isImportDeclaration(st)) visit(st); });
  }
  assert.deepEqual(bad, []);
});

test('every component that shows a live text or colour re-renders when it changes', () => {
  const bad = [];
  for (const f of walk(SRC).filter((x) => x.endsWith('.tsx'))) {
    const s = parse(f);
    const names = importedLive(s);
    if (!names.size) continue;
    const nameOf = (n) => {
      if (n.name) return n.name.getText(s);
      for (let p = n.parent; p && !ts.isBlock(p); p = p.parent) if (ts.isVariableDeclaration(p)) return p.name.getText(s);
      return '';
    };
    const isComp = (n) => (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n)) && /^[A-Z]/.test(nameOf(n)) && n.parent && !ts.isJsxExpression(n.parent);
    const visit = (n) => {
      if (isComp(n) && n.body) {
        let uses = false;
        let hook = false;
        const v = (c) => {
          if (c !== n && isComp(c)) return;
          if (isRef(c, names)) uses = true;
          if (ts.isCallExpression(c) && c.expression.getText(s) === 'useAppearance') hook = true;
          ts.forEachChild(c, v);
        };
        ts.forEachChild(n, v);
        if (uses && !hook) bad.push(`${rel(f)} ${nameOf(n)}`);
      }
      ts.forEachChild(n, visit);
    };
    visit(s);
  }
  assert.deepEqual(bad, []);
});

test('no light-only surface colour is left in a class or style', () => {
  const bad = [];
  for (const f of walk(SRC).filter((x) => x.endsWith('.tsx') && !x.endsWith('MapCanvas.tsx'))) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:text|border|active:bg)-\[#[0-9A-Fa-f]{6}\]|(?<!\/)\bbg-white(?![/\w])/g)) {
      if (rel(f) === 'components/drv.tsx' && m[0] === 'bg-white') continue; // davlat raqami plitasi — doim oq
      bad.push(`${rel(f)}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('both palettes define the same colours and text stays readable (WCAG)', () => {
  assert.deepEqual(Object.keys(palette.dark), Object.keys(palette.light));
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  for (const [mode, p] of Object.entries(palette)) {
    const pairs = [
      ['dink', 'surface', 7], ['dink', 'dbg', 7], ['ink2', 'surface', 4.5], ['ink2', 'dbg', 4.5], ['ink3', 'surface', 4.5],
      ['brandInk', 'surface', 4.5], ['brandInk', 'dbg', 4.5], ['brandInk', 'accentSoft', 4.5], ['accentInk', 'accentSoft', 4.5],
      ['warnInk', 'warnSoft', 4.5], ['dangerInk', 'dangerSoft', 4.5], ['infoInk', 'infoSoft', 4.5],
      ['dark', 'accent', 4.5], ['ink', 'card', 7], ['ink', 'canvas', 7], ['muted', 'card', 4.5], ['body', 'canvas', 4.5],
      ['primaryInk', 'card', 4.5], ['primaryInk', 'canvas', 4.5], ['recordInk', 'card', 4.5], ['recordInk', 'canvas', 4.5],
      // Kiritish maydoni / outline tugma chegarasi (WCAG 1.4.11 — 3:1).
      ['dlineStrong', 'surface', 3], ['dlineStrong', 'pressed', 3], ['dlineStrong', 'graySoft', 3],
    ];
    for (const [fg, bg, min] of pairs) assert.ok(ratio(p[fg], p[bg]) >= min, `${mode} ${fg}/${bg} ${ratio(p[fg], p[bg]).toFixed(2)}`);
    // Oq yozuvli tugmalar: hammasi 4.5:1 (keksa haydovchi, quyosh ostida).
    assert.ok(ratio('#FFFFFF', p.brand) >= 4.5, `${mode} white/brand`);
    assert.ok(ratio('#FFFFFF', p.dark) >= 4.5, `${mode} white/dark`);
    for (const bg of ['danger', 'primary', 'record']) assert.ok(ratio('#FFFFFF', p[bg]) >= 4.5, `${mode} white/${bg}`);
  }
});
