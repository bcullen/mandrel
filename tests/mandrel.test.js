import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solveWraps, tangentBetween, wrapRadius, contactOffset, defaultWrapSide, tagWrap, wrapRun, wrapSiteFor } from '../js/mandrel.js';
import { sanitizeDesign, normalizeDesign, wrapFailures, carryMandrels, update, init, getDesign } from '../js/state.js';
import { geometryFor, bundleFolds, renderSVG, maxOffset } from '../js/render.js';
import { dist, nearestPointOnPolyline, rotatePoints, flipPoints, cross, sub } from '../js/geometry.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const lineDist = (p, a, b) => Math.abs(cross(sub(b, a), sub(p, a))) / dist(a, b);

const bundle = (points, over = {}) => ({
  id: 'a', lineCount: 3, colors: ['#ff0000', '#00ff00', '#0000ff'], strokeWidth: 10, spacing: 5, cap: 'butt',
  knockout: false, radiusAtEdge: false, perspective: false, taper: 'linear', aimVP: false, vpK: 0,
  points: points.map((p) => ({ corner: { type: 'round', radius: 20 }, scale: 1, ...p })),
  ...over,
});
const M = { id: 'm1', x: 200, y: 200, d: 100 };

/** Every wrapped fillet is centered on the mandrel, with the inner edge touching it. */
function assertHugs(b, m) {
  const geom = geometryFor(b);
  const inner = maxOffset(b) + b.strokeWidth / 2;
  let wrapped = 0;
  b.points.forEach((p, i) => {
    if (!p.wrap) return;
    wrapped++;
    const c = geom.corners[i];
    assert.equal(c.kind, 'round');
    assert.ok(!c.clamped, 'fillet was clamped');
    close(c.R - inner, m.d / 2, 1e-6); // inside edge of the innermost line sits on the mandrel
    // The fillet's center (tangent point + R along the inward normal) is the mandrel's center.
    const n = { x: -geom.dirs[i - 1].y * c.s, y: geom.dirs[i - 1].x * c.s };
    close(c.T1.x + n.x * c.R, m.x, 1e-6);
    close(c.T1.y + n.y * c.R, m.y, 1e-6);
  });
  assert.ok(wrapped > 0);
  assert.equal(bundleFolds(b), false);
}

test('tangentBetween: point to circle and circle to point', () => {
  const C = { c: { x: 0, y: 0 }, r: 10, s: 1 };
  const P = { c: { x: -50, y: 0 }, r: 0, s: 0 };
  const t = tangentBetween(P, C);
  close(dist(t.b, C.c), 10);
  // Tangent: the radius to the touch point is perpendicular to the line.
  const u = sub(t.b, t.a);
  close(u.x * (t.b.x - C.c.x) + u.y * (t.b.y - C.c.y), 0, 1e-9);
  // Center on the right of travel (+normal in SVG's y-down space).
  assert.ok(cross(u, sub(C.c, t.a)) > 0);
  assert.equal(tangentBetween({ c: { x: 5, y: 0 }, r: 0, s: 0 }, C), null); // point inside
});

test('a straight bundle wraps round the far side of a mandrel beside it', () => {
  const b = bundle([{ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 400, y: 100 }]);
  const m = { ...M, y: 140 };
  tagWrap(b, 1, m);
  assert.equal(b.points[1].wrap.s, -1); // mandrel below: bend down under it
  assert.ok(solveWraps(b, [m]));
  assert.equal(b.points[0].x, 0);
  assert.equal(b.points[b.points.length - 1].x, 400);
  for (const p of b.points.slice(1, -1)) assert.ok(p.y > 140);
  assertHugs(b, m);
});

test('wraps of more than 90° split into several turns, all hugging the mandrel', () => {
  // In from the upper right and out to the lower right. The default side goes round the left of the
  // mandrel (under 180°); the other side loops right round it.
  const b = bundle([{ x: 320, y: 90 }, { x: 100, y: 200 }, { x: 320, y: 310 }]);
  tagWrap(b, 1, M);
  assert.equal(b.points[1].wrap.s, -1);
  b.points[1].wrap.s = 1;
  assert.ok(solveWraps(b, [M]));
  assert.ok(b.points.length >= 5, `expected the arc split, got ${b.points.length - 2} turns`);
  assertHugs(b, M);
  const run = wrapRun(b.points, 1);
  assert.deepEqual(run, [1, b.points.length - 2]);
  // Solving again changes nothing.
  const again = structuredClone(b);
  solveWraps(again, [M]);
  assert.deepEqual(again.points, b.points);
});

test('inner radius at edge: the stored radius is exactly the mandrel radius', () => {
  const b = bundle([{ x: 0, y: 100 }, { x: 300, y: 200 }, { x: 0, y: 300 }], { radiusAtEdge: true });
  tagWrap(b, 1, M);
  solveWraps(b, [M]);
  for (const p of b.points.filter((q) => q.wrap)) close(p.corner.radius, 50);
  assertHugs(b, M);
});

