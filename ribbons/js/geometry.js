// Ribbon geometry. A ribbon has stations along its length, each with a point on either edge (`a`, `b`).
// Each edge is a smooth curve through its points, and every line between two bands is a blend of the
// two edges. Blending the points and then drawing the curve gives exactly the same line as blending
// the curves, so neighboring bands share their boundary and never leave a gap.

const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** A small seeded random generator (mulberry32): the same seed always gives the same numbers. */
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_RATIO = 16; // widest band to narrowest, at full variation
const MIN_STEP = 0.08; // narrowest step at a ribbon's end, as a share of its width

/**
 * Where the lines between bands fall across the ribbon: `bands` + 1 fractions from 0 to 1.
 * `variation` (0–1) is how uneven the widths are; `seed` decides which bands are wide.
 */
export function bandStops({ bands, variation, seed }) {
  const next = seeded(seed);
  const widths = Array.from({ length: bands }, () => MAX_RATIO ** (variation * (next() - 0.5)));
  const total = widths.reduce((a, b) => a + b, 0);
  let at = 0;
  const stops = [0];
  for (const w of widths) stops.push((at += w) / total);
  stops[bands] = 1;
  return stops;
}

/**
 * How far along the ribbon each band runs, as fractions of its length. `steps` (0-1) is the share of
 * the length the ends are staggered over; 0 ends them all together. Bands stop in groups of one to
 * three, like a staircase, or more where they are so thin that the step would be a sliver.
 */
export function bandEnds({ bands, variation = 0, steps = 0, seed }) {
  const stops = bandStops({ bands, variation, seed });
  const next = seeded(seed ^ 0x5bd1e995); // its own numbers, so steps don't change the widths
  const ends = [];
  let level = next();
  while (ends.length < bands) {
    const size = 1 + Math.floor(next() * 3);
    const first = ends.length;
    while (ends.length < bands && (ends.length < first + size || stops[ends.length] - stops[first] < MIN_STEP)) {
      ends.push(1 - steps * level);
    }
    // Move at least a quarter of the range, wrapping round, so each step shows.
    level = (level + 0.25 + next() * 0.5) % 1;
  }
  return ends;
}

/** The points of the line at fraction `t` across the ribbon (0 is edge a, 1 is edge b). */
export const linePoints = (stations, t) => stations.map((s) => mix(s.a, s.b, t));

/**
 * How much of the curve's run each segment gets: the square root of how far apart its stations are
 * (centripetal Catmull-Rom), so stations close together don't make the curve double back. The whole
 * ribbon shares them, which is what keeps every line an exact blend of the edges.
 */
function intervals(stations) {
  const far = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
  return stations.slice(1).map((s, i) =>
    Math.max(1e-3, Math.sqrt((far(stations[i].a, s.a) + far(stations[i].b, s.b)) / 2)));
}

/** The smooth line at fraction `t` across the ribbon, as cubic segments [p1, c1, c2, p2]. */
export function ribbonLine(stations, t) {
  const pts = linePoints(stations, t);
  const gaps = intervals(stations);
  const slope = (i, k) => (pts[i + 1][k] - pts[i][k]) / gaps[i];
  const tangent = (i, k) => {
    if (i === 0) return slope(0, k) / 2;
    if (i === pts.length - 1) return slope(i - 1, k) / 2;
    return (slope(i - 1, k) * gaps[i] + slope(i, k) * gaps[i - 1]) / (gaps[i - 1] + gaps[i]);
  };
  const handle = (i, reach) => ({ x: pts[i].x + (tangent(i, 'x') * reach) / 3, y: pts[i].y + (tangent(i, 'y') * reach) / 3 });
  return gaps.map((gap, i) => [pts[i], handle(i, gap), handle(i + 1, -gap), pts[i + 1]]);
}

/** The first part of a cubic segment, up to `t` (de Casteljau). */
function firstPart([p1, c1, c2, p2], t) {
  const a = mix(p1, c1, t);
  const b = mix(c1, c2, t);
  const c = mix(c2, p2, t);
  const d = mix(a, b, t);
  return [p1, a, d, mix(d, mix(b, c, t), t)];
}

/** `segments` cut off at `at`: 1.5 is halfway along the second one. */
function cutAt(segments, at) {
  const whole = Math.min(Math.floor(at), segments.length);
  const out = segments.slice(0, whole);
  if (whole < segments.length && at - whole > 1e-9) out.push(firstPart(segments[whole], at - whole));
  return out;
}

const SAMPLES = 24; // per segment

