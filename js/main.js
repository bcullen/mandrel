import * as store from './state.js';
import { randomDesign } from './random.js';
import { initEditor, renderStage } from './editor.js';
import { initControls, markPristine, openShared } from './controls.js';
import * as storage from './storage.js';
import { initPage } from './page.js';
import { toast } from '../tool-ui/js/output.js';
import { decodeDesign } from './share.js';
import { takeShared } from '../tool-ui/js/link.js';

storage.setErrorHandler((msg) => toast(msg, 'error'));

const onBadLink = () => toast('This share link is damaged or can’t be read', 'error');

// Before reading the link, so the top bar is there from the start.
initPage();

// Read before anything is drawn, so another design doesn't flash up first.
const shared = await takeShared(decodeDesign, onBadLink);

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
  const d = await takeShared(decodeDesign, onBadLink);
  if (d) openShared(d);
});
