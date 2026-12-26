import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandStops, bandEnds, bandPath, lengthScale, linePoints, curve, seeded } from '../js/geometry.js';
import { blendColors } from '../js/color.js';
import { SEQUENCES } from '../js/palettes.js';
import { randomDesign } from '../js/random.js';
import { renderSVG, ribbonBands } from '../js/render.js';
import { sanitizeDesign, LIMITS } from '../js/state.js';
import * as store from '../js/state.js';

const st = (ax, ay, bx, by) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by } });
const stations = [st(0, 0, 0, 100), st(100, 40, 100, 60), st(200, 90, 200, 10), st(300, 0, 310, 120)]; // pinch, then twist
const ribbon = (extra = {}) => ({ id: 'r', stations, bands: 3, variation: 0.5, seed: 4, colors: ['#ff0000', '#0000ff'], ...extra });

const at = ([p, c1, c2, q], t, k) =>
  (1 - t) ** 3 * p[k] + 3 * (1 - t) ** 2 * t * c1[k] + 3 * (1 - t) * t ** 2 * c2[k] + t ** 3 * q[k];

test('band stops run from 0 to 1, in order, and depend only on the seed', () => {
  for (const bands of [1, 2, 14, 40]) {
    const s = bandStops({ bands, variation: 1, seed: 9 });
    assert.equal(s.length, bands + 1);
    assert.equal(s[0], 0);
    assert.equal(s[bands], 1);
    for (let i = 1; i <= bands; i++) assert.ok(s[i] > s[i - 1]);
    assert.deepEqual(s, bandStops({ bands, variation: 1, seed: 9 }));
  }
  assert.notDeepEqual(bandStops({ bands: 5, variation: 1, seed: 1 }), bandStops({ bands: 5, variation: 1, seed: 2 }));
});

test('no variation gives equal bands', () => {
  bandStops({ bands: 4, variation: 0, seed: 3 }).forEach((v, i) => assert.ok(Math.abs(v - i / 4) < 1e-12));
});

test('a line across the ribbon is an exact blend of its edges, through pinches and twists', () => {
  const [a, b, mid] = [0, 1, 0.3].map((t) => curve(linePoints(stations, t)));
  for (let i = 0; i < 3; i++) for (const t of [0, 0.25, 0.6, 1]) for (const k of ['x', 'y']) {
    assert.ok(Math.abs(at(mid[i], t, k) - (0.7 * at(a[i], t, k) + 0.3 * at(b[i], t, k))) < 1e-9);
  }
});

test('neighboring bands share their boundary', () => {
  // The far side of one band is drawn backwards; its control points are the next one's near side.
  // (after the Q's own control point).
  const sides = (d) => d.split('Q').map((part) => part.match(/-?[\d.]+ -?[\d.]+/g));
  const [first, second] = ribbonBands(ribbon()).map((b) => sides(b.d));
  assert.deepEqual(first[1].slice(1).reverse(), second[0]);
});

test('without outlines each band runs under the next, but not past the ribbon', () => {
  const plain = ribbonBands(ribbon());
  const over = ribbonBands(ribbon(), { overlap: true });
  assert.notEqual(over[0].d, plain[0].d);
  assert.equal(over[2].d, plain[2].d);
});

test('steps stagger the ends within their range, and none means none', () => {
  assert.deepEqual(bandEnds({ bands: 5, steps: 0, seed: 3 }), [1, 1, 1, 1, 1]);
  assert.deepEqual(bandEnds({ bands: 5, seed: 3 }), [1, 1, 1, 1, 1]);
  for (let seed = 0; seed < 50; seed++) {
    const ends = bandEnds({ bands: 12, steps: 0.3, seed });
    assert.equal(ends.length, 12);
    assert.ok(ends.every((e) => e >= 0.7 && e <= 1));
    assert.ok(new Set(ends).size >= 4);
  }
});

test('ends are measured along the ribbon', () => {
  const flat = [st(0, 0, 0, 10), st(35, 0, 35, 10), st(100, 0, 100, 10)];
  const cut = lengthScale(flat);
  assert.equal(cut(1), 2);
  const x = Number(bandPath(flat, 0, 1, cut(0.5)).match(/Q[-\d.]+ [-\d.]+ ([\d.]+)/)[1]);
  assert.ok(Math.abs(x - 50) < 0.5, `cut at ${x}`);
  assert.equal(lengthScale([st(5, 5, 5, 5), st(5, 5, 5, 5)])(0.5), 1);
});

test('ends are rounded about the point the ribbon fans out from', () => {
  const deg = Math.PI / 180;
  const ray = (angle, d) => ({ x: d * Math.cos(angle * deg), y: d * Math.sin(angle * deg) });
  const ends = (list, end) => [0, 0.2, 0.5, 0.9].map((t) => {
    const [, x, y] = bandPath(list, t, 1, end).split('Q')[0].match(/(-?[\d.]+) (-?[\d.]+)$/);
    return Math.hypot(x, y);
  });
  for (const [from, to] of [[-30, 30], [30, -30], [10, 60]]) {
    const fan = [100, 200, 300].map((d) => ({ a: ray(from, d), b: ray(to, d) }));
    // Partway along, and at the very end, where it has to reach past the last station.
    for (const [end, radius] of [[1, 200], [2, 300]]) {
      for (const d of ends(fan, end)) assert.ok(Math.abs(d - radius) < 0.5, `${d} is not ${radius}`);
    }
    // Closing in instead: hollow, but still about the same point.
    for (const d of ends(fan.toReversed(), 1)) assert.ok(Math.abs(d - 200) < 0.5, `${d} is not 200`);
  }
});

