// Furl's store, and the checks that make an untrusted design (storage, share links) well-formed.
import { createStore } from '../../tool-ui/js/history.js';
import { HEX, validId, clampNum, sanitizeCanvas } from '../../tool-ui/js/sanitize.js';
import { SEQUENCES } from './palettes.js';

export const SCHEMA_VERSION = 1;
export const LIMITS = Object.freeze({ stations: [2, 8], bands: [1, 40], colors: 24, outline: [0.1, 20] });

const FAR = 100000;
export const DEFAULT_CANVAS = { width: 1200, height: 1500 };

const finite = (p) => p && typeof p === 'object' && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
const point = (p) => ({ x: clampNum(p.x, -FAR, FAR, 0), y: clampNum(p.y, -FAR, FAR, 0) });

function sanitizeRibbon(r, i) {
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, 60) : '';
  const colors = (Array.isArray(r.colors) ? r.colors : []).filter((c) => HEX.test(c)).slice(0, LIMITS.colors);
  return {
    id: validId(r.id) ? r.id : `r${i}${Math.random().toString(36).slice(2, 7)}`,
    ...(name ? { name } : {}),
    ...(r.hidden === true ? { hidden: true } : {}),
    stations: (Array.isArray(r.stations) ? r.stations : [])
      .filter((s) => finite(s?.a) && finite(s?.b))
      .slice(0, LIMITS.stations[1])
      .map((s) => ({ a: point(s.a), b: point(s.b) })),
    bands: Math.round(clampNum(r.bands, ...LIMITS.bands, 14)),
    variation: clampNum(r.variation, 0, 1, 0.6),
    steps: clampNum(r.steps, 0, 1, 0),
    seed: Math.floor(clampNum(r.seed, 0, 0xffffffff, 1)),
    colors: colors.length ? colors : SEQUENCES[0].colors.slice(0, 8),
    reverse: !!r.reverse,
  };
}

export function sanitizeDesign(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const o = src.outline || {};
  const ribbons = (Array.isArray(src.ribbons) ? src.ribbons : [])
    .filter((r) => r && typeof r === 'object')
    .map(sanitizeRibbon)
    .filter((r) => r.stations.length >= LIMITS.stations[0]);
  const seen = new Set();
  for (const r of ribbons) {
    // Numbered rather than lengthened, so ids stay short however many clash.
    for (let k = 2, id = r.id.slice(0, 30); seen.has(r.id); k++) r.id = `${id}-${k}`;
    seen.add(r.id);
  }
  return {
    version: SCHEMA_VERSION,
    canvas: sanitizeCanvas(src.canvas, DEFAULT_CANVAS),
    outline: {
      on: o.on !== false,
      width: clampNum(o.width, ...LIMITS.outline, 1),
      color: HEX.test(o.color) ? o.color : '#000000',
    },
    ribbons,
  };
}

// tool: 'select' or 'hand' (move every ribbon as one). stationIndex: the selected station of the selected ribbon.
export const {
  getDesign, getUI, canUndo, canRedo, subscribe, init, update, replace, setUI, undo, redo,
} = createStore({
  ui: { tool: 'select', ribbonId: null, stationIndex: null },
  sanitize: sanitizeDesign,
  selectFor: () => ({ ribbonId: null, stationIndex: null }),
  fixUI: (ui, design) => {
    const r = design?.ribbons.find((x) => x.id === ui.ribbonId);
    if (!r) return { ...ui, ribbonId: null, stationIndex: null };
    return ui.stationIndex != null && !r.stations[ui.stationIndex] ? { ...ui, stationIndex: null } : ui;
  },
});

export const selectedRibbon = () => getDesign()?.ribbons.find((r) => r.id === getUI().ribbonId) || null;
