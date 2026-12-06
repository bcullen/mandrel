// Random design generator: bundles enter from one edge, make 1–3 turns, and exit another.
import { PALETTES, paletteColors } from './palettes.js';
import { SCHEMA_VERSION } from './state.js';

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export const uid = () => 'b' + Math.random().toString(36).slice(2, 9);

/** Distance along unit dir `u` from `p` until leaving the box [0,W]x[0,H]. */
function rayExit(p, u, W, H) {
  let t = Infinity;
  if (u.x > 1e-9) t = Math.min(t, (W - p.x) / u.x);
  else if (u.x < -1e-9) t = Math.min(t, -p.x / u.x);
  if (u.y > 1e-9) t = Math.min(t, (H - p.y) / u.y);
  else if (u.y < -1e-9) t = Math.min(t, -p.y / u.y);
  return t;
}

const rotate = (u, deg) => {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: u.x * c - u.y * s, y: u.x * s + u.y * c };
};

export function randomPoints(W, H, strokeWidth, bundleWidth) {
  const short = Math.min(W, H);
  const margin = bundleWidth + strokeWidth * 2;
  const edge = randInt(0, 3);
  let pos;
  let dir;
  if (edge === 0) { pos = { x: rand(0.15, 0.85) * W, y: -margin }; dir = { x: 0, y: 1 }; }
  else if (edge === 1) { pos = { x: W + margin, y: rand(0.15, 0.85) * H }; dir = { x: -1, y: 0 }; }
  else if (edge === 2) { pos = { x: rand(0.15, 0.85) * W, y: H + margin }; dir = { x: 0, y: -1 }; }
  else { pos = { x: -margin, y: rand(0.15, 0.85) * H }; dir = { x: 1, y: 0 }; }

  const corner = () => ({ type: 'round', radius: Math.round(rand(0.5, 3) * strokeWidth) });
  const points = [{ ...pos, corner: corner() }];
  const turns = randInt(1, 3);

  for (let k = 0; k < turns; k++) {
    const avail = rayExit(pos, dir, W, H);
    const lead = k === 0 ? margin : 0;
    const minRun = lead + 0.2 * short;
    const maxRun = Math.max(minRun, avail - 0.15 * short);
    const run = rand(minRun, minRun + (maxRun - minRun) * 0.8);
    pos = { x: pos.x + dir.x * run, y: pos.y + dir.y * run };
    points.push({ x: pos.x, y: pos.y, corner: corner() });

    const angle = Math.random() < 0.8 ? 90 : 45;
    const options = [rotate(dir, angle), rotate(dir, -angle)].map((u) => ({ u, room: rayExit(pos, u, W, H) }));
    options.sort((a, b) => b.room - a.room);
    // Usually take the roomier direction; sometimes the other if it still has space.
    const choice = options[1].room > 0.35 * short && Math.random() < 0.4 ? options[1] : options[0];
    dir = choice.u;
  }

  const out = rayExit(pos, dir, W, H) + margin;
  points.push({ x: pos.x + dir.x * out, y: pos.y + dir.y * out, corner: corner() });
  return points.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
}

export function randomBundle(W, H, palette = pick(PALETTES), opts = {}) {
  const short = Math.min(W, H);
  const lineCount = opts.lineCount ?? randInt(3, 6);
  const strokeWidth = Math.round(short * rand(0.012, 0.028));
  const spacing = Math.round(strokeWidth * rand(0.25, 0.5));
  const bundleWidth = lineCount * strokeWidth + (lineCount - 1) * spacing;
  return {
    id: uid(),
    lineCount,
    colors: paletteColors(palette, lineCount, opts.colorStart ?? randInt(0, palette.colors.length - 1)),
    strokeWidth,
    spacing,
    cap: 'butt',
    knockout: !!opts.knockout,
    points: randomPoints(W, H, strokeWidth, bundleWidth),
  };
}

export function randomDesign(W = 1600, H = 900, background) {
  const palette = pick(PALETTES);
  const r = Math.random();
  const count = r < 0.6 ? 1 : r < 0.9 ? 2 : 3;
  const bundles = Array.from({ length: count }, () => randomBundle(W, H, palette, { knockout: count > 1 }));
  return {
    version: SCHEMA_VERSION,
    canvas: { width: W, height: H, background: background ?? palette.bg },
    bundles,
  };
}
