// Random design generator: bundles enter from one edge, make a few turns, and exit another. What it
// varies, and over what ranges, comes from the randomize settings (RANDOM_DEFAULTS, below).
import { PALETTES, paletteColors } from '../tool-ui/js/palettes.js';
import { SCHEMA_VERSION, defaultVanishingPoint } from './state.js';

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

/**
 * Randomize settings. Each [min, max] pair is a range picked from uniformly (bundle counts favor the
 * low end); percentages are chances. The defaults reproduce the generator's original behavior.
 */
export const RANDOM_DEFAULTS = Object.freeze({
  bundles: [1, 3], // how many bundles Randomize all makes
  knockout: true, // knock out bundles when there is more than one
  turns: [1, 3],
  angle45: 20, // % of turns that are 45° instead of 90°
  angled: 0, // % of corners that are sharp instead of rounded
  radius: [0.5, 3], // corner radius, in stroke widths
  lines: [3, 6],
  stroke: [1.2, 2.8], // stroke width, % of the canvas's shorter side
  spacing: [25, 50], // gap between lines, % of the stroke width
  cap: 'butt', // butt | round | mixed
  palette: '', // a palette's name, or '' for any
  samePalette: true, // every bundle from one palette
  paletteBg: true, // the background follows the palette
  perspective: 0, // % of bundles with perspective
  taper: 'mixed', // linear | smooth | mixed
  aim: 'mixed', // widths (random per point) | vp (aimed at the vanishing point) | mixed
  widths: [50, 150], // per-point widths, %
});

// Bounds and step for each numeric setting: the sanitizer and the pane share them.
export const RANDOM_LIMITS = Object.freeze({
  bundles: [1, 8, 1],
  turns: [1, 6, 1],
  angle45: [0, 100, 1],
  angled: [0, 100, 1],
  radius: [0, 10, 0.1],
  lines: [1, 8, 1],
  stroke: [0.2, 10, 0.1],
  spacing: [0, 300, 1],
  perspective: [0, 100, 1],
  widths: [5, 400, 1],
});

const CHOICES = { cap: ['butt', 'round', 'mixed'], taper: ['linear', 'smooth', 'mixed'], aim: ['widths', 'vp', 'mixed'] };

const snap = (v, step) => Math.round(v / step) * step;
const clampTo = (v, [lo, hi, step], dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(snap(n, step) * 1000) / 1000)) : dflt;
};

/** Validate settings from storage or the pane; anything missing or bad takes its default. */
export function sanitizeRandomSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = { ...RANDOM_DEFAULTS };
  for (const [key, lim] of Object.entries(RANDOM_LIMITS)) {
    const d = RANDOM_DEFAULTS[key];
    if (Array.isArray(d)) {
      const v = Array.isArray(src[key]) ? src[key] : d;
      const a = clampTo(v[0], lim, d[0]);
      const b = clampTo(v[1], lim, d[1]);
      out[key] = [Math.min(a, b), Math.max(a, b)];
    } else {
      out[key] = clampTo(src[key], lim, d);
    }
  }
  for (const [key, opts] of Object.entries(CHOICES)) if (opts.includes(src[key])) out[key] = src[key];
  for (const key of ['knockout', 'samePalette', 'paletteBg']) if (typeof src[key] === 'boolean') out[key] = src[key];
  if (typeof src.palette === 'string') out.palette = src.palette.slice(0, 60);
  return out;
}

const inRange = ([a, b]) => rand(a, b);
const intIn = ([a, b]) => randInt(Math.round(a), Math.round(b));
const chance = (pct) => Math.random() * 100 < pct;
const either = (v, a, b) => (v === 'mixed' ? (Math.random() < 0.5 ? a : b) : v);

/** The palettes a bundle may take its colors from: the one named in the settings, else all of them. */
function palettePool(s, palettes) {
  const usable = palettes.filter((p) => p.colors.length);
  const named = usable.find((p) => p.name === s.palette);
  return named ? [named] : usable.length ? usable : PALETTES;
}

