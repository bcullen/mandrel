// Inspector for the selected bundle: duplicate / randomize / delete in its header, and the Lines,
// Perspective and Options groups. (Colors and the selected turn have modules of their own.)
import * as store from '../state.js';
import { isAimed } from '../state.js';
import { pointScale } from '../render.js';
import { randomBundle, ensureVanishingPoint, uid } from '../random.js';
import { randomOptions } from './randomize.js';
import { toast } from '../../tool-ui/js/output.js';
import { extendColors } from '../../tool-ui/js/palettes.js';
import { allPalettes } from './colors.js';
import {
  $, setVal, numOrNull, editBundle, bindSlider, syncSlider, bundleOrigin, setChecked, requestSync,
} from './common.js';

/** Translate the selected bundle so its origin lands on (x, y); null keeps that axis. */
function moveBundleTo(x, y) {
  editBundle((b, d) => {
    const o = bundleOrigin(b);
    const dx = x == null ? 0 : x - o.x;
    const dy = y == null ? 0 : y - o.y;
    for (const p of b.points) { p.x += dx; p.y += dy; }
    store.carryMandrels(d, b, (c) => ({ x: c.x + dx, y: c.y + dy }));
  });
}

export function initBundlePanel() {
  // Header actions
  $('bundle-dup').addEventListener('click', () => {
    const b = store.selectedBundle();
    if (!b) return;
    const copy = structuredClone(b);
    copy.id = uid();
    if (copy.name) copy.name = `${copy.name} copy`.slice(0, 60);
    // The copy is offset from the mandrels, so it lets go of them and keeps its shape.
    store.unwrapAll(copy);
    const off = Math.round(b.strokeWidth * 3);
    copy.points.forEach((p) => { p.x += off; p.y += off; });
    store.update((d) => d.bundles.splice(d.bundles.findIndex((x) => x.id === b.id) + 1, 0, copy));
    store.setUI({ bundleId: copy.id, pointIndex: null });
  });
  $('bundle-del').addEventListener('click', () => {
    const b = store.selectedBundle();
    if (!b) return;
    if (store.getDesign().bundles.length <= 1) {
      toast('A design needs at least one bundle', 'error');
      return;
    }
    store.update((d) => { d.bundles = d.bundles.filter((x) => x.id !== b.id); });
  });
  $('bundle-random').addEventListener('click', () => {
    const d = store.getDesign();
    editBundle((b, dd) => {
      const nb = randomBundle(d.canvas.width, d.canvas.height, { ...randomOptions(), knockout: b.knockout });
      // Replace every property but its identity, so perspective settings the new bundle doesn't
      // have don't linger.
      const { id, name, hidden } = b;
      for (const k of Object.keys(b)) delete b[k];
      Object.assign(b, nb, { id }, name ? { name } : {}, hidden ? { hidden } : {});
      ensureVanishingPoint(dd);
    });
  });

  // Lines
  bindSlider($('lines'), $('lines-num'), (n, key) => editBundle((b) => {
    n = Math.round(n);
    b.colors = extendColors(b.colors, n, allPalettes());
    b.lineCount = n;
  }, key), { min: 1, max: 8, key: 'lines' });
  bindSlider($('sw'), $('sw-num'), (v, key) => editBundle((b) => { b.strokeWidth = v; }, key), { min: 1, max: 400, key: 'sw' });
  bindSlider($('sp'), $('sp-num'), (v, key) => editBundle((b) => { b.spacing = v; }, key), { min: 0, max: 400, key: 'sp' });
  $('cap-butt').addEventListener('click', () => editBundle((b) => { b.cap = 'butt'; }));
  $('cap-round').addEventListener('click', () => editBundle((b) => { b.cap = 'round'; }));
  $('radius-edge').addEventListener('change', (e) => editBundle((b) => { b.radiusAtEdge = e.target.checked; }));

  // Perspective: the switch sits in the group's header, so keep it from toggling the group.
  const sw = $('perspective');
  sw.closest('label').addEventListener('click', (e) => e.stopPropagation());
  sw.addEventListener('change', (e) => {
    editBundle((b) => { b.perspective = e.target.checked; });
    if (e.target.checked) $('grp-persp').open = true;
  });
  $('taper-linear').addEventListener('click', () => editBundle((b) => { b.taper = 'linear'; }));
  $('taper-smooth').addEventListener('click', () => editBundle((b) => { b.taper = 'smooth'; }));
  $('widths-reset').addEventListener('click', () => editBundle((b) => { for (const p of b.points) p.scale = 1; }));
  $('aim-vp').addEventListener('change', (e) => editBundle((b, d) => {
    b.aimVP = e.target.checked;
    if (!b.aimVP) return; // the widths it had stay as ordinary per-point widths
    b.vpK = 0; // fit to the current widths (see aimScales)
    if (!d.vp) d.vp = store.defaultVanishingPoint(b);
  }));
  $('vp-select').addEventListener('click', () => store.setUI({ vpSelected: true, mandrelId: null, pointIndex: null }));

  // Options
  $('knockout').addEventListener('change', (e) => editBundle((b) => { b.knockout = e.target.checked; }));
  $('bx').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveBundleTo(v, null); else requestSync(); });
  $('by').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveBundleTo(null, v); else requestSync(); });
}

export function syncBundlePanel(design, ui, b) {
  syncSlider($('lines'), $('lines-num'), b.lineCount);
  syncSlider($('sw'), $('sw-num'), b.strokeWidth);
  syncSlider($('sp'), $('sp-num'), b.spacing);
  setChecked([$('cap-butt'), $('cap-round')], b.cap === 'round' ? $('cap-round') : $('cap-butt'));
  $('radius-edge').checked = !!b.radiusAtEdge;

  $('perspective').checked = !!b.perspective;
  $('persp-state').textContent = b.perspective ? 'On' : 'Off';
  $('perspective-controls').hidden = !b.perspective;
  $('perspective-off').hidden = !!b.perspective;
  setChecked([$('taper-linear'), $('taper-smooth')], b.taper === 'smooth' ? $('taper-smooth') : $('taper-linear'));
  const aimed = isAimed(b, design);
  $('aim-vp').checked = !!b.aimVP;
  $('vp-select').hidden = !aimed;
  $('widths-reset').disabled = aimed || b.points.every((p) => pointScale(p) === 1);
  $('widths-reset').title = aimed
    ? 'Widths follow the vanishing point; turn off “Aim at vanishing point” to set them freely'
    : 'Set every point back to 100% width';
  $('width-help').textContent = aimed
    ? 'Widths follow the vanishing point. A turn’s Width, or the bars beside it on the canvas, resizes the whole bundle.'
    : 'Select a turn to set its width, or drag the bars beside it on the canvas.';

  $('knockout').checked = b.knockout;
  const o = bundleOrigin(b);
  setVal($('bx'), Math.round(o.x * 10) / 10);
  setVal($('by'), Math.round(o.y * 10) / 10);
}
