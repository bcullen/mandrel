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

const n = (v) => String(Math.round(v * 100) / 100 || 0); // `|| 0` turns -0 into 0
const pt = (p) => `${n(p.x)} ${n(p.y)}`;

/** SVG path data for the part of the ribbon between fractions `from` and `to`. */
export function bandPath(stations, from, to) {
  const there = curve(linePoints(stations, from));
  const back = curve(linePoints(stations, to)).reverse();
  return `M${pt(there[0][0])}`
    + there.map(([, c1, c2, p]) => `C${pt(c1)} ${pt(c2)} ${pt(p)}`).join('')
    + `L${pt(back[0][3])}`
    + back.map(([p, c1, c2]) => `C${pt(c2)} ${pt(c1)} ${pt(p)}`).join('')
    + 'Z';
}
