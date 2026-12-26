// A store: the design (undoable) plus UI state such as the selection (neither persisted nor undone).
// What a design is belongs to the app, which passes in how to validate and tidy one.
const HISTORY_LIMIT = 100;
const COALESCE_MS = 1000;

/**
 * - `ui`: the initial UI state.
 * - `sanitize(raw)`: a well-formed design from untrusted input.
 * - `normalize(design)`: restores derived values after an edit, in place.
 * - `selectFor(design)`: UI changes when a whole new design is put in place.
 * - `fixUI(ui, design)`: the UI state without selections that no longer exist.
 * - `patchUI(patch)`: lets the app add to a UI change.
 * - `failures(design)`: a count of broken things; an edit that raises it is refused and `onRefused` called.
 */
export function createStore({
  ui: initialUI,
  sanitize,
  normalize = () => {},
  selectFor = () => ({}),
  fixUI = (ui) => ui,
  patchUI = (patch) => patch,
  failures = () => 0,
  onRefused = () => {},
}) {
  let design = null;
  let ui = { ...initialUI };
  const listeners = new Set();
  const undoStack = [];
  const redoStack = [];
  let lastKey = null;
  let lastTime = 0;

  function emit(designChanged) {
    for (const fn of listeners) fn({ designChanged });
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

  function step(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(design));
    design = JSON.parse(from.pop());
    lastKey = null;
    ui = fixUI(ui, design);
    emit(true);
  }

  return {
    getDesign: () => design,
    getUI: () => ui,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Replace the design without recording history (startup). */
    init(d) {
      design = sanitize(d);
      undoStack.length = 0;
      redoStack.length = 0;
      ui = { ...ui, ...selectFor(design) };
      emit(true);
    },

    /**
     * Mutate the design. `key` coalesces rapid edits (slider drags) into one undo step;
     * `history: false` skips recording (used mid-drag after the first snapshot).
     * `validate(design)` returning false rolls the change back; update then returns false.
     */
    update(mutator, { history = true, key = null, validate = null } = {}) {
      const before = JSON.stringify(design);
      const failedBefore = failures(design);
      mutator(design);
      normalize(design);
      const broke = failures(design) > failedBefore;
      if (broke || (validate && !validate(design))) {
        design = JSON.parse(before);
        emit(true); // resync controls that already show the rejected value
        if (broke) onRefused();
        return false;
      }
      if (history) pushHistory(key, before);
      ui = fixUI(ui, design);
      emit(true);
      return true;
    },

    /** Replace the whole design as one undoable step (load preset, randomize all). */
    replace(d) {
      pushHistory(null);
      design = sanitize(d);
      ui = { ...ui, ...selectFor(design) };
      emit(true);
    },

    setUI(patch) {
      ui = fixUI({ ...ui, ...patchUI(patch) }, design);
      emit(false);
    },

    undo: () => step(undoStack, redoStack),
    redo: () => step(redoStack, undoStack),
  };
}
