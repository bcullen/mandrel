// Pure vector / offset-path math. No DOM access, so it can be unit tested in Node.
//
// A bundle is a centerline polyline. Each interior point is a corner that is either a
// circular fillet ('round') or a sharp miter ('angle'). Every line of the bundle is an exact
// parallel offset of that centerline: offset straight segments stay straight, and offset
// fillets are concentric arcs, so each line is written with plain M / L / A commands.

export const EPS = 1e-6;
/** Deflection (radians) beyond which a miter would spike; such corners are bevelled. */
export const MAX_MITER_DEFLECTION = (160 * Math.PI) / 180;

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const norm = (a) => {
  const l = len(a);
  return l < EPS ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
/** Normal of a unit direction. In SVG's y-down space this points to the right of travel. */
export const normal = (u) => ({ x: -u.y, y: u.x });

/** Round to 2 decimals for compact output, avoiding "-0". */
export function fmt(n) {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
}
const pt = (p) => `${fmt(p.x)} ${fmt(p.y)}`;

/** Drop consecutive points that sit on top of each other (zero-length segments). */
export function dedupe(points) {
  const out = [];
  for (const p of points) {
    if (!out.length || dist(out[out.length - 1], p) > 0.01) out.push(p);
  }
  return out;
}

/** Offset of the shared corner point for two offset lines meeting at a miter. */
export function miterOffset(n1, n2, d) {
  const denom = 1 + dot(n1, n2);
  if (denom < EPS) return mul(n1, d);
  return mul(add(n1, n2), d / denom);
}

/**
 * Pre-compute the corner layout of a centerline, shared by every line in a bundle.
 * @param {Array<{x,y,corner?:{type,radius}}>} points
 * @param {number} maxOffset  largest |offset| of any line in the bundle
 * @param {number} radiusBase distance from the centerline to where a corner's radius is
 *   measured: maxOffset measures it on the innermost line's center, maxOffset + strokeWidth / 2
 *   on that line's inside edge (the visible curve in the bend).
 */
export function bundleGeometry(points, maxOffset = 0, radiusBase = maxOffset) {
  const pts = dedupe(points);
  const n = pts.length;
  const dirs = [];
  const lens = [];
  for (let i = 0; i < n - 1; i++) {
    const v = sub(pts[i + 1], pts[i]);
    dirs.push(norm(v));
    lens.push(len(v));
  }

  const corners = new Array(n).fill(null);
  for (let i = 1; i < n - 1; i++) {
    const u1 = dirs[i - 1];
    const u2 = dirs[i];
    const c = cross(u1, u2);
    const theta = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2)))); // deflection angle
    const s = c >= 0 ? 1 : -1; // +1: turning toward +normal (clockwise on screen)
    const type = pts[i].corner?.type === 'angle' ? 'angle' : 'round';
    if (theta < 1e-3) {
      corners[i] = { kind: 'straight', theta, s };
    } else if (type === 'angle') {
      // The innermost line's miter point sits this far back along each segment.
      const half = Math.tan(theta / 2);
      corners[i] = { kind: 'angle', theta, s, bevel: theta > MAX_MITER_DEFLECTION, half, t: maxOffset * half };
    } else {
      const innerRadius = Math.max(0, Number(pts[i].corner?.radius) || 0);
      const R = innerRadius + radiusBase;
      const half = Math.tan(theta / 2);
      // minT: the shortest tangent that keeps the innermost line's radius >= 0 (R >= maxOffset).
      const t = R * half;
      corners[i] = { kind: 'round', theta, s, half, wantR: R, t, minT: Math.min(t, maxOffset * half) };
    }
  }

  // Clamp tangent lengths so neighbouring fillets on one segment can't overlap. Only the part
  // of each fillet above its minimum is given up first, so a big radius on one corner can't
  // squeeze its neighbour below the size where its inner lines would collapse and fold.
  const segFit = lens.map((L, j) => {
    const ends = [corners[j], corners[j + 1]].filter(Boolean);
    const rounds = ends.filter((c) => c.kind === 'round');
    const fixed = ends.filter((c) => c.kind === 'angle').reduce((a, c) => a + c.t, 0);
    const need = fixed + rounds.reduce((a, c) => a + c.t, 0);
    if (need <= L || !rounds.length) return (c) => c.t;
    const avail = L - fixed - rounds.reduce((a, c) => a + c.minT, 0);
    if (avail < 0) {
      // Can't fit even the minimums (the bundle folds anyway): shrink proportionally.
      const room = Math.max(0, L - fixed);
      const f = room / rounds.reduce((a, c) => a + c.t, 0);
      return (c) => c.t * f;
    }
    const f = avail / rounds.reduce((a, c) => a + (c.t - c.minT), 0);
    return (c) => c.minT + (c.t - c.minT) * f;
  });
  for (let i = 1; i < n - 1; i++) {
    const c = corners[i];
    if (!c || c.kind !== 'round') continue;
    const t = Math.min(c.t, segFit[i - 1](c), segFit[i](c));
    c.clamped = t < c.t - EPS;
    c.t = t;
    c.R = c.half > EPS ? c.t / c.half : c.wantR;
    c.effectiveInnerRadius = c.R - radiusBase;
    c.T1 = sub(pts[i], mul(dirs[i - 1], c.t));
    c.T2 = add(pts[i], mul(dirs[i], c.t));
  }

  return { pts, dirs, lens, corners, maxOffset, radiusBase };
}

