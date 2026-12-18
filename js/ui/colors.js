// The Colors group of the bundle inspector: one swatch per line, reverse/shuffle, and a grid of
// palettes (built-in and saved) that apply with one click. Save as palette adds one to the grid.
import * as store from '../state.js';
import { PALETTES, paletteColors } from '../palettes.js';
import { toast } from '../export.js';
import * as storage from '../storage.js';
import { $, setVal, editBundle, requestSync } from './common.js';

let lastSwatchSig = '';
let lastGridSig = '';

// Saved palettes, read from storage once and again after each save or delete (not on every sync).
let savedCache = null;
const savedPalettes = () => (savedCache ??= storage.listPalettes());
const savedChanged = () => { savedCache = null; requestSync(); };

export const allPalettes = () => [
  ...PALETTES.map((p) => ({ ...p, saved: false })),
  ...savedPalettes().map((p) => ({ ...p, saved: true })),
];

/** The palette a bundle's colors come from: the first one holding every color it uses. */
function matchingPalette(b) {
  const lower = b.colors.map((c) => c.toLowerCase());
  return allPalettes().find((p) => lower.every((c) => p.colors.includes(c))) || null;
}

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

function renderGrid(b) {
  const pals = allPalettes();
  const current = matchingPalette(b);
  const sig = JSON.stringify(pals.map((p) => [p.name, p.saved, p.colors]));
  const grid = $('palette-grid');
  if (sig !== lastGridSig) {
    lastGridSig = sig;
    const active = document.activeElement;
    const focusName = grid.contains(active) ? active.closest('.pal')?.dataset.name : null;
    const tiles = pals.map((p) => {
      const wrap = document.createElement('div');
      wrap.className = 'pal';
      wrap.dataset.name = p.name;
      wrap.dataset.saved = String(p.saved);
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'pal-apply';
      apply.innerHTML = `<span class="swatches">${p.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="pal-name"></span>`;
      apply.querySelector('.pal-name').textContent = p.saved ? `${p.name} (saved)` : p.name;
      apply.title = `Apply ${p.name}`;
      wrap.append(apply);
      if (p.saved) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'mini pal-del';
        del.title = `Delete saved palette “${p.name}”`;
        del.setAttribute('aria-label', del.title);
        del.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
        wrap.append(del);
      }
      return wrap;
    });
    const add = document.createElement('div');
    add.className = 'pal';
    add.innerHTML = '<button type="button" class="pal-apply pal-new" id="palette-save" title="Save this bundle’s colors (and the background) as a palette in this browser"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Save as palette</button>';
    grid.replaceChildren(...tiles, add);
    if (focusName) grid.querySelector(`.pal[data-name="${CSS.escape(focusName)}"] .pal-apply`)?.focus();
  }
  for (const tile of grid.querySelectorAll('.pal[data-name]')) {
    const on = !!current && tile.dataset.name === current.name && tile.dataset.saved === String(current.saved);
    tile.querySelector('.pal-apply').setAttribute('aria-pressed', String(on));
  }
  $('colors-meta').textContent = current ? current.name : 'Custom';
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

  const grid = $('palette-grid');
  const form = $('palette-save-form');
  const showForm = (open) => {
    form.hidden = !open;
    if (open) {
      $('palette-name').value = matchingPalette(store.selectedBundle())?.saved ? matchingPalette(store.selectedBundle()).name : '';
      $('palette-name').focus();
      $('palette-name').select();
    }
  };
  grid.addEventListener('click', (e) => {
    const tile = e.target.closest('.pal');
    if (!tile) return;
    if (e.target.closest('#palette-save')) { showForm(true); return; }
    const pal = allPalettes().find((p) => p.name === tile.dataset.name && String(p.saved) === tile.dataset.saved);
    if (!pal) return;
    if (e.target.closest('.pal-del')) {
      if (!confirm(`Delete saved palette “${pal.name}”?`)) return;
      if (storage.deletePalette(pal.name)) { savedChanged(); toast(`Deleted palette “${pal.name}”`); }
      return;
    }
    if (e.target.closest('.pal-apply')) applyPalette(pal);
  });

  const cancel = () => { showForm(false); $('palette-save')?.focus(); };
  $('palette-save-cancel').addEventListener('click', cancel);
  $('palette-name').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const b = store.selectedBundle();
    const input = $('palette-name');
    const name = input.value.trim();
    const retry = (msg) => { toast(msg, 'error'); input.focus(); };
    if (!b) return;
    if (!name) { retry('Enter a palette name'); return; }
    if (PALETTES.some((p) => p.name === name)) { retry(`“${name}” is a built-in palette; pick another name`); return; }
    if (storage.listPalettes().some((p) => p.name === name) && !confirm(`Overwrite saved palette “${name}”?`)) { input.focus(); return; }
    const { background } = store.getDesign().canvas;
    if (storage.savePalette(name, { bg: background === 'transparent' ? null : background, colors: b.colors.slice() })) {
      showForm(false);
      savedChanged();
      toast(`Saved palette “${name}”`);
    }
  });
}

export function syncColors(design, ui, b) {
  renderSwatches(b);
  renderGrid(b);
}
