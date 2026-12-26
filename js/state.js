// Store: the design (persisted, undoable) plus UI selection (neither persisted nor undone).
import { PALETTES, paletteColors } from './palettes.js';
import { solveWraps, MAX_DIAMETER } from './mandrel.js';

export const SCHEMA_VERSION = 1;
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000;
const HEX = /^#[0-9a-f]{6}$/i;
// Ids end up in the editor's markup, so untrusted ones must be plain.
const ID = /^[\w-]{1,40}$/;
const validId = (id) => typeof id === 'string' && ID.test(id);
/** Range of a point's width scale in perspective mode (5%–400%). */
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4;

let design = null;
// mandrelId: the selected mandrel. vpSelected: the vanishing point is selected.
// tool: how clicks on the canvas behave: 'select', 'point' (add turns), 'pen' (draw a new bundle)
// 'mandrel' (draw one) or 'hand' (move the whole design).
let ui = { bundleId: null, pointIndex: null, mandrelId: null, vpSelected: false, tool: 'select' };
let onWrapError = () => {};
const listeners = new Set();
const undoStack = [];
const redoStack = [];
let lastKey = null;
let lastTime = 0;

export const getDesign = () => design;
export const getUI = () => ui;
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

/** Called when an edit is refused because a wrap could no longer reach its mandrel. */
export function setWrapErrorHandler(fn) {
  onWrapError = fn;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(designChanged) {
  for (const fn of listeners) fn({ designChanged });
}

/** Replace the design without recording history (startup). */
export function init(d) {
  design = sanitizeDesign(d);
  undoStack.length = 0;
  redoStack.length = 0;
  ui = { ...ui, bundleId: design.bundles[0]?.id ?? null, pointIndex: null, mandrelId: null, vpSelected: false };
  emit(true);
}

function pushHistory(key, snapshot = JSON.stringify(design)) {
  const now = Date.now();
  if (!(key && key === lastKey && now - lastTime < COALESCE_MS)) {
    undoStack.push(snapshot);
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
    redoStack.length = 0;
  }
  lastKey = key;
  lastTime = now;
}

/**
 * Mutate the design. `key` coalesces rapid edits (slider drags) into one undo step;
 * `history: false` skips recording (used mid-drag after the first snapshot).
 * `validate(design)` returning false rolls the change back; update then returns false.
 */
export function update(mutator, { history = true, key = null, validate = null } = {}) {
  const before = JSON.stringify(design);
  const failedBefore = wrapFailures(design);
  mutator(design);
  normalizeDesign(design);
  const wrapBroke = wrapFailures(design) > failedBefore;
  if (wrapBroke || (validate && !validate(design))) {
    design = JSON.parse(before);
    emit(true); // resync controls that already show the rejected value
    if (wrapBroke) onWrapError();
    return false;
  }
  if (history) pushHistory(key, before);
  fixSelection();
  emit(true);
  return true;
}

/** Replace the whole design as one undoable step (load preset, randomize all). */
export function replace(d) {
  pushHistory(null);
  design = sanitizeDesign(d);
  ui = { ...ui, bundleId: design.bundles[0]?.id ?? null, pointIndex: null, mandrelId: null, vpSelected: false };
  emit(true);
}

export function setUI(patch) {
  // Selecting anything else lets go of the vanishing point.
  const selects = 'bundleId' in patch || 'pointIndex' in patch || 'mandrelId' in patch;
  ui = { ...ui, ...(selects && !('vpSelected' in patch) ? { vpSelected: false } : {}), ...patch };
  fixSelection();
  emit(false);
}

export function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(design));
  design = JSON.parse(undoStack.pop());
  lastKey = null;
  fixSelection();
  emit(true);
}

export function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(design));
  design = JSON.parse(redoStack.pop());
  lastKey = null;
  fixSelection();
  emit(true);
}

export function selectedBundle() {
  return design?.bundles.find((b) => b.id === ui.bundleId) || null;
}

export function selectedMandrel() {
  return design?.mandrels.find((m) => m.id === ui.mandrelId) || null;
}

function fixSelection() {
  if (ui.mandrelId != null && !selectedMandrel()) ui = { ...ui, mandrelId: null };
  if (ui.vpSelected && !design?.vp) ui = { ...ui, vpSelected: false };
  const b = selectedBundle();
  if (!b) {
    ui = { ...ui, bundleId: null, pointIndex: null };
  } else if (ui.pointIndex != null && (ui.pointIndex < 0 || ui.pointIndex >= b.points.length)) {
    ui = { ...ui, pointIndex: null };
  }
}

