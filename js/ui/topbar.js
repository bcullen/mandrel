// Mandrel's top bar: the shared one (see tool-ui/js/topbar.js) and the randomize settings pane.
import * as store from '../state.js';
import * as storage from '../storage.js';
import { randomDesign } from '../random.js';
import { renderSVG } from '../render.js';
import { shareURL } from '../share.js';
import * as topbar from '../../tool-ui/js/topbar.js';
import { initRandomizePane, randomOptions } from './randomize.js';

export function initTopbar() {
  topbar.initTopbar({
    prefix: 'mandrel',
    fileName: 'mandrel',
    store,
    storage,
    renderSVG,
    shareURL,
    describe: (d) => `${d.bundles.length} bundle${d.bundles.length === 1 ? '' : 's'}`,
    randomize: ({ canvas: { width, height, background } }) => randomDesign(width, height, { ...randomOptions(), background }),
    showCanvas: () => store.setUI({ bundleId: null, pointIndex: null, mandrelId: null, vpSelected: false }),
  });
  initRandomizePane();
}
