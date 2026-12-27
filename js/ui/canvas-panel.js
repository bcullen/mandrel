// Inspector panels for the design as a whole: the canvas (shown when nothing is selected) and the
// shared vanishing point (shown when it is selected).
import * as store from '../state.js';
import { isAimed } from '../state.js';
import { $, setVal, numOrNull, moveVanishingPoint, requestSync } from './common.js';
import { initCanvasControls, syncCanvasControls } from '../../tool-ui/js/canvas-controls.js';

/** Stretch the design to a new canvas size. */
function scale(d, sx, sy) {
  for (const b of d.bundles) for (const p of b.points) { p.x *= sx; p.y *= sy; }
  if (d.vp) d.vp = { x: Math.round(d.vp.x * sx), y: Math.round(d.vp.y * sy) };
  for (const m of d.mandrels) { m.x *= sx; m.y *= sy; }
}

export function initCanvasPanel() {
  initCanvasControls(store, scale);

  // The vanishing point's position, in both the canvas panel and its own.
  for (const [id, axis] of [['cvpx', 'x'], ['cvpy', 'y'], ['vpx', 'x'], ['vpy', 'y']]) {
    $(id).addEventListener('change', (e) => {
      const v = numOrNull(e.target.value);
      if (v != null) moveVanishingPoint(axis, v);
      else requestSync();
    });
  }
}

export function syncCanvasPanel(design) {
  syncCanvasControls(design);

  $('canvas-vp').hidden = !design.vp;
  if (design.vp) {
    for (const id of ['cvpx', 'vpx']) setVal($(id), Math.round(design.vp.x));
    for (const id of ['cvpy', 'vpy']) setVal($(id), Math.round(design.vp.y));
    const aimed = design.bundles.filter((b) => isAimed(b, design)).length;
    $('vp-users').textContent = aimed
      ? `${aimed} bundle${aimed > 1 ? 's are' : ' is'} aimed at it, so their widths follow it. Drag the crosshair on the canvas to move it.`
      : 'No bundle is aimed at it. Turn on Perspective › Aim at vanishing point for a bundle to use it.';
  }
}
