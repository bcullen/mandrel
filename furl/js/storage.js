// Furl's saved designs in localStorage, apart from Mandrel's. (Saved palettes are shared.) The keys say
// `ribbons`, the app's first name, so that designs saved under it still open.
import { createDesignStorage } from '../../tool-ui/js/designs-storage.js';
import { sanitizeDesign } from './state.js';

export { setErrorHandler } from '../../tool-ui/js/designs-storage.js';

export const {
  loadAutosave, markPristine, autosaveIsPristine, scheduleAutosave,
  listPresets, presetNames, savePreset, loadPreset, deletePreset, renamePreset,
} = createDesignStorage({ prefix: 'ribbons', sanitize: sanitizeDesign, isEmpty: (d) => !d.ribbons.length });
