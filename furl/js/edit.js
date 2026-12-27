// Edits to a ribbon's shape, without the DOM. Each changes the ribbon in place.
import { pointAt } from './geometry.js';
import { LIMITS } from './state.js';
import { flipPoints, rotatePoints } from '../../tool-ui/js/points.js';

export const middle = ({ a, b }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const widthOf = ({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y);

export function moveStation(s, dx, dy) {
  for (const p of [s.a, s.b]) { p.x += dx; p.y += dy; }
}

export function moveRibbon(r, dx, dy) {
  for (const s of r.stations) moveStation(s, dx, dy);
}

const edgePoints = (r) => r.stations.flatMap((s) => [s.a, s.b]);

/** Mirror the ribbon in place: axis 'x' flips it horizontally, 'y' vertically. */
export function flipRibbon(r, axis) {
  flipPoints(edgePoints(r), axis);
}

/**
 * Turn the ribbon about the average of its points; positive degrees are clockwise. That point stays
 * put as it turns (the middle of its bounding box wouldn't), so turning back returns it to its place.
 */
export function rotateRibbon(r, degrees) {
  const pts = edgePoints(r);
  const mean = (k) => pts.reduce((sum, p) => sum + p[k], 0) / pts.length;
  rotatePoints(pts, degrees, { x: mean('x'), y: mean('y') });
}

/** The direction the ribbon runs in at station `i`, as a unit vector. */
export function flowAt(stations, i) {
  const p = middle(stations[Math.max(0, i - 1)]);
  const q = middle(stations[Math.min(stations.length - 1, i + 1)]);
  const l = Math.hypot(q.x - p.x, q.y - p.y);
  return l > 1e-6 ? { x: (q.x - p.x) / l, y: (q.y - p.y) / l } : { x: 1, y: 0 };
}

/** Make station `i` `width` wide, keeping its middle and angle. A closed-up one opens square to the ribbon. */
export function setWidth(r, i, width) {
  const s = r.stations[i];
  const m = middle(s);
  const w = widthOf(s);
  const flow = flowAt(r.stations, i);
  const u = w > 0.01 ? { x: (s.b.x - s.a.x) / w, y: (s.b.y - s.a.y) / w } : { x: -flow.y, y: flow.x };
  s.a = { x: m.x - (u.x * width) / 2, y: m.y - (u.y * width) / 2 };
  s.b = { x: m.x + (u.x * width) / 2, y: m.y + (u.y * width) / 2 };
}

/** Swap the edges from station `i` on, so the ribbon turns over just before it. */
export function twistAt(r, i) {
  for (const s of r.stations.slice(i)) [s.a, s.b] = [s.b, s.a];
}

/** How far along the ribbon (in stations) the cross-line nearest `p` is. */
export function nearestAlong(stations, p) {
  let best = { at: 0, d: Infinity };
  const steps = (stations.length - 1) * 32;
  for (let i = 0; i <= steps; i++) {
    const at = i / 32;
    const a = pointAt(stations, 0, at);
    const b = pointAt(stations, 1, at);
    const [vx, vy] = [b.x - a.x, b.y - a.y];
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
    const d = Math.hypot(a.x + vx * t - p.x, a.y + vy * t - p.y);
    if (d < best.d) best = { at, d };
  }
  return best.at;
}

/** Add a station across the ribbon near `p`. Returns its index, or -1 when the ribbon has the most it can. */
export function addStation(r, p) {
  if (r.stations.length >= LIMITS.stations[1]) return -1;
  const at = nearestAlong(r.stations, p);
  const k = Math.min(Math.floor(at), r.stations.length - 2);
  const place = k + Math.min(0.9, Math.max(0.1, at - k)); // not on top of its neighbors
  r.stations.splice(k + 1, 0, { a: pointAt(r.stations, 0, place), b: pointAt(r.stations, 1, place) });
  return k + 1;
}

/** Returns false when the ribbon has too few to lose one. */
export function removeStation(r, i) {
  if (r.stations.length <= LIMITS.stations[0]) return false;
  r.stations.splice(i, 1);
  return true;
}
