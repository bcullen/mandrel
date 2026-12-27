// Sidebar and top bar: sets up each panel's module and re-syncs them all whenever the store changes.
// The inspector shows one panel at a time, for whatever is selected: a mandrel, the vanishing point,
// a bundle (with its selected turn pinned at the top), or, with nothing selected, the canvas.
import * as store from './state.js';
import { $, setSyncAll, bundleLabel } from './ui/common.js';
import { initGroups } from '../tool-ui/js/dom.js';
import { initTopbar, syncTopbar } from './ui/topbar.js';
import { initCanvasPanel, syncCanvasPanel } from './ui/canvas-panel.js';
import { initLayers, syncLayers, inspectorKind } from './ui/layers.js';
import { initBundlePanel, syncBundlePanel } from './ui/bundle-panel.js';
import { initColors, syncColors } from './ui/colors.js';
import { initPointPanel, syncPointPanel } from './ui/point-panel.js';
import { initMandrelPanel, syncMandrelPanel } from './ui/mandrel-panel.js';

export { markPristine, openShared } from './ui/designs.js';

function sync() {
  const design = store.getDesign();
  if (!design) return;
  const ui = store.getUI();
  syncTopbar(design);
  syncLayers(design, ui);

  const kind = inspectorKind(design, ui);
  const b = store.selectedBundle();
  const m = store.selectedMandrel();
  $('inspector-title').textContent = kind === 'mandrel'
    ? `Mandrel ⌀${Math.round(m.d)}`
    : kind === 'vp'
      ? 'Vanishing point'
      : kind === 'bundle'
        ? `${bundleLabel(design, b)}${b.hidden ? ' (hidden)' : ''}`
        : 'Canvas';
  $('bundle-actions').hidden = kind !== 'bundle';
  for (const k of ['canvas', 'vp', 'mandrel', 'bundle']) $(`panel-${k}`).hidden = kind !== k;

  // The canvas panel also feeds the vanishing point's panel, so keep it in step whatever is shown.
  syncCanvasPanel(design);
  if (kind === 'mandrel') syncMandrelPanel(design, ui, m);
  if (kind === 'bundle') {
    syncPointPanel(design, ui, b);
    syncBundlePanel(design, ui, b);
    syncColors(design, ui, b);
  }
}

export function initControls() {
  setSyncAll(sync);
  initTopbar();
  initCanvasPanel();
  initLayers();
  initBundlePanel();
  initColors();
  initPointPanel();
  initMandrelPanel();
  initGroups('mandrel:groups');
  store.subscribe(sync);
  sync();
}