export function randomPoints(W, H, strokeWidth, bundleWidth, s = RANDOM_DEFAULTS) {
  const short = Math.min(W, H);
  const margin = bundleWidth + strokeWidth * 2;
  const edge = randInt(0, 3);
  let pos;
  let dir;
  if (edge === 0) { pos = { x: rand(0.15, 0.85) * W, y: -margin }; dir = { x: 0, y: 1 }; }
  else if (edge === 1) { pos = { x: W + margin, y: rand(0.15, 0.85) * H }; dir = { x: -1, y: 0 }; }
  else if (edge === 2) { pos = { x: rand(0.15, 0.85) * W, y: H + margin }; dir = { x: 0, y: -1 }; }
  else { pos = { x: -margin, y: rand(0.15, 0.85) * H }; dir = { x: 1, y: 0 }; }

  const corner = () => (chance(s.angled)
    ? { type: 'angle', radius: 0 }
    : { type: 'round', radius: Math.round(inRange(s.radius) * strokeWidth) });
  const points = [{ ...pos, corner: corner() }];
  const turns = intIn(s.turns);

  for (let k = 0; k < turns; k++) {
    const avail = rayExit(pos, dir, W, H);
    const lead = k === 0 ? margin : 0;
    // Shorter runs when there are many turns, so they still fit on the canvas.
    const minRun = lead + Math.min(0.2, 0.6 / turns) * short;
    const maxRun = Math.max(minRun, avail - 0.15 * short);
    const run = rand(minRun, minRun + (maxRun - minRun) * Math.min(0.8, 2.4 / turns));
    pos = { x: pos.x + dir.x * run, y: pos.y + dir.y * run };
    points.push({ x: pos.x, y: pos.y, corner: corner() });

    const angle = chance(s.angle45) ? 45 : 90;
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

/**
 * A random bundle for a W×H canvas. `opts`: settings (`s`), the `palettes` to draw from, a fixed
 * `palette`, and `knockout`. A bundle aimed at the vanishing point needs one: see ensureVanishingPoint.
 */
export function randomBundle(W, H, opts = {}) {
  const s = opts.s ?? RANDOM_DEFAULTS;
  const palette = opts.palette ?? pick(palettePool(s, opts.palettes ?? PALETTES));
  const short = Math.min(W, H);
  const lineCount = intIn(s.lines);
  const strokeWidth = Math.max(1, Math.round((short * inRange(s.stroke)) / 100));
  const spacing = Math.round((strokeWidth * inRange(s.spacing)) / 100);
  const bundleWidth = lineCount * strokeWidth + (lineCount - 1) * spacing;
  const b = {
    id: uid(),
    lineCount,
    colors: paletteColors(palette, lineCount, randInt(0, palette.colors.length - 1)),
    strokeWidth,
    spacing,
    cap: either(s.cap, 'butt', 'round'),
    knockout: !!opts.knockout,
    points: randomPoints(W, H, strokeWidth, bundleWidth, s),
  };
  if (chance(s.perspective)) {
    b.perspective = true;
    b.taper = either(s.taper, 'linear', 'smooth');
    if (either(s.aim, 'widths', 'vp') === 'vp') {
      b.aimVP = true;
      b.vpK = 0; // fit when aimed (aimScales)
      // Narrow one end, so a vanishing point made for this bundle goes beyond it.
      b.points[Math.random() < 0.5 ? 0 : b.points.length - 1].scale = 0.5;
    } else {
      for (const p of b.points) p.scale = Math.round(inRange(s.widths)) / 100;
    }
  }
  return b;
}

/** Give design `d` a vanishing point if a bundle is aimed at one and it has none. */
export function ensureVanishingPoint(d) {
  const aimed = d.bundles.find((b) => b.perspective && b.aimVP);
  if (aimed && !d.vp) d.vp = defaultVanishingPoint(aimed);
  return d;
}

/** Bundle count from [lo, hi], each count half as likely as the one below it. */
function bundleCount([lo, hi]) {
  const n = Math.round(hi) - Math.round(lo) + 1;
  let r = Math.random() * (2 - 2 ** (1 - n));
  let k = 0;
  while (k < n - 1 && r >= 2 ** -k) { r -= 2 ** -k; k++; }
  return Math.round(lo) + k;
}

/**
 * A random design. `opts`: settings (`s`), the `palettes` to draw from, and the `background` to keep
 * when the settings don't take it from the palette (or the palette has none).
 */
export function randomDesign(W = 1600, H = 900, opts = {}) {
  const s = opts.s ?? RANDOM_DEFAULTS;
  const pool = palettePool(s, opts.palettes ?? PALETTES);
  const palette = pick(pool);
  const count = bundleCount(s.bundles);
  const knockout = s.knockout && count > 1;
  const bundles = Array.from({ length: count }, () => randomBundle(W, H, {
    s, knockout, palette: s.samePalette ? palette : pick(pool),
  }));
  const background = (s.paletteBg && palette.bg) || opts.background || palette.bg || '#ffffff';
  return ensureVanishingPoint({
    version: SCHEMA_VERSION,
    canvas: { width: W, height: H, background },
    bundles,
  });
}
