import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bundleGeometry, edgePrims, edgePathD, reversePrims, sliceEdge, bandPathD, foldingCorners, cross, sub, dist,
} from '../js/geometry.js';
import { sanitizeDesign, normalizeDesign, setPointScale, defaultVanishingPoint, isAimed } from '../js/state.js';
import { renderSVG, geometryFor, isTapered } from '../js/render.js';

const round = (r) => ({ type: 'round', radius: r });
const angle = { type: 'angle', radius: 0 };
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const closePt = (p, q, eps = 1e-6) => { close(p.x, q.x, eps); close(p.y, q.y, eps); };
const scaled = (pts, maxOffset, radiusBase = maxOffset) => bundleGeometry(pts, maxOffset, radiusBase, { scaled: true });

/** Distance from point p to the infinite line through a and b. */
const lineDist = (p, a, b) => Math.abs(cross(sub(b, a), sub(p, a))) / dist(a, b);

const bundle = (over = {}) => ({
  id: 'a', lineCount: 3, colors: ['#ff0000', '#00ff00', '#0000ff'], strokeWidth: 10, spacing: 5, cap: 'butt',
  knockout: false, perspective: true, taper: 'linear',
  points: [{ x: 0, y: 0 }, { x: 300, y: 0, corner: round(30) }, { x: 300, y: 300 }],
  ...over,
});
const design = (bundles, background = '#ffffff', vp = null) => ({ version: 1, canvas: { width: 400, height: 400, background }, vp, bundles });

test('perspective with every width at 100% renders exactly like no perspective', () => {
  const plain = bundle({ perspective: false, knockout: true, cap: 'round' });
  const persp = { ...plain, perspective: true, points: plain.points.map((p) => ({ ...p, scale: 1 })) };
  assert.equal(isTapered(persp), false);
  for (const bg of ['#ffffff', 'transparent']) {
    assert.equal(renderSVG(design([persp, { ...plain, id: 'b' }], bg)), renderSVG(design([plain, { ...plain, id: 'b' }], bg)));
  }
  // Scales are ignored while perspective is off.
  const off = { ...plain, points: plain.points.map((p) => ({ ...p, scale: 2 })) };
  assert.equal(renderSVG(design([off])), renderSVG(design([plain])));
});

test('linear taper on a straight bundle: edges sit at d × scale and all meet at one vanishing point', () => {
  const geom = scaled([{ x: 0, y: 0, scale: 1 }, { x: 400, y: 0, scale: 3 }], 20);
  const vp = { x: -200, y: 0 }; // where the width would reach zero
  for (const d of [-25, -10, 5, 25]) {
    const [l] = edgePrims(geom, d, 'linear');
    closePt(l.p0, { x: 0, y: d });
    closePt(l.p1, { x: 400, y: 3 * d });
    close(lineDist(vp, l.p0, l.p1), 0);
  }
});

test('smooth taper is an exact cubic that leaves and meets the centerline direction', () => {
  const geom = scaled([{ x: 0, y: 0, scale: 0.5 }, { x: 400, y: 0, scale: 2 }], 20);
  const [c] = edgePrims(geom, 10, 'smooth');
  assert.equal(c.kind, 'C');
  closePt(c.p0, { x: 0, y: 5 });
  closePt(c.p1, { x: 400, y: 20 });
  close(c.c1.y, c.p0.y); // horizontal tangents at both ends
  close(c.c2.y, c.p1.y);
  assert.match(edgePathD([c]), /^M0 5C/);
});

test('smooth taper into a rounded turn joins the concentric arc where the scale is constant', () => {
  const geom = scaled([
    { x: 0, y: 0, scale: 0.5 }, { x: 300, y: 0, scale: 1.5, corner: round(30) }, { x: 300, y: 300, scale: 1 },
  ], 20);
  const c = geom.corners[1];
  for (const d of [-20, 0, 20]) {
    const prims = edgePrims(geom, d, 'smooth');
    const i = prims.findIndex((p) => p.kind === 'A');
    assert.equal(prims[i - 1].kind, d ? 'C' : 'L'); // the centerline itself doesn't scale
    closePt(prims[i - 1].p1, prims[i].p0);
    close(prims[i].r, c.R - c.s * d * 1.5);
  }
});

test('linear taper fillets each edge tangent to both of its lines', () => {
  const geom = scaled([
    { x: 0, y: 0, scale: 2 }, { x: 300, y: 0, scale: 1, corner: round(30) }, { x: 300, y: 300, scale: 0.5 },
  ], 20);
  for (const d of [-20, 0, 20]) {
    const [inn, arc, out] = edgePrims(geom, d, 'linear');
    assert.equal(arc.kind, 'A');
    closePt(inn.p1, arc.p0);
    closePt(arc.p1, out.p0);
    close(lineDist(arc.c, inn.p0, inn.p1), arc.r);
    close(lineDist(arc.c, out.p0, out.p1), arc.r);
  }
  // The centerline's own fillet is unchanged by the taper.
  const [, arc0] = edgePrims(geom, 0, 'linear');
  close(arc0.r, geom.corners[1].R);
});

