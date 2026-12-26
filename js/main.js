import * as store from './state.js';
import { randomDesign } from './random.js';
import { initEditor, renderStage } from './editor.js';
import { initControls, markPristine, openShared } from './controls.js';
import * as storage from './storage.js';
import { toast } from './export.js';
import { decodeDesign, sharedFromHash } from './share.js';

storage.setErrorHandler((msg) => toast(msg, 'error'));

/** The design in the address bar's share link, if any. Clears the link, so a reload keeps later edits. */
async function takeShared() {
  const code = sharedFromHash(location.hash);
  if (code === null) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    return await decodeDesign(code);
  } catch {
    toast('This share link is damaged or can’t be read', 'error');
    return null;
  }
}

// Read before anything is drawn, so another design doesn't flash up first.
const shared = await takeShared();

initEditor();
initControls();

store.subscribe(({ designChanged }) => {
  if (designChanged) storage.scheduleAutosave(store.getDesign());
});

const saved = storage.loadAutosave();
store.init(saved || randomDesign(1600, 900));
if (!saved || storage.autosaveIsPristine()) markPristine();
if (shared) openShared(shared);
renderStage();

// A share link pasted into a tab that already has Mandrel open.
window.addEventListener('hashchange', async () => {
  const d = await takeShared();
  if (d) openShared(d);
});
