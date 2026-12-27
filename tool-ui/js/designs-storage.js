// localStorage persistence: debounced autosave plus named presets for each app, and the custom
// palettes the apps share.
import { HEX } from './sanitize.js';

let onError = () => {};
export const setErrorHandler = (fn) => { onError = fn; };

export function readJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    onError(`Couldn't save to browser storage (${e.name || 'error'}).`);
    return false;
  }
}

/**
 * Autosave and saved designs under `prefix`, so each app keeps its own. `sanitize(raw)` makes a
 * stored design well-formed; `isEmpty(design)` says there is nothing in it worth loading.
 */
export function createDesignStorage({ prefix, sanitize, isEmpty }) {
  const AUTOSAVE_KEY = `${prefix}:autosave`;
  const PRESETS_KEY = `${prefix}:presets`;
  // The design as it was last randomized: an autosave that still matches it holds no work of the user's.
  const PRISTINE_KEY = `${prefix}:pristine`;
  let timer = null;

  function loadAutosave() {
    const d = readJSON(AUTOSAVE_KEY);
    if (!d) return null;
    const clean = sanitize(d);
    return isEmpty(clean) ? null : clean;
  }

  function markPristine(design) {
    try { localStorage.setItem(PRISTINE_KEY, JSON.stringify(design)); } catch { /* not critical */ }
  }

  /** True when the autosaved design is untouched since it was randomized. */
  function autosaveIsPristine() {
    try {
      const a = localStorage.getItem(AUTOSAVE_KEY);
      return !!a && a === localStorage.getItem(PRISTINE_KEY);
    } catch {
      return false;
    }
  }

  function scheduleAutosave(design) {
    clearTimeout(timer);
    timer = setTimeout(() => writeJSON(AUTOSAVE_KEY, design), 500);
  }

  function listPresets() {
    const p = readJSON(PRESETS_KEY);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  }

  const presetNames = () => Object.keys(listPresets()).sort((a, b) => a.localeCompare(b));

  function savePreset(name, design) {
    const all = listPresets();
    all[name] = design;
    return writeJSON(PRESETS_KEY, all);
  }

  function loadPreset(name) {
    const d = listPresets()[name];
    return d ? sanitize(d) : null;
  }

  function deletePreset(name) {
    const all = listPresets();
    delete all[name];
    return writeJSON(PRESETS_KEY, all);
  }

  function renamePreset(from, to) {
    const all = listPresets();
    if (!(from in all)) return false;
    all[to] = all[from];
    if (to !== from) delete all[from];
    return writeJSON(PRESETS_KEY, all);
  }

  return {
    loadAutosave, markPristine, autosaveIsPristine, scheduleAutosave,
    listPresets, presetNames, savePreset, loadPreset, deletePreset, renamePreset,
  };
}

// Custom color palettes, shared by the apps (the key predates the second one) and keyed by name:
// { bg: '#rrggbb' | null, colors: ['#rrggbb', ...] }.
const PALETTES_KEY = 'mandrel:palettes';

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
