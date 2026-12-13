// Mandrels: circles on the stage that a bundle can be wrapped around, like bending wire round a
// former. Pure math (no DOM), so it can be unit tested in Node.
//
// A wrapped turn is a run of consecutive points tagged `wrap: { m: mandrelId, s: ±1 }` (s = +1 when
// the mandrel is on the right of travel, i.e. the bundle turns clockwise on screen). solveWraps
// rebuilds every run from its neighbours: the straight segments leading in and out become exact
// tangents of the circle the centerline follows round the mandrel, and the arc between them is
// split into rounded turns of at most 90° each. Each turn shares the mandrel's center, so the
// lines are concentric arcs and the inside edge of the innermost line touches the mandrel.
// A neighbour can be a plain point or another wrap, so a bundle can run from one mandrel to the
// next along their common tangent (S-bends, chains of curves).
import { sub, mul, dot, dist } from './geometry.js';
import { maxOffset, radiusBase, isTapered, pointScale } from './render.js';

/** Largest turn one wrapped point takes; longer arcs are split over several points. */
export const MAX_ARC_PER_TURN = Math.PI / 2;
export const MAX_DIAMETER = 8000;

const TAU = 2 * Math.PI;

/** Distance from the centerline to the inside edge of the innermost line, at width scale `sc`. */
export const contactOffset = (b, sc = 1) => (maxOffset(b) + b.strokeWidth / 2) * sc;

/** Radius of the bundle's centerline as it goes round mandrel `m`. */
export const wrapRadius = (b, m, sc = 1) => m.d / 2 + contactOffset(b, sc);

/** True when `p` is tagged as wrapped round a mandrel. */
export const isWrapped = (p) => !!p?.wrap;

/** [first, last] indices of the wrap run containing point `i`, or null when it isn't wrapped. */
export function wrapRun(points, i) {
  const w = points[i]?.wrap;
  if (!w) return null;
  const same = (p) => p?.wrap && p.wrap.m === w.m && p.wrap.s === w.s;
  let a = i;
  let z = i;
  while (same(points[a - 1])) a--;
  while (same(points[z + 1])) z++;
  return [a, z];
}

/**
 * The straight line leaving node X and arriving at node Y, tangent to both. A node is a circle
 * { c, r, s } (s = which side of travel its center is on; r = 0 for a plain point).
 * Returns the tangent points { a (on X), b (on Y) }, or null when there is none (a point inside
 * the circle, or circles that overlap too much for the crossing tangent).
 */
export function tangentBetween(X, Y) {
  const D = sub(Y.c, X.c);
  const d = Math.hypot(D.x, D.y);
  // A line with unit normal n (the right of travel) has the centers at T + s·r·n, so
  // n · (C_Y − C_X) = s_Y·r_Y − s_X·r_X.
  const k = Y.s * Y.r - X.s * X.r;
  if (d < 1e-9 || Math.abs(k) > d) return null;
  // Of the two normals that satisfy it, this one travels from X toward Y.
  const th = Math.atan2(D.y, D.x) + Math.acos(Math.max(-1, Math.min(1, k / d)));
  const n = { x: Math.cos(th), y: Math.sin(th) };
  return { a: sub(X.c, mul(n, X.s * X.r)), b: sub(Y.c, mul(n, Y.s * Y.r)) };
}

/** Which way round a new wrap at point `i` should go: the way it already turns, else away from the mandrel. */
export function defaultWrapSide(points, i, m) {
  const A = points[i - 1];
  const P = points[i];
  const B = points[i + 1];
  const u1 = sub(P, A);
  const u2 = sub(B, P);
  const turn = u1.x * u2.y - u1.y * u2.x;
  const l = Math.hypot(u1.x, u1.y) * Math.hypot(u2.x, u2.y);
  if (l > 0 && Math.abs(turn) / l > Math.sin((3 * Math.PI) / 180) && dot(u1, u2) > -l * 0.999) return turn > 0 ? 1 : -1;
  // A nearly straight run: bend round the far side of the mandrel, so its ends stay where they are.
  const ab = sub(B, A);
  const side = ab.x * (m.y - A.y) - ab.y * (m.x - A.x);
  return side > 0 ? -1 : 1;
}

/**
 * Re-solve every wrap in bundle `b` (in place) against `mandrels`. Tags on endpoints or naming a
 * mandrel that no longer exists are dropped (the points keep their place). Returns false when some
 * wrap can't be solved; the points are then left unchanged.
 */