test('S-bend: a bundle runs from one mandrel to the next along their common tangent', () => {
  const m1 = { id: 'm1', x: 200, y: 200, d: 80 };
  const m2 = { id: 'm2', x: 500, y: 200, d: 80 };
  const b = bundle([{ x: 0, y: 80 }, { x: 200, y: 300 }, { x: 500, y: 100 }, { x: 700, y: 320 }]);
  b.points[1].wrap = { m: 'm1', s: 1 };
  b.points[2].wrap = { m: 'm2', s: -1 };
  assert.ok(solveWraps(b, [m1, m2]));
  const geom = geometryFor(b);
  // The segment from the last turn on m1 to the first on m2 is tangent to both circles' paths.
  const i = b.points.findIndex((p) => p.wrap?.m === 'm2');
  const R = wrapRadius(b, m1);
  close(lineDist(m1, b.points[i - 1], b.points[i]), R, 1e-6);
  close(lineDist(m2, b.points[i - 1], b.points[i]), R, 1e-6);
  assert.equal(bundleFolds(b), false);
  assert.ok(geom.corners.every((c) => !c || !c.clamped));
});

test('a wrap that cannot be solved leaves the points unchanged', () => {
  const b = bundle([{ x: 190, y: 200 }, { x: 300, y: 300 }, { x: 400, y: 100 }]);
  b.points[1].wrap = { m: 'm1', s: 1 };
  const before = structuredClone(b.points);
  assert.equal(solveWraps(b, [M]), false);
  assert.deepEqual(b.points, before);
});

test('sanitize keeps mandrels and wraps; a deleted mandrel lets go of its bundles', () => {
  const raw = {
    canvas: { width: 800, height: 600, background: '#ffffff' },
    mandrels: [M, { x: 'nope' }],
    bundles: [bundle([{ x: 0, y: 100 }, { x: 300, y: 200, wrap: { m: 'm1', s: 1 } }, { x: 0, y: 300 }])],
  };
  const d = sanitizeDesign(raw);
  assert.equal(d.mandrels.length, 1);
  assert.ok(d.bundles[0].points.filter((p) => p.wrap).length >= 2);
  assertHugs(d.bundles[0], d.mandrels[0]);
  const n = d.bundles[0].points.length;
  d.mandrels = [];
  normalizeDesign(d);
  assert.equal(d.bundles[0].points.length, n);
  assert.ok(d.bundles[0].points.every((p) => !p.wrap));
  // Mandrels are never exported.
  assert.ok(!renderSVG(sanitizeDesign(raw)).includes('m1'));
});

test('the store refuses an edit that would pull a wrap off its mandrel', () => {
  init({
    canvas: { width: 800, height: 600, background: '#ffffff' },
    mandrels: [M],
    bundles: [bundle([{ x: 0, y: 100 }, { x: 300, y: 200, wrap: { m: 'm1', s: 1 } }, { x: 0, y: 300 }])],
  });
  const ok = update((d) => { d.bundles[0].points[0] = { ...d.bundles[0].points[0], x: 200, y: 200 }; });
  assert.equal(ok, false);
  assert.equal(getDesign().bundles[0].points[0].x, 0);
  assert.equal(wrapFailures(getDesign()), 0);
  // Moving the mandrel re-solves the wrap round it.
  assert.ok(update((d) => { d.mandrels[0].x = 230; d.mandrels[0].d = 60; }));
  assertHugs(getDesign().bundles[0], getDesign().mandrels[0]);
});

test('rotating or flipping a bundle carries its mandrels, and the wrap still hugs', () => {
  for (const op of ['rotate', 'flip']) {
    const d = sanitizeDesign({
      canvas: { width: 800, height: 600, background: '#ffffff' },
      mandrels: [M],
      bundles: [bundle([{ x: 0, y: 100 }, { x: 300, y: 200, wrap: { m: 'm1', s: 1 } }, { x: 0, y: 300 }])],
    });
    const b = d.bundles[0];
    const before = b.points.length;
    const c = { x: 150, y: 200 };
    if (op === 'rotate') {
      rotatePoints(b.points, 30, c);
      carryMandrels(d, b, (q) => rotatePoints([q], 30, c)[0]);
    } else {
      flipPoints(b.points, 'x', c);
      carryMandrels(d, b, (q) => flipPoints([q], 'x', c)[0], { mirror: true });
    }
    normalizeDesign(d);
    assert.equal(b.points.length, before);
    assertHugs(b, d.mandrels[0]);
  }
});

test('wrapSiteFor picks the nearest turn, or a spot on a segment, never an end', () => {
  const b = bundle([{ x: 0, y: 100 }, { x: 400, y: 100 }, { x: 400, y: 400 }]);
  assert.deepEqual(wrapSiteFor(b, { x: 360, y: 140, d: 40 }, nearestPointOnPolyline), { index: 1, insert: null });
  const mid = wrapSiteFor(b, { x: 200, y: 150, d: 40 }, nearestPointOnPolyline);
  assert.equal(mid.index, 1);
  close(mid.insert.point.x, 200);
  assert.equal(wrapSiteFor(b, { x: -50, y: 100, d: 40 }, nearestPointOnPolyline), null);
  assert.equal(defaultWrapSide(b.points, 1, { x: 380, y: 120 }), 1);
});

test('perspective: a wrap keeps one width all round and its inner edge still touches', () => {
  const b = bundle([{ x: 0, y: 100, scale: 1 }, { x: 300, y: 200, scale: 0.6 }, { x: 0, y: 300, scale: 1 }], { perspective: true });
  tagWrap(b, 1, M);
  assert.ok(solveWraps(b, [M]));
  const run = b.points.filter((p) => p.wrap);
  assert.ok(run.every((p) => p.scale === 0.6));
  const geom = geometryFor(b);
  b.points.forEach((p, i) => {
    if (p.wrap) close(geom.corners[i].R - contactOffset(b, 0.6), 50, 1e-6);
  });
});
