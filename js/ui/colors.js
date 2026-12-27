// The Colors group of the bundle inspector: one swatch per line, reverse/shuffle, and the palettes.
import * as store from '../state.js';
import { PALETTES, paletteColors } from '../../tool-ui/js/palettes.js';
import { createPaletteGrid, withSaved } from '../../tool-ui/js/palette-grid.js';
import { $, setVal, editBundle, requestSync } from './common.js';

let lastSwatchSig = '';

export const allPalettes = () => withSaved(PALETTES);

let syncGrid = () => {};

function applyPalette(pal) {
  editBundle((b, d) => {
    b.colors = paletteColors(pal, b.lineCount);
    if (pal.bg && d.canvas.background !== 'transparent' && d.bundles.length === 1) d.canvas.background = pal.bg;
  });
}

function renderSwatches(b) {
  const row = $('colors');
  const sig = `${b.id}:${b.lineCount}`;
  if (sig !== lastSwatchSig) {
    lastSwatchSig = sig;
    row.replaceChildren(...b.colors.map((_, i) => {
      const input = document.createElement('input');
      input.type = 'color';
      input.dataset.i = i;
      return input;
    }));
  }
  b.colors.forEach((c, i) => {
    const input = row.children[i];
    setVal(input, c);
    const label = `Line ${i + 1} color ${c}`;
    input.title = label;
    input.setAttribute('aria-label', label);
  });
}

export function initColors() {
  $('colors-reverse').addEventListener('click', () => editBundle((b) => b.colors.reverse()));
  $('colors-shuffle').addEventListener('click', () => editBundle((b) => {
    for (let i = b.colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b.colors[i], b.colors[j]] = [b.colors[j], b.colors[i]];
    }
  }));
  const row = $('colors');
  row.addEventListener('input', (e) => {
    const i = e.target.dataset.i;
    if (i != null) editBundle((b) => { b.colors[Number(i)] = e.target.value; }, `color-${i}`);
  });
  row.addEventListener('focusout', () => requestSync());

  syncGrid = createPaletteGrid({
    store,
    builtin: PALETTES,
    noun: 'bundle',
    getColors: () => store.selectedBundle()?.colors ?? null,
    apply: applyPalette,
  });
}

export function syncColors(design, ui, b) {
  renderSwatches(b);
  syncGrid(b.colors);
}
