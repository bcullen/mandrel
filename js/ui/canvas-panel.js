// Inspector panels for the design as a whole: the canvas (shown when nothing is selected) and the
// shared vanishing point (shown when it is selected).
import * as store from '../state.js';
import { isAimed } from '../state.js';
import { $, setVal, numOrNull, bindColorPair, moveVanishingPoint, requestSync } from './common.js';

const focused = (el) => document.activeElement === el;

function resizeCanvas(w, h) {
  w = Math.round(Math.min(8000, Math.max(50, Number(w) || 0)));
  h = Math.round(Math.min(8000, Math.max(50, Number(h) || 0)));
  store.update((d) => {
    const sx = w / d.canvas.width;
    const sy = h / d.canvas.height;
    for (const b of d.bundles) for (const p of b.points) { p.x *= sx; p.y *= sy; }
    if (d.vp) d.vp = { x: Math.round(d.vp.x * sx), y: Math.round(d.vp.y * sy) };
    for (const m of d.mandrels) { m.x *= sx; m.y *= sy; }
    d.canvas.width = w;
    d.canvas.height = h;
  }, { key: 'canvas-size' });
}

export function initCanvasPanel() {
  $('canvas-preset').addEventListener('change', (e) => {
    if (e.target.value === 'custom') return;
    const [w, h] = e.target.value.split('x').map(Number);
    resizeCanvas(w, h);
  });
  $('canvas-w').addEventListener('change', (e) => resizeCanvas(e.target.value, store.getDesign().canvas.height));
  $('canvas-h').addEventListener('change', (e) => resizeCanvas(store.getDesign().canvas.width, e.target.value));
  let lastSolidBg = '#f6ecd9';
  bindColorPair($('bg-color'), $('bg-hex'), (v, key) => store.update((d) => { d.canvas.background = v; }, { key }), 'bg');
  $('bg-transparent').addEventListener('change', (e) => {
    store.update((d) => {
      if (e.target.checked) {
        if (d.canvas.background !== 'transparent') lastSolidBg = d.canvas.background;
        d.canvas.background = 'transparent';
      } else {
        d.canvas.background = lastSolidBg;
      }
    });
  });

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
  const { width, height, background } = design.canvas;
  setVal($('canvas-w'), width);
  setVal($('canvas-h'), height);
  const presetVal = `${width}x${height}`;
  const sizeSel = $('canvas-preset');
  if (!focused(sizeSel)) sizeSel.value = [...sizeSel.options].some((o) => o.value === presetVal) ? presetVal : 'custom';
  const transparent = background === 'transparent';
  $('bg-transparent').checked = transparent;
  $('bg-color').disabled = transparent;
  $('bg-hex').disabled = transparent;
  if (!transparent) {
    setVal($('bg-color'), background);
    setVal($('bg-hex'), background);
  }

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
