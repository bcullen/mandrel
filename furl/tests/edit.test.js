import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStation, removeStation, setWidth, twistAt, widthOf, middle, nearestAlong, flipRibbon, rotateRibbon } from '../js/edit.js';
import { ribbonLine, pointAt } from '../js/geometry.js';
import { randomDesign, randomRibbon } from '../js/random.js';
import { sanitizeDesign, LIMITS } from '../js/state.js';
import { shareURL, decodeDesign } from '../js/share.js';
import { sharedFromHash } from '../../js/shared/link.js';

const st = (ax, ay, bx, by) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
const flat = () => ({ stations: [st(0, 0, 0, 100), st(200, 0, 200, 100), st(400, 0, 400, 100)] });
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);

test('a station is added where the ribbon was double-clicked, up to the limit', () => {
  const r = flat();
  assert.equal(addStation(r, { x: 100, y: 30 }), 1);
  assert.equal(r.stations.length, 4);
  near(middle(r.stations[1]).x, 100, 6);
  near(widthOf(r.stations[1]), 100);
  while (r.stations.length < LIMITS.stations[1]) assert.ok(addStation(r, { x: 0, y: 0 }) > 0);
  assert.equal(addStation(r, { x: 0, y: 0 }), -1);
  assert.equal(r.stations.length, LIMITS.stations[1]);
});

test('the last two stations stay', () => {
  const r = flat();
  assert.equal(removeStation(r, 0), true);
  assert.equal(removeStation(r, 0), false);
  assert.equal(r.stations.length, 2);
});

test('the width changes about the middle, and a pinched station opens square to the ribbon', () => {
  const r = flat();
  setWidth(r, 1, 40);
  assert.deepEqual(r.stations[1], st(200, 30, 200, 70));
  setWidth(r, 1, 0);
  near(widthOf(r.stations[1]), 0);
  setWidth(r, 1, 60);
  near(widthOf(r.stations[1]), 60);
  near(r.stations[1].a.x, 200);
});

test('a twist swaps the edges from that station on, and twisting again undoes it', () => {
  const r = flat();
  twistAt(r, 1);
  assert.deepEqual(r.stations, [st(0, 0, 0, 100), st(200, 100, 200, 0), st(400, 100, 400, 0)]);
  twistAt(r, 1);
  assert.deepEqual(r, flat());
});

test('a flip mirrors the ribbon in place, and flipping again undoes it', () => {
  const r = { stations: [st(0, 0, 0, 100), st(200, 50, 200, 250)] };
  const before = structuredClone(r);
  flipRibbon(r, 'x');
  assert.deepEqual(r.stations, [st(200, 0, 200, 100), st(0, 50, 0, 250)]);
  flipRibbon(r, 'x');
  flipRibbon(r, 'y');
  assert.deepEqual(r.stations, [st(0, 250, 0, 150), st(200, 200, 200, 0)]);
  flipRibbon(r, 'y');
  assert.deepEqual(r, before);
});

test('a ribbon rotates clockwise, keeps its widths, and does not wander after a full turn', () => {
  const r = flat();
  rotateRibbon(r, 90);
  assert.deepEqual(r.stations[0], st(250, -150, 150, -150));
  const lopsided = { stations: [st(0, 0, 0, 100), st(200, 50, 200, 250), st(500, 400, 300, 700)] };
  const turned = structuredClone(lopsided);
  for (let i = 0; i < 24; i++) rotateRibbon(turned, 15);
  turned.stations.forEach((s, i) => {
    near(widthOf(s), widthOf(lopsided.stations[i]), 1);
    near(s.a.x, lopsided.stations[i].a.x, 1);
    near(s.a.y, lopsided.stations[i].a.y, 1);
  });
});

test('the nearest place along a ribbon is found', () => {
  const r = flat();
  near(pointAt(r.stations, 0.5, nearestAlong(r.stations, { x: 290, y: 80 })).x, 290, 8);
  assert.equal(nearestAlong(r.stations, { x: -500, y: 50 }), 0);
});

test('stations close together do not make the ribbon double back', () => {
  const stations = [st(0, 0, 0, 10), st(10, 0, 10, 10), st(100, 0, 100, 10), st(104, 0, 104, 10)];
  let last = -1;
  for (const [p, c1, c2, q] of ribbonLine(stations, 0.5)) {
    for (let t = 0; t <= 1; t += 0.05) {
      const x = (1 - t) ** 3 * p.x + 3 * (1 - t) ** 2 * t * c1.x + 3 * (1 - t) * t ** 2 * c2.x + t ** 3 * q.x;
      assert.ok(x >= last - 1e-9, `${x} after ${last}`);
      last = x;
    }
  }
});

test('a design survives the round trip through a link', async () => {
  const d = sanitizeDesign(randomDesign(1200, 1500));
  d.ribbons[0].name = 'Línea 🌈';
  d.ribbons[1].hidden = true;
  const url = await shareURL(d, 'https://example.com/mandrel/ribbons/?x=1#old');
  assert.match(url, /^https:\/\/example\.com\/mandrel\/ribbons\/#d=1\.[\w-]+$/);
  assert.deepEqual(await decodeDesign(sharedFromHash(new URL(url).hash)), d);
  await assert.rejects(shareURL({ ...d, ribbons: Array(61).fill(d.ribbons[0]) }, url), /too large/);
});

test('an added ribbon takes its colors from the design’s palette', () => {
  const colors = ['#d2e288', '#4fa392'];
  const r = randomRibbon({ canvas: { width: 1200, height: 1500 }, ribbons: [{ colors }] });
  assert.ok(r.colors.includes('#f58466') || r.colors.includes('#fef385'));
});
