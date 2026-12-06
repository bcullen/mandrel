import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bundleGeometry, offsetPathD, foldingCorners, flipPoints, rotatePoints, buildOffsetPath, nearestPointOnPolyline, miterOffset, normal,
} from '../js/geometry.js';
import { sanitizeDesign } from '../js/state.js';
import { renderSVG, bundleOffsets, geometryFor } from '../js/render.js';
import { randomDesign } from '../js/random.js';

const round = (p) => ({ type: 'round', radius: p });
const angle = { type: 'angle', radius: 0 };

/** Parse an M/L/A path into commands with numeric args. */
function parse(d) {
  return [...d.matchAll(/([MLA])([^MLA]*)/g)].map(([, cmd, args]) => ({
    cmd, n: args.trim().split(/[\s,]+/).map(Number),
  }));
}

test('straight segment offsets are parallel at the right distance', () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
  assert.equal(buildOffsetPath(pts, 10), 'M0 10L100 10');
  assert.equal(buildOffsetPath(pts, -10), 'M0 -10L100 -10');
});

test('normal points right of travel in y-down space', () => {
  assert.deepEqual(normal({ x: 1, y: 0 }), { x: -0, y: 1 });
});

test('90° clockwise turn: concentric arcs, inner gets smaller radius, sweep=1', () => {
  // right, then down (clockwise on screen)
  const pts = [{ x: 0, y: 0 }, { x: 200, y: 0, corner: round(20) }, { x: 200, y: 200 }];
  const geom = bundleGeometry(pts, 10);
  const c = geom.corners[1];
  assert.equal(c.kind, 'round');
  assert.equal(c.s, 1);
  assert.ok(Math.abs(c.R - 30) < 1e-9);
  const inner = parse(offsetPathD(geom, 10)); // +normal is the inside of a clockwise turn
  const outer = parse(offsetPathD(geom, -10));
  const arcIn = inner.find((x) => x.cmd === 'A');
  const arcOut = outer.find((x) => x.cmd === 'A');
  assert.equal(arcIn.n[0], 20);
  assert.equal(arcOut.n[0], 40);
  assert.equal(arcIn.n[4], 1);
  // inner arc ends on the offset of the second segment (x = 200 - 10)
  assert.equal(arcIn.n[5], 190);
});

test('90° counter-clockwise turn uses sweep=0 and mirrored radii', () => {
  const pts = [{ x: 0, y: 0 }, { x: 200, y: 0, corner: round(20) }, { x: 200, y: -200 }];
  const geom = bundleGeometry(pts, 10);
  assert.equal(geom.corners[1].s, -1);
  const arc = parse(offsetPathD(geom, -10)).find((x) => x.cmd === 'A');
  assert.equal(arc.n[0], 20); // -normal is now the inside
  assert.equal(arc.n[4], 0);
});

test('inner radius >= 0 keeps every line radius non-negative', () => {
  const pts = [{ x: 0, y: 0 }, { x: 500, y: 0, corner: round(0) }, { x: 500, y: 500 }];
  const max = 50;
  const geom = bundleGeometry(pts, max);
  for (const d of [-50, -25, 0, 25, 50]) {
    const arcs = parse(offsetPathD(geom, d)).filter((x) => x.cmd === 'A');
    for (const a of arcs) assert.ok(a.n[0] > 0);
  }
  // Innermost line has zero radius, so it becomes a sharp corner with no arc.
  assert.equal(parse(offsetPathD(geom, 50)).filter((x) => x.cmd === 'A').length, 0);
});

test('radiusAtEdge measures the inner radius on the innermost line\'s inside edge', () => {
  const pts = [{ x: 0, y: 0 }, { x: 400, y: 0, corner: round(12) }, { x: 400, y: 400 }];
  const b = { lineCount: 3, strokeWidth: 20, spacing: 10, colors: ['#000000', '#000000', '#000000'], points: pts };
  const arcAt = (geom, d) => parse(offsetPathD(geom, d)).find((x) => x.cmd === 'A');
  // Default: centre of the innermost line (offset +30) has radius 12, so its inside edge is sharp.
  const center = geometryFor(b);
  assert.equal(arcAt(center, 30).n[0], 12);
  // At edge: innermost centre radius = 12 + strokeWidth / 2, inside edge radius = 12.
  const edge = geometryFor({ ...b, radiusAtEdge: true });
  assert.equal(arcAt(edge, 30).n[0], 22);
  assert.equal(edge.corners[1].effectiveInnerRadius, 12);
  // The flag survives sanitizing.
  const d = sanitizeDesign({ bundles: [{ ...b, radiusAtEdge: true }] });
  assert.equal(d.bundles[0].radiusAtEdge, true);
});

