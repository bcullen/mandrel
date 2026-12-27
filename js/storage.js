// Mandrel's saved designs and settings in localStorage.
import { sanitizeDesign } from './state.js';
import { sanitizeRandomSettings } from './random.js';
import { createDesignStorage, readJSON, writeJSON } from '../tool-ui/js/designs-storage.js';

export { setErrorHandler, listPalettes, savePalette, deletePalette } from '../tool-ui/js/designs-storage.js';

export const {
  loadAutosave, markPristine, autosaveIsPristine, scheduleAutosave,
  listPresets, presetNames, savePreset, loadPreset, deletePreset, renamePreset,
} = createDesignStorage({ prefix: 'mandrel', sanitize: sanitizeDesign, isEmpty: (d) => !d.bundles.length });

// Randomize settings (see RANDOM_DEFAULTS in random.js).
const RANDOM_KEY = 'mandrel:random';

export const loadRandomSettings = () => sanitizeRandomSettings(readJSON(RANDOM_KEY));
export const saveRandomSettings = (s) => writeJSON(RANDOM_KEY, s);