/** Turns a fraction of the ribbon's length, measured down its middle, into a place for `cutAt`. */
export function lengthScale(stations) {
  const lengths = [0];
  const segments = ribbonLine(stations, 0.5);
  for (const s of segments) {
    let prev = s[0];
    for (let i = 1; i <= SAMPLES; i++) {
      const p = i === SAMPLES ? s[3] : firstPart(s, i / SAMPLES)[3];
      lengths.push(lengths[lengths.length - 1] + Math.hypot(p.x - prev.x, p.y - prev.y));
      prev = p;
    }
  }
  const total = lengths[lengths.length - 1];
  return (f) => {
    if (f >= 1 || !(total > 0)) return segments.length;
    let i = 1;
    while (lengths[i] < f * total) i++;
    const step = lengths[i] - lengths[i - 1];
    return (i - 1 + (step > 0 ? (f * total - lengths[i - 1]) / step : 0)) / SAMPLES;
  };
}

const n = (v) => String(Math.round(v * 100) / 100 || 0); // `|| 0` turns -0 into 0
const pt = (p) => `${n(p.x)} ${n(p.y)}`;

/** The point at `at` along the ribbon (1.5 is halfway along the second segment), fraction `t` across. */
export function pointAt(stations, t, at) {
  const segments = ribbonLine(stations, t);
  const k = Math.max(0, Math.min(Math.floor(at), segments.length - 1));
  return firstPart(segments[k], Math.min(1, Math.max(0, at - k)))[3];
}

/** Direction and speed of travel at `t` on a cubic segment. */
function velocity([p1, c1, c2, p2], t) {
  const along = (k) => 3 * ((1 - t) ** 2 * (c1[k] - p1[k]) + 2 * (1 - t) * t * (c2[k] - c1[k]) + t ** 2 * (p2[k] - c2[k]));
  return { x: along('x'), y: along('y') };
}

function velocityAt(segments, at) {
  const k = Math.min(Math.floor(at), segments.length - 1);
  return velocity(segments[k], at - k);
}

/** `segments` up to `distance` past the place `at` (before it when negative), going straight on past the end. */
function cutPast(segments, at, distance) {
  const STEPS = 12;
  const step = distance / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const v = velocityAt(segments, at);
    const speed = Math.hypot(v.x, v.y);
    if (speed < 1e-6) break;
    const next = at + step / speed;
    if (next > segments.length) {
      const [, , , p] = segments[segments.length - 1];
      const e = velocityAt(segments, segments.length);
      const k = (step * (STEPS - i) - (segments.length - at) * speed) / (Math.hypot(e.x, e.y) || Infinity);
      const to = (f) => ({ x: p.x + e.x * k * f, y: p.y + e.y * k * f });
      return [...segments, [p, to(1 / 3), to(2 / 3), to(1)]];
    }
    at = Math.max(0, next);
  }
  return cutAt(segments, at);
}

const MAX_SPREAD = Math.PI / 3; // to either side of the middle

/**
 * How far the ribbon's rounded end stands out past a straight cut at `end`, for each fraction across
 * it. The end is an arc centered where the ribbon's edges would meet, so it is square to every band.
 * It starts and finishes on the edges themselves, and is hollow where the edges close in.
 */
function roundedEnd(stations, end) {
  const edges = [0, 1].map((t) => ribbonLine(stations, t));
  const [a, b] = edges.map((e) => cutAt(e, end).at(-1)[3]);
  const [va, vb] = edges.map((e) => velocityAt(e, end));
  const across = { x: b.x - a.x, y: b.y - a.y };
  const angle = Math.atan2(va.x * vb.y - va.y * vb.x, va.x * vb.x + va.y * vb.y) / 2;
  // Positive when the edges spread apart, whichever side edge b is on.
  const side = Math.sign((va.x + vb.x) * across.y - (va.y + vb.y) * across.x);
  const half = Math.min(MAX_SPREAD, Math.max(-MAX_SPREAD, angle * side));
  if (Math.abs(half) < 1e-4) return () => 0;
  const radius = Math.hypot(across.x, across.y) / 2 / Math.sin(half);
  return (t) => radius * (1 - Math.cos(half) * Math.hypot(1, (2 * t - 1) * Math.tan(half)));
}

/** SVG path data for the part of the ribbon between fractions `from` and `to`, cut off at `end`. */
export function bandPath(stations, from, to, end = stations.length - 1) {
  if (end < 1e-6) return ''; // nothing left of it
  const out = roundedEnd(stations, end);
  const line = (t) => cutPast(ribbonLine(stations, t), end, out(t));
  const there = line(from);
  const back = line(to).reverse();
  if (!there.length || !back.length) return '';
  // The end's curve passes through its own middle point.
  const [p, q, m] = [there.at(-1)[3], back[0][3], line((from + to) / 2).at(-1)?.[3]];
  const bend = m ? { x: 2 * m.x - (p.x + q.x) / 2, y: 2 * m.y - (p.y + q.y) / 2 } : mix(p, q, 0.5);
  return `M${pt(there[0][0])}`
    + there.map(([, c1, c2, e]) => `C${pt(c1)} ${pt(c2)} ${pt(e)}`).join('')
    + `Q${pt(bend)} ${pt(q)}`
    + back.map(([e, c1, c2]) => `C${pt(c2)} ${pt(c1)} ${pt(e)}`).join('')
    + 'Z';
}