test('fully stepped ribbons still draw something valid', () => {
  for (let seed = 0; seed < 50; seed++) {
    for (const overlap of [false, true]) {
      for (const b of ribbonBands(ribbon({ bands: 12, steps: 1, seed }), { overlap })) {
        assert.match(b.d, /^M[-\d. CQ]+Z$/);
      }
    }
  }
  const flat = [st(0, 0, 0, 10), st(100, 0, 100, 10)];
  assert.equal(bandPath(flat, 0, 1, 0), '');
});

test('without outlines, stepped bands only run under neighbors at least as long', () => {
  const across = [st(0, 0, 0, 1000), st(500, 0, 500, 1000)]; // y / 1000 is the fraction across
  const r = ribbon({ stations: across, bands: 12, steps: 0.6 });
  const [stops, ends] = [bandStops(r), bandEnds(r)];
  const span = (d) => { const y = d.match(/-?[\d.]+ -?[\d.]+/g).map((p) => Number(p.split(' ')[1])); return [Math.min(...y), Math.max(...y)]; };
  const plain = ribbonBands(r).map((b) => span(b.d));
  const over = ribbonBands(r, { overlap: true }).map((b) => span(b.d));
  let extended = 0;
  plain.forEach(([lo, hi], k) => {
    const i = stops.findIndex((s) => Math.abs(s * 1000 - lo) < 0.01);
    if (over[k][0] < lo - 0.01) { extended++; assert.ok(ends[i - 1] >= ends[i]); }
    if (over[k][1] > hi + 0.01) { extended++; assert.ok(ends[i + 1] >= ends[i]); }
  });
  assert.equal(extended, 11, 'every shared boundary is covered once');
});

test('blended colors keep the end stops and fill in between', () => {
  const c = blendColors(['#ff0000', '#0000ff'], 5);
  assert.equal(c[0], '#ff0000');
  assert.equal(c[4], '#0000ff');
  assert.equal(new Set(c).size, 5);
  assert.deepEqual(blendColors(['#123456'], 3), ['#123456', '#123456', '#123456']);
  assert.deepEqual(blendColors(['#123456', '#ffffff'], 1), ['#123456']);
  for (const s of SEQUENCES) for (const x of [...s.colors, ...blendColors(s.colors, 40)]) assert.match(x, /^#[0-9a-f]{6}$/);
});

test('random designs are well-formed, repeatable and cover the canvas', () => {
  const inside = (poly, x, y) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [p, q] = [poly[i], poly[j]];
      if ((p.y > y) !== (q.y > y) && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) hit = !hit;
    }
    return hit;
  };
  const trace = (pts) => curve(pts).flatMap((c) => Array.from({ length: 16 }, (_, i) => ({ x: at(c, i / 15, 'x'), y: at(c, i / 15, 'y') })));
  let bare = 0;
  let total = 0;
  for (let seed = 0; seed < 150; seed++) {
    const [w, h] = [[1200, 1400], [1600, 900], [800, 2400]][seed % 3];
    const d = randomDesign(w, h, { rng: seeded(seed) });
    assert.deepEqual(sanitizeDesign(d), d);
    const shapes = d.ribbons.map((r) => [...trace(linePoints(r.stations, 0)), ...trace(linePoints(r.stations, 1)).reverse()]);
    for (let i = 0.5; i < 20; i++) for (let j = 0.5; j < 20; j++) {
      total++;
      if (!shapes.some((s) => inside(s, (w * i) / 20, (h * j) / 20))) bare++;
    }
  }
  assert.ok(bare / total < 0.002, `${((100 * bare) / total).toFixed(2)}% of the canvas is bare`);
});

test('hostile designs are made safe', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const d = sanitizeDesign({
    canvas: { width: 1e9, height: 'x', background: evil },
    outline: { on: true, width: 1e9, color: evil },
    ribbons: [null, 7, { stations: [stations[0]] },
      ribbon({ id: evil, name: evil, bands: 1e9, variation: -4, seed: -1, colors: [evil, ...Array(99).fill('#ffffff')], stations: Array(50).fill(st(1e300, 0, 0, -1e300)) }),
      ribbon(), ribbon(), ribbon({ id: 'r-2' })],
  });
  assert.equal(d.ribbons.length, 4);
  const [r] = d.ribbons;
  assert.match(r.id, /^[\w-]+$/);
  assert.equal(r.bands, LIMITS.bands[1]);
  assert.equal(r.stations.length, LIMITS.stations[1]);
  assert.equal(r.stations[0].a.x, 100000);
  assert.equal(r.colors.length, LIMITS.colors);
  assert.equal(new Set(d.ribbons.map((x) => x.id)).size, 4);
  assert.doesNotMatch(renderSVG(d), /onerror|NaN|Infinity/);
  for (const junk of [null, 7, 'x', [], { ribbons: {} }]) assert.deepEqual(sanitizeDesign(junk).ribbons, []);
});

test('hidden ribbons and a transparent background are left out of the SVG', () => {
  const svg = renderSVG(sanitizeDesign({ canvas: { background: 'transparent' }, ribbons: [ribbon({ hidden: true }), ribbon({ id: 'shown' })] }));
  assert.match(svg, /ribbon-shown/);
  assert.doesNotMatch(svg, /ribbon-r"/);
  assert.doesNotMatch(svg, /<rect[^>]*fill=/);
});

test('the store undoes edits and drops selections that are gone', () => {
  store.init({ ribbons: [ribbon()] });
  store.setUI({ ribbonId: 'r', stationIndex: 3 });
  store.update((d) => { d.ribbons[0].stations.pop(); });
  assert.deepEqual(store.getUI(), { ribbonId: 'r', stationIndex: null });
  store.replace({ ribbons: [] });
  assert.equal(store.getUI().ribbonId, null);
  store.undo();
  store.undo();
  assert.equal(store.getDesign().ribbons[0].stations.length, 4);
});
