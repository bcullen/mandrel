// Store: the design (persisted, undoable) plus UI selection (neither persisted nor undone).
import { PALETTES, paletteColors } from './palettes.js';

export const SCHEMA_VERSION = 1;
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000;
const HEX = /^#[0-9a-f]{6}$/i;
/** Range of a point's width scale in perspective mode (5%–400%). */
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4;

let design = null;
let ui = { bundleId: null, pointIndex: null };
const listeners = new Set();
const undoStack = [];
const redoStack = [];
let lastKey = null;
let lastTime = 0;

export const getDesign = () => design;
export const getUI = () => ui;
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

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
  ui = { bundleId: design.bundles[0]?.id ?? null, pointIndex: null };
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
  mutator(design);
  normalizeDesign(design);
  if (validate && !validate(design)) {
    design = JSON.parse(before);
    emit(true); // resync controls that already show the rejected value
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
  ui = { bundleId: design.bundles[0]?.id ?? null, pointIndex: null };
  emit(true);
}

export function setUI(patch) {
  ui = { ...ui, ...patch };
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

function fixSelection() {
  const b = selectedBundle();
  if (!b) {
    ui = { bundleId: null, pointIndex: null };
  } else if (ui.pointIndex != null && (ui.pointIndex < 0 || ui.pointIndex >= b.points.length)) {
    ui = { ...ui, pointIndex: null };
  }
}

const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** Keep derived invariants: colors array length matches lineCount, etc. */
export function normalizeDesign(d) {
  for (const b of d.bundles) {
    b.lineCount = Math.round(clampNum(b.lineCount, 1, 8, 4));
    if (b.colors.length !== b.lineCount) {
      const base = b.colors.length ? b.colors : PALETTES[0].colors;
      b.colors = Array.from({ length: b.lineCount }, (_, i) => base[i % base.length]);
    }
  }
  return d;
}

/** Validate untrusted input (localStorage, presets) into a well-formed design. */
export function sanitizeDesign(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const c = src.canvas || {};
  const width = Math.round(clampNum(c.width, 50, 8000, 1600));
  const height = Math.round(clampNum(c.height, 50, 8000, 900));
  const background = c.background === 'transparent' || HEX.test(c.background) ? c.background : '#f6ecd9';
  const bundles = (Array.isArray(src.bundles) ? src.bundles : []).map((b, i) => {
    const points = (Array.isArray(b.points) ? b.points : [])
      .filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
      .map((p) => ({
        x: Number(p.x),
        y: Number(p.y),
        corner: {
          type: p.corner?.type === 'angle' ? 'angle' : 'round',
          radius: clampNum(p.corner?.radius, 0, 5000, 40),
        },
        scale: clampNum(p.scale, MIN_SCALE, MAX_SCALE, 1),
      }));
    const lineCount = Math.round(clampNum(b.lineCount, 1, 8, 4));
    const colors = (Array.isArray(b.colors) ? b.colors : []).filter((x) => HEX.test(x));
    return {
      id: typeof b.id === 'string' && b.id ? b.id : `b${i}${Math.random().toString(36).slice(2, 7)}`,
      lineCount,
      colors: colors.length ? colors : paletteColors(PALETTES[0], lineCount),
      strokeWidth: clampNum(b.strokeWidth, 1, 400, 24),
      spacing: clampNum(b.spacing, 0, 400, 8),
      cap: b.cap === 'round' ? 'round' : 'butt',
      knockout: !!b.knockout,
      radiusAtEdge: !!b.radiusAtEdge,
      perspective: !!b.perspective,
      taper: b.taper === 'smooth' ? 'smooth' : 'linear',
      points,
    };
  }).filter((b) => b.points.length >= 2);
  // Ensure unique ids.
  const seen = new Set();
  for (const b of bundles) {
    while (seen.has(b.id)) b.id += 'x';
    seen.add(b.id);
  }
  return normalizeDesign({ version: SCHEMA_VERSION, canvas: { width, height, background }, bundles });
}