test('linear taper through an angled turn meets at the scaled miter point', () => {
  const geom = scaled([
    { x: 0, y: 0, scale: 3 }, { x: 300, y: 0, scale: 1, corner: angle }, { x: 300, y: 300, scale: 1 },
  ], 20);
  const [a, b] = edgePrims(geom, 10, 'linear');
  closePt(a.p1, { x: 290, y: 10 }); // inside of a clockwise turn, offset 10 × 1
  closePt(b.p0, a.p1);
  closePt(a.p0, { x: 0, y: 30 });
});

test('reversed edges and full slices trace the same path', () => {
  const geom = scaled([
    { x: 0, y: 0, scale: 0.5 }, { x: 300, y: 0, scale: 1.5, corner: round(30) },
    { x: 300, y: 300, scale: 1, corner: angle }, { x: 0, y: 300, scale: 2 },
  ], 20);
  for (const taper of ['linear', 'smooth']) {
    const e = edgePrims(geom, 15, taper);
    const back = reversePrims(reversePrims(e));
    assert.equal(edgePathD(back), edgePathD(e));
    assert.equal(edgePathD(sliceEdge(e, -1, Infinity)), edgePathD(e));
    closePt(reversePrims(e)[0].p0, e.at(-1).p1);
  }
});

test('slicing a smooth edge splits its cubic exactly', () => {
  const geom = scaled([{ x: 0, y: 0, scale: 0.5 }, { x: 400, y: 0, scale: 2 }], 20);
  const e = edgePrims(geom, 10, 'smooth');
  const [left] = sliceEdge(e, 0, 200);
  const [right] = sliceEdge(e, 200, 400);
  closePt(left.p1, right.p0);
  close(left.p1.x, 200);
  close(left.p1.y, 10 * 1.25); // smoothstep(0.5) = 0.5: halfway between 5 and 20
});

test('band outline closes with round caps at the local width', () => {
  const geom = scaled([{ x: 0, y: 0, scale: 1 }, { x: 400, y: 0, scale: 2 }], 20);
  const d = bandPathD(edgePrims(geom, -5), edgePrims(geom, 5), { capStart: 'round', capEnd: 'round' });
  assert.match(d, /^M0 -5L400 -10A10 10 0 0 1 400 10L0 5A5 5 0 0 1 0 -5Z$/);
});

test('fold detection uses the width at each corner', () => {
  const pts = (s) => [
    { x: 0, y: 0, scale: 1 }, { x: 300, y: 0, scale: s, corner: round(10) },
    { x: 300, y: 120, scale: s, corner: round(10) }, { x: 0, y: 120, scale: 1 },
  ];
  const b = bundle({ lineCount: 4, strokeWidth: 20, spacing: 10, colors: ['#000000', '#000000', '#000000', '#000000'] });
  assert.deepEqual(foldingCorners(geometryFor({ ...b, points: pts(0.5) })), []);
  assert.ok(foldingCorners(geometryFor({ ...b, points: pts(3) })).length > 0);
  // Without perspective the same points are judged at 100%.
  assert.deepEqual(foldingCorners(geometryFor({ ...b, perspective: false, points: pts(3) })), []);
});

test('tapered bundles render as filled bands, with knockout and masks', () => {
  const b = bundle({ knockout: true, cap: 'round', points: [
    { x: 0, y: 100, scale: 0.6 }, { x: 350, y: 100, scale: 1, corner: round(20) },
    { x: 350, y: 350, scale: 1.6, corner: round(20) }, { x: 200, y: 350, scale: 2, corner: round(20) },
    { x: 200, y: -50, scale: 0.8 },
  ] });
  for (const taper of ['linear', 'smooth']) {
    const svg = renderSVG(design([{ ...b, taper }]));
    assert.doesNotMatch(svg, /NaN|Infinity|stroke="#ff0000"/);
    assert.ok((svg.match(/fill="#ff0000"/g) || []).length > 1); // the crossing is redrawn on top
    const tr = renderSVG(design([{ ...b, taper }], 'transparent'));
    assert.match(tr, /-self-0-0/);
    assert.doesNotMatch(tr, /NaN|Infinity/);
  }
});