/**
 * Indices of corners where the bundle folds over itself: the offset lines on the inside of a
 * turn run backwards, which draws loops and crossed stripes. That happens when a segment is too
 * short for the turns at its ends (at the innermost line), when a rounded turn had to shrink
 * below the innermost line's offset, or when an angled turn is so sharp it has to be bevelled.
 */
export function foldingCorners(geom) {
  const { corners, lens, maxOffset } = geom;
  const bad = new Set();
  if (maxOffset < EPS) return [];
  corners.forEach((c, i) => {
    if (!c) return;
    if (c.kind === 'angle' && c.bevel) bad.add(i);
    if (c.kind === 'round' && c.R < maxOffset - 1e-3) bad.add(i);
  });
  const ext = (c) => (c && c.kind !== 'straight' ? c.t : 0);
  lens.forEach((L, j) => {
    if (ext(corners[j]) + ext(corners[j + 1]) > L + 1e-3) {
      if (corners[j]) bad.add(j);
      if (corners[j + 1]) bad.add(j + 1);
    }
  });
  return [...bad].sort((a, b) => a - b);
}

/** Build the SVG path `d` for a line at signed offset `d` from the centerline. */
export function offsetPathD(geom, d) {
  const { pts, dirs, corners } = geom;
  const n = pts.length;
  if (n < 2) return '';
  let out = `M${pt(add(pts[0], mul(normal(dirs[0]), d)))}`;

  for (let i = 1; i < n - 1; i++) {
    const c = corners[i];
    const P = pts[i];
    const n1 = normal(dirs[i - 1]);
    const n2 = normal(dirs[i]);
    if (c.kind === 'straight') continue;

    if (c.kind === 'angle') {
      if (c.bevel) {
        out += `L${pt(add(P, mul(n1, d)))}L${pt(add(P, mul(n2, d)))}`;
      } else {
        out += `L${pt(add(P, miterOffset(n1, n2, d)))}`;
      }
      continue;
    }

    // Round: concentric arc around the fillet centre.
    const r = c.R - c.s * d;
    if (r <= 0.01) {
      // Radius collapsed for this (inner) line: fall back to the sharp intersection.
      if (c.theta > MAX_MITER_DEFLECTION) {
        out += `L${pt(add(P, mul(n1, d)))}L${pt(add(P, mul(n2, d)))}`;
      } else {
        out += `L${pt(add(P, miterOffset(n1, n2, d)))}`;
      }
      continue;
    }
    const a = add(c.T1, mul(n1, d));
    const b = add(c.T2, mul(n2, d));
    const sweep = c.s > 0 ? 1 : 0;
    out += `L${pt(a)}A${fmt(r)} ${fmt(r)} 0 0 ${sweep} ${pt(b)}`;
  }

  out += `L${pt(add(pts[n - 1], mul(normal(dirs[n - 2]), d)))}`;
  return out;
}

/** Convenience: path `d` for one offset of a raw point list. */
export function buildOffsetPath(points, offset, maxOffset = Math.abs(offset)) {
  return offsetPathD(bundleGeometry(points, maxOffset), offset);
}

/** Center of a point list's bounding box. */
export function boundsCenter(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

const round1 = (v) => Math.round(v * 10) / 10;

/** Mirror points in place across their bounding-box center: axis 'x' flips horizontally, 'y' vertically. */
export function flipPoints(points, axis) {
  const c = boundsCenter(points);
  for (const p of points) p[axis] = round1(2 * c[axis] - p[axis]);
  return points;
}

/** Rotate points in place about their bounding-box center. Positive degrees turn clockwise on screen. */
export function rotatePoints(points, degrees) {
  const c = boundsCenter(points);
  const a = (degrees * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  for (const p of points) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    p.x = round1(c.x + dx * cos - dy * sin);
    p.y = round1(c.y + dx * sin + dy * cos);
  }
  return points;
}

/** Closest point on segment ab to p. */
export function projectToSegment(p, a, b) {
  const ab = sub(b, a);
  const L2 = dot(ab, ab);
  const t = L2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), ab) / L2));
  const point = add(a, mul(ab, t));
  return { t, point, dist: dist(p, point) };
}

