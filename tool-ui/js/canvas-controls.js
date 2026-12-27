// The canvas's size and background, as set in the sidebar.
import { $, setVal, bindColorPair } from './dom.js';

const focused = (el) => document.activeElement === el;

/** `scale(design, sx, sy)` stretches everything in the design when the canvas is resized. */
export function initCanvasControls(store, scale) {
  function resizeCanvas(w, h) {
    w = Math.round(Math.min(8000, Math.max(50, Number(w) || 0)));
    h = Math.round(Math.min(8000, Math.max(50, Number(h) || 0)));
    store.update((d) => {
      const sx = w / d.canvas.width;
      const sy = h / d.canvas.height;
      scale(d, sx, sy);
      d.canvas.width = w;
      d.canvas.height = h;
    }, { key: 'canvas-size' });
  }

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
}

export function syncCanvasControls(design) {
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
}
