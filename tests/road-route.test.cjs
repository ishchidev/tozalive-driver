const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/lib/road-route.ts');
const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const mod = new Module(filename, module);
mod.filename = filename;
mod.paths = module.paths;
mod._compile(out.outputText, filename);
const { parseRoutes, roadProgress, fmtRoadKm, turnKind, offRouteLimit, OFF_ROUTE_CONFIRM_MS } = mod.exports;

// 10 km sharqqa (trassa, 10 daq), keyin 10 km shimolga (shahar, 30 daq).
const LNG10 = 10000 / (111320 * Math.cos((37.5 * Math.PI) / 180));
const LAT10 = 10000 / 111320;
const route = {
  path: [{ lat: 37.5, lng: 67 }, { lat: 37.5, lng: 67 + LNG10 }, { lat: 37.5 + LAT10, lng: 67 + LNG10 }],
  meters: 20000,
  seconds: 2400,
  steps: [
    { maneuver: 'DEPART', meters: 10000, seconds: 600 },
    { maneuver: 'TURN_LEFT', meters: 10000, seconds: 1800 },
  ],
};
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('at the start the numbers are exactly the provider numbers', () => {
  const p = roadProgress(route, route.path[0]);
  near(p.leftM, 20000, 1);
  near(p.leftS, 2400, 1);
  assert.equal(p.next.maneuver, 'TURN_LEFT');
  near(p.next.meters, 10000, 15);
  near(p.bearing, 90, 1);
});

test('time left follows the road type, not the plain distance share', () => {
  const p = roadProgress(route, route.path[1]);
  near(p.leftM, 10000, 20);
  near(p.leftS, 1800, 5); // not 1200
});

test('the whole left time is scaled to the traffic duration', () => {
  const p = roadProgress({ ...route, seconds: 4800 }, route.path[0]);
  near(p.leftS, 4800, 1);
});

test('leaving the road is measured in metres', () => {
  const p = roadProgress(route, { lat: 37.5 - 300 / 111320, lng: 67 + LNG10 / 2 });
  near(p.offM, 300, 2);
  near(p.leftM, 15000, 20);
});

test('wrong turn: 60 m off the road is off-route, 30 m (lane, GPS noise) is not', () => {
  const off60 = roadProgress(route, { lat: 37.5 - 60 / 111320, lng: 67 + LNG10 / 2 });
  const off30 = roadProgress(route, { lat: 37.5 - 30 / 111320, lng: 67 + LNG10 / 2 });
  assert.ok(off60.offM > offRouteLimit(5));
  assert.ok(off30.offM < offRouteLimit(5));
  // Bitta noto'g'ri nuqta emas — 5 soniya davom etishi kerak.
  assert.equal(OFF_ROUTE_CONFIRM_MS, 5000);
});

test('poor GPS accuracy widens the off-route limit', () => {
  assert.equal(offRouteLimit(null), 50);
  assert.equal(offRouteLimit(10), 50);
  assert.equal(offRouteLimit(60), 90);
  const off60 = roadProgress(route, { lat: 37.5 - 60 / 111320, lng: 67 + LNG10 / 2 });
  assert.ok(off60.offM < offRouteLimit(60));
});

test('after the last turn the next thing is the arrival', () => {
  const p = roadProgress(route, { lat: 37.5 + LAT10 / 2, lng: 67 + LNG10 });
  assert.equal(p.next.maneuver, 'arrive');
  near(p.next.meters, 5000, 20);
});

test('a route without steps still gives distance and time', () => {
  const p = roadProgress({ ...route, steps: [] }, route.path[1]);
  near(p.leftS, 1200, 5);
});

test('bridge data is checked', () => {
  const good = { meters: 100, seconds: 60, path: [[37, 67], [37.1, 67]], steps: [{ maneuver: 'TURN_LEFT', meters: 1, seconds: 1 }, null] };
  assert.equal(parseRoutes([good])[0].steps.length, 1);
  assert.equal(parseRoutes([good, good, good, good]).length, 3);
  for (const bad of [null, 'x', [null], [{ ...good, meters: NaN }], [{ ...good, seconds: 0 }], [{ ...good, path: [[37, 67]] }], [{ ...good, path: [['a', 1], [NaN, 2]] }]]) {
    assert.deepEqual(parseRoutes(bad), []);
  }
});

test('distance looks like Google Maps', () => {
  assert.equal(fmtRoadKm(161240), '161');
  assert.equal(fmtRoadKm(12345), '12.3');
});

test('every manoeuvre code becomes a plain instruction', () => {
  assert.equal(turnKind('turn-slight-left'), 'left');
  assert.equal(turnKind('RAMP_RIGHT'), 'right');
  assert.equal(turnKind('UTURN_LEFT'), 'uturn');
  assert.equal(turnKind('roundabout-right'), 'roundabout');
  assert.equal(turnKind('NAME_CHANGE'), 'straight');
  assert.equal(turnKind(''), 'straight');
});