/** Nearest point on a polyline: { index (segment start), t, point, dist }. */
export function nearestPointOnPolyline(points, p) {
  let best = null;
  for (let i = 0; i < points.length - 1; i++) {
    const r = projectToSegment(p, points[i], points[i + 1]);
    if (!best || r.dist < best.dist) best = { index: i, ...r };
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Path slicing by centerline distance, used to redraw the later part of a self-crossing bundle.

/**
 * The line at offset `d` as primitives tagged with the centerline distance `s` they span, so
 * every line of a bundle can be cut at the same cross-section. On a straight run the point at
 * distance s is the centerline point plus the offset, held inside the line's real extent; a miter's
 * overhang is only reached by a cut that includes the run's end.
 * Each is { kind: 'L', q, u, run, tStart, tEnd, s0, s1 } or { kind: 'A', c, r, a0, dA, p0, p1, s0, s1 }.
 */
export function offsetPrims(geom, d) {
  const { pts, dirs, lens, corners } = geom;
  const n = pts.length;
  if (n < 2) return [];
  // Where the offset line enters and leaves each corner, and how much centerline the corner takes.
  const ends = corners.map((c, i) => {
    if (!c) return null;
    const P = pts[i];
    const n1 = normal(dirs[i - 1]);
    const n2 = normal(dirs[i]);
    const tc = c.kind === 'round' ? c.t : 0;
    const sharp = (bevel) => (bevel
      ? { entry: add(P, mul(n1, d)), exit: add(P, mul(n2, d)) }
      : { entry: add(P, miterOffset(n1, n2, d)), exit: add(P, miterOffset(n1, n2, d)) });
    if (c.kind === 'straight') return { tc, ...sharp(false) };
    if (c.kind === 'angle') return { tc, ...sharp(c.bevel) };
    const r = c.R - c.s * d;
    if (r <= 0.01) return { tc, ...sharp(c.theta > MAX_MITER_DEFLECTION), arcLen: c.R * c.theta };
    const entry = add(c.T1, mul(n1, d));
    const center = add(c.T1, mul(n1, c.s * c.R));
    const v = sub(entry, center);
    return {
      tc, entry, exit: add(c.T2, mul(n2, d)), arcLen: c.R * c.theta,
      arc: { kind: 'A', c: center, r, a0: Math.atan2(v.y, v.x), dA: c.s * c.theta },
    };
  });

  const prims = [];
  let s = 0;
  for (let j = 0; j < n - 1; j++) {
    const u = dirs[j];
    const off = mul(normal(u), d);
    const tIn = ends[j]?.tc ?? 0;
    const tOut = ends[j + 1]?.tc ?? 0;
    const run = Math.max(0, lens[j] - tIn - tOut);
    const q = add(add(pts[j], mul(u, tIn)), off);
    const A = ends[j] ? ends[j].exit : q;
    const B = ends[j + 1] ? ends[j + 1].entry : add(q, mul(u, run));
    const tStart = dot(sub(A, q), u);
    const tEnd = Math.max(tStart, dot(sub(B, q), u));
    prims.push({ kind: 'L', q, u, run, tStart, tEnd, s0: s, s1: s + run });
    s += run;
    const e = ends[j + 1];
    if (e?.arcLen) {
      if (e.arc) prims.push({ ...e.arc, p0: e.entry, p1: e.exit, s0: s, s1: s + e.arcLen });
      s += e.arcLen;
    }
  }
  return prims;
}

const primsLength = (prims) => (prims.length ? prims[prims.length - 1].s1 : 0);

/** Point at fraction f of a primitive. `atStart`/`atEnd` reach a straight run's miter overhang. */
function primAt(p, f, atStart = f <= 0, atEnd = f >= 1) {
  if (p.kind === 'L') {
    const t = atStart ? p.tStart : atEnd ? p.tEnd : Math.min(p.tEnd, Math.max(p.tStart, f * p.run));
    return add(p.q, mul(p.u, t));
  }
  if (f <= 0) return p.p0;
  if (f >= 1) return p.p1;
  const a = p.a0 + p.dA * f;
  return { x: p.c.x + p.r * Math.cos(a), y: p.c.y + p.r * Math.sin(a) };
}

/** Path `d` for the part of a line (as offsetPrims) between centerline distances a and b. */
export function slicePathD(prims, a, b) {
  let out = '';
  let last = null;
  for (const p of prims) {
    if (p.s1 < a || p.s0 > b) continue;
    const span = p.s1 - p.s0;
    const fa = span > EPS ? Math.max(0, (a - p.s0) / span) : 0;
    const fb = span > EPS ? Math.min(1, (b - p.s0) / span) : 1;
    const start = primAt(p, fa, a <= p.s0);
    const end = primAt(p, fb, false, b >= p.s1);
    if (!last) out = `M${pt(start)}`;
    else if (dist(last, start) > 0.01) out += `L${pt(start)}`;
    const sweepAngle = p.kind === 'A' ? p.dA * (fb - fa) : 0;
    if (Math.abs(sweepAngle) > 1e-4) {
      out += `A${fmt(p.r)} ${fmt(p.r)} 0 ${Math.abs(sweepAngle) > Math.PI ? 1 : 0} ${sweepAngle > 0 ? 1 : 0} ${pt(end)}`;
    } else if (dist(start, end) > 0.01) {
      out += `L${pt(end)}`;
    }
    last = end;
  }
  return out;
}

/**
 * Where a bundle passes back over itself. `w` is the band width: two parts of the centerline
 * closer than `w` overlap. A point counts as crossing an earlier part when the path left its
 * neighbourhood (distance >= w) and came back, so ordinary turns don't count.
 * Returns { total, pieces: [{ a, b }] }: stretches of the later path, in order, to redraw on top.
 * Each piece is short enough not to overlap itself, so drawing them in order layers correctly.
 */
export function selfOverlapPieces(geom, w) {
  const prims = offsetPrims(geom, 0);
  const total = primsLength(prims);
  if (!(total > 0) || !(w > 0)) return { total, pieces: [] };
  const N = Math.min(6000, Math.max(2, Math.ceil(total / Math.max(1, w / 8))));
  const h = total / N;

  const samples = [];
  let k = 0;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * total;
    while (k < prims.length - 1 && prims[k].s1 < s) k++;
    const p = prims[k];
    const span = p.s1 - p.s0;
    samples.push(primAt(p, span > EPS ? (s - p.s0) / span : 1));
  }

  // Total turning up to each sample. A path has to turn more than 180° between two points before
  // it can cross itself there; anything less is a corner's own legs lying close together.
  const breaks = [{ s: 0, T: 0 }];
  let T = 0;
  prims.forEach((p, i) => {
    if (p.kind === 'A') {
      T += Math.abs(p.dA);
      breaks.push({ s: p.s1, T });
    } else if (prims[i - 1]?.kind === 'L') {
      T += Math.acos(Math.max(-1, Math.min(1, dot(prims[i - 1].u, p.u))));
      breaks.push({ s: p.s0, T });
    } else {
      breaks.push({ s: p.s0, T });
    }
  });
  const turnAt = (s) => {
    let lo = 0;
    while (lo < breaks.length - 1 && breaks[lo + 1].s <= s) lo++;
    const a = breaks[lo];
    const b = breaks[lo + 1];
    if (!b || b.s - a.s < EPS) return a.T;
    return a.T + (b.T - a.T) * ((s - a.s) / (b.s - a.s));
  };
  const turns = samples.map((_, i) => turnAt(i * h));
  const MIN_TURN = Math.PI - 0.05;

  const cell = (q) => `${Math.floor(q.x / w)},${Math.floor(q.y / w)}`;
  const grid = new Map();
  samples.forEach((q, i) => {
    const key = cell(q);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });

  const marked = []; // { s, sj: latest earlier distance it overlaps }
  samples.forEach((q, i) => {
    let left = i - 1;
    while (left >= 0 && dist(q, samples[left]) < w) left--;
    if (left < 0) return;
    const cx = Math.floor(q.x / w);
    const cy = Math.floor(q.y / w);
    let best = -1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of grid.get(`${cx + dx},${cy + dy}`) || []) {
          if (j < left && j > best && turns[i] - turns[j] > MIN_TURN && dist(q, samples[j]) < w) best = j;
        }
      }
    }
    if (best >= 0) marked.push({ s: i * h, sj: best * h });
  });
  if (!marked.length) return { total, pieces: [] };

  const margin = w / 2 + h;
  const spans = [];
  for (const m of marked) {
    const a = Math.max(0, m.s - margin);
    const b = Math.min(total, m.s + margin);
    const last = spans[spans.length - 1];
    if (last && a <= last.b) {
      last.b = Math.max(last.b, b);
      if (m.sj >= last.a) last.chop = true;
    } else {
      spans.push({ a, b, chop: m.sj >= a });
    }
  }

  const pieces = [];
  for (const sp of spans) {
    const count = sp.chop ? Math.ceil((sp.b - sp.a) / (w / 2)) : 1;
    for (let i = 0; i < count; i++) {
      pieces.push({ a: sp.a + ((sp.b - sp.a) * i) / count, b: sp.a + ((sp.b - sp.a) * (i + 1)) / count });
    }
  }
  return { total, pieces, step: h };
}
