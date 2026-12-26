// Random compositions. Ribbons fan out from a hub just off one edge of the canvas, where they pinch
// together, and sweep across it. A first set covers the whole canvas between them; two or three
// more curl across on top, and some designs add one that stops partway, its bands ending in steps.
import { SCHEMA_VERSION } from './state.js';
import { SEQUENCES } from './palettes.js';

export const uid = () => 'r' + Math.random().toString(36).slice(2, 9);

const RAD = Math.PI / 180;
// How far along the ribbon each station is, as a share of its reach. Close together near the hub,
// where it bends most.
const STEPS = [0, 0.1, 0.27, 0.55, 1];
const round = (p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });

/** `rng` can be a seeded generator, for repeatable results. */
export function randomDesign(width, height, { rng = Math.random, sequences = SEQUENCES } = {}) {
  const rand = (a, b) => a + rng() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const sign = () => (rng() < 0.5 ? -1 : 1);

  const short = Math.min(width, height);
  const reach = Math.hypot(width, height) * 1.7; // past the far corner, with room for the ends' slant

  // The hub, and the direction from it straight into the canvas.
  const out = rand(0.01, 0.1) * short;
  const along = rand(0.18, 0.85);
  const [hub, inward] = pick([
    [{ x: along * width, y: height + out }, -90],
    [{ x: along * width, y: -out }, 90],
    [{ x: -out, y: along * height }, 0],
    [{ x: width + out, y: along * height }, 180],
  ]);

  const palette = pick(sequences);
  let at = randInt(0, palette.colors.length - 1);

  /** Edges leave the hub `swirl` degrees off the angles `from` and `to` and curl round to them. */
  function ribbon(from, to, swirl, { pinch, bands, sway = 0, length = reach, steps = 0, uneven = [0.5, 0.9] }) {
    const start = { x: hub.x + rand(-0.01, 0.01) * short, y: hub.y + rand(-0.01, 0.01) * short };
    const edge = (angle, side) => STEPS.map((s) => {
      const turn = angle + swirl * (1 - s) ** 1.6 + sway * Math.sin(s * Math.PI * 2);
      const a = turn * RAD;
      const w = side * pinch * (1 - s) / 2; // keeps the pinch from closing to a single point
      return round({
        x: start.x + Math.cos(a) * length * s - Math.sin(a) * w,
        y: start.y + Math.sin(a) * length * s + Math.cos(a) * w,
      });
    });
    const a = edge(from, -1);
    const b = edge(to, 1);
    // Each ribbon carries on through the loop of colors a little past where the last one stopped.
    const count = Math.max(4, Math.min(palette.colors.length, Math.round(bands * rand(0.65, 1))));
    const colors = Array.from({ length: count }, (_, i) => palette.colors[(at + i) % palette.colors.length]);
    at += count + randInt(1, 3);
    return {
      id: uid(),
      stations: a.map((p, i) => ({ a: p, b: b[i] })),
      bands,
      variation: Math.round(rand(...uneven) * 100) / 100,
      steps,
      seed: Math.floor(rng() * 0xffffffff),
      colors,
      reverse: rng() < 0.5,
    };
  }

  // Cover the canvas: neighbors overlap by more than their swirls can differ.
  const swirl = sign() * rand(35, 75);
  const count = randInt(3, 4);
  const lo = inward - 100 - Math.max(0, swirl);
  const hi = inward + 100 - Math.min(0, swirl);
  const cuts = [lo];
  for (let i = 1; i < count; i++) cuts.push(lo + ((hi - lo) * (i + rand(-0.2, 0.2))) / count);
  cuts.push(hi);
  const cover = cuts.slice(0, -1).map((from, i) => ribbon(from - 9, cuts[i + 1] + 9, swirl + rand(-8, 8), {
    pinch: rand(0.01, 0.05) * short, bands: randInt(16, 24),
  }));
  for (let i = cover.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [cover[i], cover[j]] = [cover[j], cover[i]];
  }

  // Curl more ribbons over them, mostly against the others' direction so they cross.
  // The first of them is wide and heads for the middle of the canvas.
  const middle = Math.atan2(height / 2 - hub.y, width / 2 - hub.x) / RAD;
  const over = Array.from({ length: randInt(2, 3) }, (_, i) => {
    const mid = i === 0 ? middle + rand(-20, 20) : inward + rand(-65, 65);
    const half = i === 0 ? rand(16, 28) : rand(9, 22);
    return ribbon(mid - half, mid + half, -Math.sign(swirl) * rand(30, 85), {
      pinch: rand(0.02, 0.08) * short, bands: randInt(12, 18), sway: rand(-10, 10),
    });
  });

  // End a ribbon inside the canvas, at the farthest of three random spots so it has room to spread.
  const stepped = [];
  if (rng() < 0.6) {
    const spots = [0, 1, 2].map(() => {
      const x = rand(0.2, 0.8) * width - hub.x;
      const y = rand(0.2, 0.8) * height - hub.y;
      return { angle: Math.atan2(y, x) / RAD, length: Math.hypot(x, y) };
    });
    const { angle, length } = spots.reduce((far, s) => (s.length > far.length ? s : far));
    const half = rand(17, 27);
    stepped.push(ribbon(angle - half, angle + half, sign() * rand(20, 60), {
      pinch: rand(0.02, 0.08) * short,
      bands: randInt(10, 16),
      length: length * 1.1, // the steps bring the average end back to the spot
      steps: Math.round(rand(0.15, 0.3) * 100) / 100,
      uneven: [0.3, 0.6],
    }));
  }

  return {
    version: SCHEMA_VERSION,
    canvas: { width, height, background: palette.bg },
    outline: { on: true, width: Math.max(0.5, Math.round(short * 0.0008 * 10) / 10), color: '#000000' },
    ribbons: [...cover, ...over, ...stepped],
  };
}

/** One more ribbon for `design`, with colors from the sequence its others use when there is one. */
export function randomRibbon({ canvas, ribbons }) {
  const own = SEQUENCES.find((s) => ribbons.some((r) => r.colors.every((c) => s.colors.includes(c))));
  return randomDesign(canvas.width, canvas.height, own ? { sequences: [own] } : {}).ribbons.at(-1);
}