const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** True when bundle `b`'s widths follow the design's shared vanishing point. */
export const isAimed = (b, d) => !!(b.perspective && b.aimVP && d.vp);

/**
 * Widths of a bundle aimed at the vanishing point: each point's scale is proportional to its
 * distance from it (s = vpK × distance), so a straight segment heading for the vanishing point
 * converges on it exactly. When vpK isn't set yet, it is chosen so the bundle keeps its width where
 * it is farthest from the vanishing point.
 */
export function aimScales(b, vp) {
  if (!(b.vpK > 0)) {
    const far = b.points.reduce((f, p) => (dist(p, vp) > dist(f, vp) ? p : f), b.points[0]);
    b.vpK = (Number.isFinite(far.scale) ? far.scale : 1) / Math.max(1, dist(far, vp));
  }
  for (const p of b.points) {
    p.scale = Math.round(clampNum(b.vpK * dist(p, vp), MIN_SCALE, MAX_SCALE, 1) * 1000) / 1000;
  }
}

/**
 * Set the width at point `i`. On a bundle aimed at the vanishing point this resizes the whole
 * bundle instead, keeping its proportions (normalizeDesign then recomputes every point).
 */
export function setPointScale(b, i, s, d) {
  if (isAimed(b, d)) b.vpK = s / Math.max(1, dist(b.points[i], d.vp));
  else b.points[i].scale = s;
}

/**
 * Where to put the vanishing point when a bundle is first aimed and the design has none: beyond the
 * bundle's narrower end, along that end's direction, half the bundle's length away.
 */
export function defaultVanishingPoint(b) {
  const pts = b.points;
  const n = pts.length;
  const scale = (p) => (Number.isFinite(p.scale) ? p.scale : 1);
  const atEnd = scale(pts[n - 1]) < scale(pts[0]);
  const [tip, prev] = atEnd ? [pts[n - 1], pts[n - 2]] : [pts[0], pts[1]];
  let length = 0;
  for (let i = 1; i < n; i++) length += dist(pts[i], pts[i - 1]);
  const l = Math.max(1, dist(tip, prev));
  const k = (0.5 * length) / l;
  return { x: Math.round(tip.x + (tip.x - prev.x) * k), y: Math.round(tip.y + (tip.y - prev.y) * k) };
}

/**
 * Recompute a bundle's derived points: wraps round mandrels, then widths aimed at the vanishing
 * point. An aimed wrap's width depends on where it ends up, so the two are settled together.
 * Returns false when a wrap can't be solved (its points are then left as they were).
 */
export function normalizeBundle(b, d) {
  const mandrels = d.mandrels || [];
  let ok = solveWraps(b, mandrels);
  if (isAimed(b, d)) {
    aimScales(b, d.vp);
    if (b.points.some((p) => p.wrap)) {
      for (let k = 0; k < 3; k++) {
        ok = solveWraps(b, mandrels);
        aimScales(b, d.vp);
      }
    }
  }
  return ok;
}

/** Number of bundles in `d` with a wrap that can't reach its mandrel (`d` itself is not changed). */
export function wrapFailures(d) {
  if (!d?.mandrels?.length) return 0;
  return d.bundles.filter((b) => b.points.some((p) => p.wrap) && !solveWraps(structuredClone(b), d.mandrels)).length;
}

/** Keep derived invariants: colors array length matches lineCount, wraps, aimed widths, etc. */
export function normalizeDesign(d) {
  if (!Array.isArray(d.mandrels)) d.mandrels = [];
  for (const m of d.mandrels) m.d = clampNum(m.d, 0, MAX_DIAMETER, 100);
  for (const b of d.bundles) {
    b.lineCount = Math.round(clampNum(b.lineCount, 1, 8, 4));
    if (b.colors.length !== b.lineCount) {
      const base = b.colors.length ? b.colors : PALETTES[0].colors;
      b.colors = Array.from({ length: b.lineCount }, (_, i) => base[i % base.length]);
    }
    normalizeBundle(b, d);
  }
  return d;
}

/**
 * Move bundle `b`'s mandrels along with a transform of the whole bundle (`f` maps a center), so its
 * wraps keep their shape. A mandrel another bundle is also wrapped round stays put, and this bundle
 * lets go of it instead. `mirror` flips which way round each wrap goes (a mirrored bundle).
 */