export function solveWraps(b, mandrels) {
  const pts = b.points;
  const byId = new Map((mandrels || []).map((m) => [m.id, m]));
  pts.forEach((p, i) => {
    if (p.wrap && (!byId.has(p.wrap.m) || i === 0 || i === pts.length - 1)) delete p.wrap;
  });

  // Nodes: plain points and runs of wrapped points.
  const runs = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const r = wrapRun(pts, i);
    if (!r) continue;
    runs.push({ first: r[0], last: r[1], m: byId.get(pts[i].wrap.m), s: pts[i].wrap.s });
    i = r[1];
  }
  if (!runs.length) return true;

  // A wrap keeps one width all the way round (the mean of its points' widths).
  for (const run of runs) {
    let sum = 0;
    for (let i = run.first; i <= run.last; i++) sum += pointScale(pts[i]);
    run.scale = Math.round((sum / (run.last - run.first + 1)) * 1000) / 1000;
  }
  const scales = pts.map((p) => p.scale);
  for (const run of runs) for (let i = run.first; i <= run.last; i++) pts[i].scale = run.scale;
  const tapered = isTapered(b);

  const nodes = [];
  for (let i = 0, ri = 0; i < pts.length; i++) {
    const run = runs[ri];
    if (run && run.first === i) {
      run.sc = tapered ? run.scale : 1;
      run.R = wrapRadius(b, run.m, run.sc);
      nodes.push({ c: run.m, r: run.R, s: run.s, run });
      i = run.last;
      ri++;
    } else {
      nodes.push({ c: pts[i], r: 0, s: 0 });
    }
  }

  const tangents = [];
  for (let j = 0; j < nodes.length - 1; j++) {
    const t = tangentBetween(nodes[j], nodes[j + 1]);
    if (!t) {
      pts.forEach((p, i) => { p.scale = scales[i]; if (p.scale === undefined) delete p.scale; });
      return false;
    }
    tangents.push(t);
  }

  // Rebuild runs from the last, so earlier indices stay valid.
  for (let j = nodes.length - 1; j >= 0; j--) {
    const { run } = nodes[j];
    if (!run) continue;
    const { m, s, R, sc } = run;
    const tin = tangents[j - 1].b;
    const tout = tangents[j].a;
    const a0 = Math.atan2(tin.y - m.y, tin.x - m.x);
    const a1 = Math.atan2(tout.y - m.y, tout.x - m.x);
    let sweep = (s * (a1 - a0)) % TAU;
    if (sweep < 0) sweep += TAU;
    if (sweep > TAU - 1e-9) sweep = 0;
    const k = Math.max(1, Math.ceil(sweep / MAX_ARC_PER_TURN - 1e-9));
    const phi = sweep / k;
    // Corner points sit where the tangents at the ends of each piece of arc meet.
    const reach = R / Math.cos(phi / 2);
    const radius = Math.max(0, R - radiusBase(b) * sc);
    const fresh = [];
    for (let q = 0; q < k; q++) {
      const ang = a0 + s * (q + 0.5) * phi;
      fresh.push({
        x: m.x + reach * Math.cos(ang),
        y: m.y + reach * Math.sin(ang),
        corner: { type: 'round', radius },
        scale: run.scale,
        wrap: { m: m.id, s },
      });
    }
    pts.splice(run.first, run.last - run.first + 1, ...fresh);
  }
  return true;
}

/** Point `i` of `b` (interior, not wrapped) tagged to wrap round mandrel `m`. Caller re-solves. */
export function tagWrap(b, i, m, s = defaultWrapSide(b.points, i, m)) {
  const p = b.points[i];
  p.wrap = { m: m.id, s };
  p.corner = { type: 'round', radius: p.corner?.radius ?? 0 };
}

/** Remove the wrap tags of the run containing point `i`, keeping the bundle's shape. */
export function untagRun(b, i) {
  const r = wrapRun(b.points, i);
  if (!r) return;
  for (let j = r[0]; j <= r[1]; j++) delete b.points[j].wrap;
}

/**
 * Where on bundle `b` to wrap it round `m`: a turn near the mandrel, else the spot on its path
 * nearest the mandrel's center.
 * Returns { index, insert: point to insert before `index` | null } or null when that's an end of the
 * bundle or already wrapped.
 */
export function wrapSiteFor(b, m, nearest) {
  const n = b.points.length;
  // A turn close to the mandrel (within about a bundle's width of its rim) is the one to bend.
  let turn = -1;
  for (let i = 1; i < n - 1; i++) {
    if (b.points[i].wrap) continue;
    if (turn < 0 || dist(b.points[i], m) < dist(b.points[turn], m)) turn = i;
  }
  if (turn > 0 && dist(b.points[turn], m) <= (m.d || 0) / 2 + 2 * contactOffset(b)) return { index: turn, insert: null };
  const near = nearest(b.points, m);
  const seg = sub(b.points[near.index + 1], b.points[near.index]);
  const L = Math.hypot(seg.x, seg.y);
  const tol = L > 0 ? Math.min(0.49, 2 / L) : 0.49;
  let index;
  let insert = null;
  if (near.t <= tol) index = near.index;
  else if (near.t >= 1 - tol) index = near.index + 1;
  else {
    index = near.index + 1;
    insert = near;
  }
  if (!insert && (index === 0 || index === n - 1)) return null;
  if (insert) {
    const a = b.points[index - 1];
    const z = b.points[index];
    if (a.wrap && z.wrap && a.wrap.m === z.wrap.m) return null;
  } else if (b.points[index].wrap) {
    return null;
  }
  return { index, insert };
}
