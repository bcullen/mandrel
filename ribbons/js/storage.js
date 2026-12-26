// Ribbons' saved designs in localStorage, apart from Mandrel's. (Saved palettes are shared.)
import { createDesignStorage } from '../../js/shared/designs-storage.js';
import { sanitizeDesign } from './state.js';

export { setErrorHandler } from '../../js/shared/designs-storage.js';

export const {
  loadAutosave, markPristine, autosaveIsPristine, scheduleAutosave,
  listPresets, presetNames, savePreset, loadPreset, deletePreset, renamePreset,
} = createDesignStorage({ prefix: 'ribbons', sanitize: sanitizeDesign, isEmpty: (d) => !d.ribbons.length });
