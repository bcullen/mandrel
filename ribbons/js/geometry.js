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

/** Cubic segments [p1, c1, c2, p2] of the smooth curve through `pts` (uniform Catmull-Rom). */
export function curve(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    out.push([
      p1,
      { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      p2,
    ]);
  }
  return out;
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
  const segments = curve(linePoints(stations, 0.5));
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

/** SVG path data for the part of the ribbon between fractions `from` and `to`, cut off at `end`. */
export function bandPath(stations, from, to, end = stations.length - 1) {
  if (end < 1e-6) return ''; // nothing left of it
  const there = cutAt(curve(linePoints(stations, from)), end);
  const back = cutAt(curve(linePoints(stations, to)), end).reverse();
  return `M${pt(there[0][0])}`
    + there.map(([, c1, c2, p]) => `C${pt(c1)} ${pt(c2)} ${pt(p)}`).join('')
    + `L${pt(back[0][3])}`
    + back.map(([p, c1, c2]) => `C${pt(c2)} ${pt(c1)} ${pt(p)}`).join('')
    + 'Z';
}
