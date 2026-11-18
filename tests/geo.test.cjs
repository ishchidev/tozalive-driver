const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/geo.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { metersToRings } = mod.exports;

// ~1.1 km x 0.9 km kvadrat (Termiz atrofida), [lng, lat].
const ring = [[67.27, 37.22], [67.28, 37.22], [67.28, 37.23], [67.27, 37.23], [67.27, 37.22]];

test('a point inside the boundary is 0 m away', () => {
  assert.equal(metersToRings({ lat: 37.225, lng: 67.275 }, [ring]), 0);
});

test('distance is measured to the nearest edge, not the centre', () => {
  // 0.001 daraja shimolda = ~111 m: server qoidasi (150 m) bo'yicha hali joyida.
  const near = metersToRings({ lat: 37.231, lng: 67.275 }, [ring]);
  assert.ok(Math.abs(near - 111) < 2, String(near));
  // Burchakdan diagonal bo'yicha uzoqlashgan nuqta.
  const far = metersToRings({ lat: 37.24, lng: 67.29 }, [ring]);
  assert.ok(far > 1300 && far < 1500, String(far));
});

test('no usable boundary gives null', () => {
  assert.equal(metersToRings({ lat: 37.2, lng: 67.2 }, []), null);
  assert.equal(metersToRings({ lat: 37.2, lng: 67.2 }, [[]]), null);
});
