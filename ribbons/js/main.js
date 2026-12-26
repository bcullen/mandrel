import * as store from './state.js';
import { DEFAULT_CANVAS } from './state.js';
import * as storage from './storage.js';
import { decodeDesign } from './share.js';
import { randomDesign } from './random.js';
import { initEditor } from './editor.js';
import { initPanels } from './panels.js';
import { initTopbar } from './topbar.js';
import { toast } from '../../js/shared/output.js';
import { takeShared } from '../../js/shared/link.js';
import { markPristine, openShared } from '../../js/shared/designs.js';

storage.setErrorHandler((msg) => toast(msg, 'error'));
const onBadLink = () => toast('This share link is damaged or can’t be read', 'error');

// Read before anything is drawn, so another design doesn't flash up first.
const shared = await takeShared(decodeDesign, onBadLink);

initTopbar();
initPanels();
initEditor();
store.subscribe(({ designChanged }) => {
  if (designChanged) storage.scheduleAutosave(store.getDesign());
});

const saved = storage.loadAutosave();
store.init(saved || randomDesign(DEFAULT_CANVAS.width, DEFAULT_CANVAS.height));
if (!saved || storage.autosaveIsPristine()) markPristine();
if (shared) openShared(shared);

// A share link pasted into a tab that already has Ribbons open.
window.addEventListener('hashchange', async () => {
  const d = await takeShared(decodeDesign, onBadLink);
  if (d) openShared(d);
});