test('fillets are clamped on short segments', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 100, y: 0, corner: round(200) },
    { x: 100, y: 60, corner: round(200) },
    { x: 0, y: 60 },
  ];
  const geom = bundleGeometry(pts, 0);
  const [c1, c2] = [geom.corners[1], geom.corners[2]];
  assert.ok(c1.clamped && c2.clamped);
  assert.ok(c1.t + c2.t <= 60 + 1e-9);
  assert.ok(c1.R < 200);
});

test('45° angled turn: miter point is the intersection of the offset lines', () => {
  const s = Math.SQRT1_2;
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0, corner: angle }, { x: 100 + 100 * s, y: 100 * s }];
  const d = 10;
  const cmds = parse(buildOffsetPath(pts, d, 10));
  const miter = cmds[1].n;
  // On offset of seg 1: y = d
  assert.ok(Math.abs(miter[1] - d) < 0.01);
  // On offset of seg 2: distance from the line through (100,0) with dir (s,s) equals d
  const v = { x: miter[0] - 100, y: miter[1] };
  const distToLine = Math.abs(v.x * s - v.y * s);
  assert.ok(Math.abs(distToLine - d) < 0.02);
});

test('90° miter offset', () => {
  const m = miterOffset({ x: 0, y: 1 }, { x: -1, y: 0 }, 10);
  assert.deepEqual(m, { x: -10, y: 10 });
});

test('nearestPointOnPolyline', () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
  const r = nearestPointOnPolyline(pts, { x: 110, y: 60 });
  assert.equal(r.index, 1);
  assert.deepEqual(r.point, { x: 100, y: 60 });
  assert.equal(r.dist, 10);
});

test('bundle offsets are symmetric and evenly spaced', () => {
  assert.deepEqual(bundleOffsets({ lineCount: 3, strokeWidth: 10, spacing: 4 }), [-14, 0, 14]);
});

test('random designs sanitize cleanly and render valid-looking SVG', () => {
  for (let i = 0; i < 50; i++) {
    const d = sanitizeDesign(randomDesign(1600, 900));
    assert.ok(d.bundles.length >= 1);
    for (const b of d.bundles) {
      assert.ok(b.lineCount >= 3 && b.lineCount <= 6);
      assert.equal(b.colors.length, b.lineCount);
      assert.ok(b.points.length >= 3);
    }
    const svg = renderSVG(d);
    assert.match(svg, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
});

test('transparent background with knockout uses masks', () => {
  const d = sanitizeDesign(randomDesign(800, 600));
  d.canvas.background = 'transparent';
  d.bundles.push({ ...structuredClone(d.bundles[0]), id: 'top', knockout: true });
  const svg = renderSVG(d);
  assert.match(svg, /<mask /);
  assert.doesNotMatch(svg, /<rect width="800"/);
});

test('sanitizeDesign rejects junk', () => {
  const d = sanitizeDesign({ canvas: { width: 'x', background: 'red;' }, bundles: [{ points: [{ x: 1 }] }] });
  assert.equal(d.canvas.width, 1600);
  assert.equal(d.canvas.background, '#f6ecd9');
  assert.equal(d.bundles.length, 0);
});

test('flipPoints mirrors about the bounding-box center', () => {
  const pts = [{ x: 0, y: 0 }, { x: 100, y: 20 }, { x: 40, y: 80 }];
  flipPoints(pts, 'x');
  assert.deepEqual(pts.map((p) => [p.x, p.y]), [[100, 0], [0, 20], [60, 80]]);
  flipPoints(pts, 'y');
  assert.deepEqual(pts.map((p) => [p.x, p.y]), [[100, 80], [0, 60], [60, 0]]);
});

test('rotatePoints turns about the center and keeps distances', () => {
  const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
  rotatePoints(pts, 90); // clockwise on screen (y down)
  assert.deepEqual(pts.map((p) => [p.x, p.y]), [[100, -100], [100, 100]]);
  rotatePoints(pts, 15);
  rotatePoints(pts, -15);
  assert.deepEqual(pts.map((p) => [p.x, p.y]), [[100, -100], [100, 100]]);
});

test('a hairpin too tight for the bundle is reported as folding', () => {
  const pts = [{ x: 0, y: 0 }, { x: 300, y: 0, corner: round(10) }, { x: 300, y: 40, corner: round(10) }, { x: 0, y: 40 }];
  const b = { lineCount: 4, strokeWidth: 20, spacing: 10, colors: ['#000000', '#000000', '#000000', '#000000'], points: pts };
  assert.ok(foldingCorners(geometryFor(b)).length > 0); // 40px apart, bundle is 110px wide
  const wide = { ...b, points: pts.map((p) => ({ ...p, y: p.y ? 200 : 0 })) };
  assert.deepEqual(foldingCorners(geometryFor(wide)), []);
  assert.ok(foldingCorners(geometryFor({ ...b, lineCount: 1 })).length === 0); // a single line can't fold
});

test('a sharp reversal folds; a bevelled angle turn folds', () => {
  const rev = [{ x: 0, y: 0 }, { x: 300, y: 0, corner: round(20) }, { x: 0, y: 30 }];
  assert.deepEqual(foldingCorners(bundleGeometry(rev, 30)), [1]);
  const ang = [{ x: 0, y: 0 }, { x: 300, y: 0, corner: { type: 'angle' } }, { x: 0, y: 30 }];
  assert.deepEqual(foldingCorners(bundleGeometry(ang, 30)), [1]);
});

test('clamping keeps a small fillet above its minimum next to a large one', () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 200, y: 0, corner: round(1000) },
    { x: 200, y: 120, corner: round(0) },
    { x: 400, y: 120 },
  ];
  const geom = bundleGeometry(pts, 30);
  // Corner 2 wants R = 30 (its minimum); corner 1 gives up the rest of the 120px segment.
  assert.ok(Math.abs(geom.corners[2].R - 30) < 1e-9);
  assert.ok(Math.abs(geom.corners[1].t + geom.corners[2].t - 120) < 1e-9);
  assert.deepEqual(foldingCorners(geom), []);
});

