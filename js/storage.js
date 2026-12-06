// localStorage persistence: debounced autosave plus named presets.
import { sanitizeDesign } from './state.js';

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
