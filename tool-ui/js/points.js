// Edits to a list of points: the center of its bounding box, flipping and rotating. No DOM access.

/** Center of a point list's bounding box. */
export function boundsCenter(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

const round1 = (v) => Math.round(v * 10) / 10;

/** Mirror points in place across `c` (default: their bounding-box center): axis 'x' flips horizontally, 'y' vertically. */
export function flipPoints(points, axis, c = boundsCenter(points)) {
  for (const p of points) p[axis] = round1(2 * c[axis] - p[axis]);
  return points;
}

/** Rotate points in place about `c` (default: their bounding-box center). Positive degrees turn clockwise on screen. */
export function rotatePoints(points, degrees, c = boundsCenter(points)) {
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