test('store.update rolls back a change its validator rejects', async () => {
  const store = await import('../js/state.js');
  const { noNewFold } = await import('../js/render.js');
  store.init({ bundles: [{ id: 'a', lineCount: 4, strokeWidth: 20, spacing: 10, points: [
    { x: 0, y: 0 }, { x: 300, y: 0, corner: round(10) }, { x: 300, y: 300, corner: round(10) }, { x: 0, y: 300 },
  ] }] });
  const ok = store.update((d) => { d.bundles[0].points[2].y = 40; }, { validate: noNewFold(store.getDesign(), 'a') });
  assert.equal(ok, false);
  assert.equal(store.getDesign().bundles[0].points[2].y, 300);
  assert.equal(store.canUndo(), false);
});

test('a full slice traces the same line as offsetPathD', async () => {
  const { offsetPrims, slicePathD } = await import('../js/geometry.js');
  const pts = [{ x: 0, y: 0 }, { x: 300, y: 0, corner: round(30) }, { x: 300, y: 300, corner: angle }, { x: 0, y: 300 }];
  const geom = bundleGeometry(pts, 20);
  for (const d of [-20, 0, 20]) {
    const full = parse(offsetPathD(geom, d));
    const sliced = parse(slicePathD(offsetPrims(geom, d), -1, Infinity));
    // Same arcs and the same end points (the slice may repeat a point with an extra L).
    assert.deepEqual(sliced.filter((c) => c.cmd === 'A'), full.filter((c) => c.cmd === 'A'));
    assert.deepEqual(sliced[0], full[0]);
    assert.deepEqual(sliced.at(-1), full.at(-1));
  }
});

test('self-overlap: a loop that crosses itself is found, a plain turn is not', async () => {
  const { selfOverlapPieces } = await import('../js/geometry.js');
  const turn = bundleGeometry([{ x: 0, y: 0 }, { x: 400, y: 0, corner: round(20) }, { x: 400, y: 400 }], 20);
  assert.equal(selfOverlapPieces(turn, 60).pieces.length, 0);
  // Right, down, left, then up across the first leg.
  const loop = bundleGeometry([
    { x: 0, y: 100 }, { x: 400, y: 100, corner: round(20) }, { x: 400, y: 400, corner: round(20) },
    { x: 200, y: 400, corner: round(20) }, { x: 200, y: -100 },
  ], 20);
  const { pieces } = selfOverlapPieces(loop, 60);
  assert.ok(pieces.length >= 1);
  // The redraw sits on the last leg, around where it crosses y = 100.
  const sCross = 400 + 300 + 200 + 300; // roughly, ignoring fillets
  assert.ok(pieces.some((p) => p.a < sCross && p.b > sCross - 200));
});

test('knockout on a self-crossing bundle redraws the crossing on top', () => {
  const b = {
    id: 'x', lineCount: 3, colors: ['#ff0000', '#00ff00', '#0000ff'], strokeWidth: 10, spacing: 5, cap: 'butt', knockout: true,
    points: [{ x: 0, y: 100 }, { x: 400, y: 100, corner: round(20) }, { x: 400, y: 400, corner: round(20) },
      { x: 200, y: 400, corner: round(20) }, { x: 200, y: -100 }],
  };
  const design = { version: 1, canvas: { width: 500, height: 500, background: '#ffffff' }, bundles: [b] };
  const plain = renderSVG({ ...design, bundles: [{ ...b, knockout: false }] });
  const ko = renderSVG(design);
  assert.ok((ko.match(/stroke="#ff0000"/g) || []).length > (plain.match(/stroke="#ff0000"/g) || []).length);
  const tr = renderSVG({ ...design, canvas: { ...design.canvas, background: 'transparent' } });
  assert.match(tr, /-self-0-0/);
});
