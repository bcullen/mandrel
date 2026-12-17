import * as store from './state.js';
import { randomDesign } from './random.js';
import { initEditor, renderStage } from './editor.js';
import { initControls, markPristine } from './controls.js';
import * as storage from './storage.js';
import { toast } from './export.js';

storage.setErrorHandler((msg) => toast(msg, 'error'));

initEditor();
initControls();

store.subscribe(({ designChanged }) => {
  if (designChanged) storage.scheduleAutosave(store.getDesign());
});

const saved = storage.loadAutosave();
store.init(saved || randomDesign(1600, 900));
if (!saved || storage.autosaveIsPristine()) markPristine();
renderStage();