test('sanitizeDesign defaults and clamps the perspective fields', () => {
  const d = sanitizeDesign({ bundles: [{ points: [{ x: 0, y: 0, scale: 99 }, { x: 10, y: 0, scale: 'x' }, { x: 20, y: 0, scale: 0 }] }] });
  const [b] = d.bundles;
  assert.equal(b.perspective, false);
  assert.equal(b.taper, 'linear');
  assert.deepEqual(b.points.map((p) => p.scale), [4, 1, 0.05]);
  const s = sanitizeDesign({ bundles: [{ perspective: 1, taper: 'smooth', points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }] });
  assert.equal(s.bundles[0].perspective, true);
  assert.equal(s.bundles[0].taper, 'smooth');
});

// ---------------------------------------------------------------------------------------------
// Vanishing point

const aimedDesign = (vp, over = {}) => sanitizeDesign(design([bundle({
  aimVP: true, points: [{ x: 0, y: 0 }, { x: 300, y: 0, corner: round(30) }, { x: 300, y: 300 }], ...over,
})], '#ffffff', vp));

test('aimed widths are proportional to the distance from the vanishing point', () => {
  const d = aimedDesign({ x: 300, y: 900 });
  const [b] = d.bundles;
  assert.ok(isAimed(b, d));
  // The farthest point (0,0) keeps 100%; the others scale by distance.
  const far = Math.hypot(300, 900);
  close(b.points[0].scale, 1, 1e-3);
  close(b.points[1].scale, 900 / far, 1e-3);
  close(b.points[2].scale, 600 / far, 1e-3);
});

test('a straight bundle aimed at the vanishing point converges on it (linear taper)', () => {
  const vp = { x: 900, y: 0 };
  const d = aimedDesign(vp, { points: [{ x: 0, y: 0 }, { x: 600, y: 0 }] });
  const geom = geometryFor(d.bundles[0]);
  for (const off of [-20, -7.5, 7.5, 20]) {
    const [l] = edgePrims(geom, off, 'linear');
    close(lineDist(vp, l.p0, l.p1), 0, 0.05);
  }
});

test('moving the vanishing point or a turn updates the widths', () => {
  const d = aimedDesign({ x: 300, y: 900 });
  const before = d.bundles[0].points[2].scale;
  d.vp = { x: 300, y: 1500 };
  normalizeDesign(d);
  assert.ok(d.bundles[0].points[2].scale > before);
  d.bundles[0].points[2].y = 100;
  normalizeDesign(d);
  close(d.bundles[0].points[2].scale, d.bundles[0].vpK * 1400, 1e-3);
});

test('setting one width on an aimed bundle resizes it all, keeping proportions', () => {
  const d = aimedDesign({ x: 300, y: 900 });
  const [b] = d.bundles;
  const ratio = b.points[2].scale / b.points[0].scale;
  setPointScale(b, 0, 2, d);
  normalizeDesign(d);
  close(b.points[0].scale, 2, 1e-3);
  close(b.points[2].scale / b.points[0].scale, ratio, 1e-3);
  // Without aiming, it only changes that point.
  const free = sanitizeDesign(design([bundle()]));
  setPointScale(free.bundles[0], 1, 2, free);
  assert.deepEqual(free.bundles[0].points.map((p) => p.scale), [1, 2, 1]);
});

test('aiming needs perspective and a vanishing point; widths stay when it is turned off', () => {
  const d = aimedDesign({ x: 300, y: 900 });
  const kept = d.bundles[0].points.map((p) => p.scale);
  d.bundles[0].aimVP = false;
  d.vp = { x: 0, y: 0 };
  normalizeDesign(d);
  assert.deepEqual(d.bundles[0].points.map((p) => p.scale), kept);
  assert.equal(isAimed({ ...d.bundles[0], aimVP: true, perspective: false }, d), false);
  assert.equal(isAimed({ ...d.bundles[0], aimVP: true }, { ...d, vp: null }), false);
});

test('the default vanishing point sits beyond the narrower end', () => {
  const b = bundle({ points: [{ x: 0, y: 0, scale: 2 }, { x: 400, y: 0, scale: 1 }] });
  assert.deepEqual(defaultVanishingPoint(b), { x: 600, y: 0 });
  const c = bundle({ points: [{ x: 0, y: 0 }, { x: 0, y: 400 }] });
  assert.deepEqual(defaultVanishingPoint(c), { x: 0, y: -200 });
});

test('sanitizeDesign keeps a valid vanishing point and drops junk', () => {
  assert.deepEqual(sanitizeDesign({ vp: { x: '5', y: 7 }, bundles: [] }).vp, { x: 5, y: 7 });
  assert.equal(sanitizeDesign({ vp: { x: 'a', y: 1 }, bundles: [] }).vp, null);
  assert.equal(sanitizeDesign({ bundles: [] }).vp, null);
});
