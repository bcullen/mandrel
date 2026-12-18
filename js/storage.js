// localStorage persistence: debounced autosave plus named presets.
import { sanitizeDesign } from './state.js';
import { sanitizeRandomSettings } from './random.js';

const AUTOSAVE_KEY = 'mandrel:autosave';
const PRESETS_KEY = 'mandrel:presets';

let onError = () => {};
export const setErrorHandler = (fn) => { onError = fn; };

function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    onError(`Couldn't save to browser storage (${e.name || 'error'}).`);
    return false;
  }
}

export function loadAutosave() {
  const d = readJSON(AUTOSAVE_KEY);
  if (!d) return null;
  const clean = sanitizeDesign(d);
  return clean.bundles.length ? clean : null;
}

// The design as it was last randomized: an autosave that still matches it holds no work of the user's.
const PRISTINE_KEY = 'mandrel:pristine';

export function markPristine(design) {
  try { localStorage.setItem(PRISTINE_KEY, JSON.stringify(design)); } catch { /* not critical */ }
}

/** True when the autosaved design is untouched since it was randomized. */
export function autosaveIsPristine() {
  try {
    const a = localStorage.getItem(AUTOSAVE_KEY);
    return !!a && a === localStorage.getItem(PRISTINE_KEY);
  } catch {
    return false;
  }
}

let timer = null;
export function scheduleAutosave(design) {
  clearTimeout(timer);
  timer = setTimeout(() => writeJSON(AUTOSAVE_KEY, design), 500);
}

export function listPresets() {
  const p = readJSON(PRESETS_KEY);
  return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
}

export const presetNames = () => Object.keys(listPresets()).sort((a, b) => a.localeCompare(b));

export function savePreset(name, design) {
  const all = listPresets();
  all[name] = design;
  return writeJSON(PRESETS_KEY, all);
}

export function loadPreset(name) {
  const d = listPresets()[name];
  return d ? sanitizeDesign(d) : null;
}

export function deletePreset(name) {
  const all = listPresets();
  delete all[name];
  return writeJSON(PRESETS_KEY, all);
}

export function renamePreset(from, to) {
  const all = listPresets();
  if (!(from in all)) return false;
  all[to] = all[from];
  if (to !== from) delete all[from];
  return writeJSON(PRESETS_KEY, all);
}

// Custom color palettes, keyed by name: { bg: '#rrggbb' | null, colors: ['#rrggbb', ...] }.
const PALETTES_KEY = 'mandrel:palettes';
const HEX = /^#[0-9a-f]{6}$/i;

/** Saved palettes as [{ name, bg, colors }], sorted by name. Malformed entries are dropped. */
export function listPalettes() {
  const p = readJSON(PALETTES_KEY);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return [];
  return Object.entries(p)
    .map(([name, v]) => ({
      name,
      bg: v && HEX.test(v.bg) ? v.bg.toLowerCase() : null,
      colors: (Array.isArray(v?.colors) ? v.colors : []).filter((c) => HEX.test(c)).map((c) => c.toLowerCase()),
    }))
    .filter((v) => v.colors.length)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function savePalette(name, { bg, colors }) {
  const all = readJSON(PALETTES_KEY);
  const next = all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  next[name] = { bg: bg ?? null, colors };
  return writeJSON(PALETTES_KEY, next);
}

export function deletePalette(name) {
  const all = readJSON(PALETTES_KEY);
  if (!all || typeof all !== 'object' || !(name in all)) return false;
  delete all[name];
  return writeJSON(PALETTES_KEY, all);
}

// Randomize settings (see RANDOM_DEFAULTS in random.js).
const RANDOM_KEY = 'mandrel:random';

export const loadRandomSettings = () => sanitizeRandomSettings(readJSON(RANDOM_KEY));
export const saveRandomSettings = (s) => writeJSON(RANDOM_KEY, s);
