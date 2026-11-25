const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/street-smooth.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { smoothStreet } = mod.exports;

const LAT = 37.6758, LNG = 67.0025, KY = 111132, KX = 111320 * Math.cos((LAT * Math.PI) / 180);
const at = (x, y) => [LNG + x / KX, LAT + y / KY];
const xy = ([lng, lat]) => [(lng - LNG) * KX, (lat - LAT) * KY];
// Takrorlanadigan "GPS titrog'i" (tasodifiy emas): -1.5…+1.5 m.
let seed = 7;
const jitter = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 3; };
/** Yo'nalish o'zgarishlari yig'indisi (gradus) — arra tishi o'lchovi. */
const wiggle = (p) => {
  const m = p.map(xy); let s = 0;
  for (let i = 1; i < m.length - 1; i++) {
    let d = Math.atan2(m[i + 1][1] - m[i][1], m[i + 1][0] - m[i][0]) - Math.atan2(m[i][1] - m[i - 1][1], m[i][0] - m[i - 1][0]);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    s += Math.abs(d);
  }
  return (s * 180) / Math.PI;
};
const distTo = ([px, py], line) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const f = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(px - ax - f * dx, py - ay - f * dy));
  }
  return best;
};

test('a straight street with GPS jitter becomes almost straight', () => {
  const noisy = Array.from({ length: 60 }, (_, i) => at(i * 6 + jitter(), jitter()));
  const s = smoothStreet(noisy);
  assert.ok(wiggle(noisy) > 500, `sinov chizig'i haqiqatan titroq: ${wiggle(noisy)}`);
  assert.ok(wiggle(s) < wiggle(noisy) * 0.1, `${wiggle(noisy)} -> ${wiggle(s)}`);
  for (const p of s) assert.ok(Math.abs(xy(p)[1]) < 1.5, `ko'cha o'qidan og'di: ${xy(p)[1]}`);
});

test('a right-angle corner stays a corner, not a wide arc', () => {
  const pts = [];
  for (let x = 0; x <= 120; x += 6) pts.push(at(x, 0));
  for (let y = 6; y <= 120; y += 6) pts.push(at(120, y));
  const line = smoothStreet(pts).map(xy);
  assert.ok(distTo([120, 0], line) < 5, `burchak kesildi: ${distTo([120, 0], line)} m`);
});

test('both ends stay exactly where the driver started and stopped', () => {
  const pts = Array.from({ length: 30 }, (_, i) => at(i * 6, jitter()));
  const s = smoothStreet(pts);
  assert.deepEqual(s[0], pts[0]);
  assert.deepEqual(s[s.length - 1], pts[pts.length - 1]);
});

test('a hand-drawn line keeps every vertex the mapper placed', () => {
  const pts = [at(0, 0), at(150, 10), at(160, 130)];
  const line = smoothStreet(pts).map(xy);
  for (const p of pts.map(xy)) assert.ok(distTo(p, line) < 0.5, `nuqta siljidi: ${distTo(p, line)} m`);
});

test('a there-and-back street (dead end) keeps its full length', () => {
  const pts = [];
  for (let x = 0; x <= 90; x += 6) pts.push(at(x, 0));
  for (let x = 84; x >= 0; x -= 6) pts.push(at(x, 1));
  const far = Math.max(...smoothStreet(pts).map((p) => xy(p)[0]));
  assert.ok(far > 86, `boshi berk ko'cha qisqardi: ${far} m`);
});

test('short input is returned as is', () => {
  assert.deepEqual(smoothStreet([]), []);
  assert.deepEqual(smoothStreet([at(0, 0), at(10, 0)]), [at(0, 0), at(10, 0)]);
});

// Xarita sahifasining O'Z filtri bilan: [lng,lat] juftlik jim tashlab yuborilardi —
// haydovchi sessiyasida 19 ko'chaning birortasi ko'rinmasdi.
test('the map page keeps every point of a session street', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../src/components/MapCanvas.tsx'), 'utf8');
  const ok = src.match(/function ok\(p\)\{[\s\S]*?\}\n/)?.[0] ?? src.match(/function ok\(p\)\{[\s\S]*?< 1e-7\); \}/)[0];
  const clean = new Function(`${ok}; return (arr) => (arr || []).filter(ok);`)();
  const street = [at(0, 0), at(50, 5), at(100, 0)];
  assert.equal(clean(street).length, 0, 'xom juftlik sahifada ko‘rinmaydi (xato shu edi)');
  assert.equal(clean(mod.exports.toMapPoints(street)).length, 3);
  assert.match(src, /streets: \(streets \?\? \[\]\)\.map\(.*toMapPoints/);
  assert.match(src, /zone: zone \? \{ \.\.\.zone, boundary: toMapPoints/);
});