export function carryMandrels(d, b, f, { mirror = false } = {}) {
  const used = new Set(b.points.filter((p) => p.wrap).map((p) => p.wrap.m));
  for (const id of used) {
    const shared = d.bundles.some((o) => o.id !== b.id && o.points.some((p) => p.wrap?.m === id));
    const m = d.mandrels.find((x) => x.id === id);
    if (shared || !m) {
      for (const p of b.points) if (p.wrap?.m === id) delete p.wrap;
    } else {
      Object.assign(m, f({ x: m.x, y: m.y }));
    }
  }
  if (mirror) for (const p of b.points) if (p.wrap) p.wrap.s = -p.wrap.s;
}

/** Remove every wrap from bundle `b`; its points keep their places. */
export function unwrapAll(b) {
  for (const p of b.points) delete p.wrap;
}

/** Validate untrusted input (localStorage, presets, share links) into a well-formed design. */
export function sanitizeDesign(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const c = src.canvas || {};
  const width = Math.round(clampNum(c.width, 50, 8000, 1600));
  const height = Math.round(clampNum(c.height, 50, 8000, 900));
  const background = c.background === 'transparent' || HEX.test(c.background) ? c.background : '#f6ecd9';
  const bundles = (Array.isArray(src.bundles) ? src.bundles : []).filter((b) => b && typeof b === 'object').map((b, i) => {
    const points = (Array.isArray(b.points) ? b.points : [])
      .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
      .map((p) => ({
        x: clampNum(p.x, -100000, 100000, 0),
        y: clampNum(p.y, -100000, 100000, 0),
        corner: {
          type: p.corner?.type === 'angle' ? 'angle' : 'round',
          radius: clampNum(p.corner?.radius, 0, 5000, 40),
        },
        scale: clampNum(p.scale, MIN_SCALE, MAX_SCALE, 1),
        ...(p.wrap && typeof p.wrap.m === 'string' && (p.wrap.s === 1 || p.wrap.s === -1)
          ? { wrap: { m: p.wrap.m, s: p.wrap.s } }
          : {}),
      }));
    const lineCount = Math.round(clampNum(b.lineCount, 1, 8, 4));
    const colors = (Array.isArray(b.colors) ? b.colors : []).filter((x) => HEX.test(x));
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 60) : '';
    return {
      id: validId(b.id) ? b.id : `b${i}${Math.random().toString(36).slice(2, 7)}`,
      ...(name ? { name } : {}),
      ...(b.hidden === true ? { hidden: true } : {}),
      lineCount,
      colors: colors.length ? colors : paletteColors(PALETTES[0], lineCount),
      strokeWidth: clampNum(b.strokeWidth, 1, 400, 24),
      spacing: clampNum(b.spacing, 0, 400, 8),
      cap: b.cap === 'round' ? 'round' : 'butt',
      knockout: !!b.knockout,
      radiusAtEdge: !!b.radiusAtEdge,
      perspective: !!b.perspective,
      taper: b.taper === 'smooth' ? 'smooth' : 'linear',
      aimVP: !!b.aimVP,
      vpK: clampNum(b.vpK, 0, 100, 0),
      points,
    };
  }).filter((b) => b.points.length >= 2);
  // Ensure unique ids.
  const seen = new Set();
  for (const b of bundles) {
    while (seen.has(b.id)) b.id += 'x';
    seen.add(b.id);
  }
  const v = src.vp;
  const vp = v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y))
    ? { x: clampNum(v.x, -100000, 100000, 0), y: clampNum(v.y, -100000, 100000, 0) }
    : null;
  const mids = new Set();
  const mandrels = (Array.isArray(src.mandrels) ? src.mandrels : [])
    .filter((m) => m && Number.isFinite(Number(m.x)) && Number.isFinite(Number(m.y)))
    .map((m, i) => {
      let id = validId(m.id) ? m.id : `m${i}${Math.random().toString(36).slice(2, 7)}`;
      while (mids.has(id)) id += 'x';
      mids.add(id);
      return {
        id,
        x: clampNum(m.x, -100000, 100000, 0),
        y: clampNum(m.y, -100000, 100000, 0),
        d: clampNum(m.d, 0, MAX_DIAMETER, 100),
      };
    });
  return normalizeDesign({ version: SCHEMA_VERSION, canvas: { width, height, background }, vp, mandrels, bundles });
}
