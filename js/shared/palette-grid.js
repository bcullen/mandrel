// A grid of palettes, built-in and saved, that apply with one click, and Save as palette, which adds
// one. Saved palettes are shared by the apps.
import { listPalettes, savePalette, deletePalette } from './designs-storage.js';
import { toast } from './output.js';
import { $, requestSync } from './dom.js';

// Saved palettes, read from storage once and again after each save or delete (not on every sync).
let savedCache = null;
const savedPalettes = () => (savedCache ??= listPalettes());
const savedChanged = () => { savedCache = null; requestSync(); };

/** Every palette: the app's `builtin` ones, then the saved ones. */
export const withSaved = (builtin) => [
  ...builtin.map((p) => ({ ...p, saved: false })),
  ...savedPalettes().map((p) => ({ ...p, saved: true })),
];

/**
 * Runs the grid. `noun` is the thing whose colors are saved, `getColors()` its colors (null when
 * nothing is selected) and `apply(palette)` puts a palette on it. Returns `sync(colors)`.
 */
export function createPaletteGrid({ store, builtin, noun, getColors, apply }) {
  const grid = $('palette-grid');
  let lastGridSig = '';
  const all = () => withSaved(builtin);

  /** The palette `colors` come from: the first one holding every one of them. */
  function matching(colors) {
    const lower = colors.map((c) => c.toLowerCase());
    return all().find((p) => lower.every((c) => p.colors.includes(c))) || null;
  }

  function sync(colors) {
    const pals = all();
    const current = matching(colors);
    const sig = JSON.stringify(pals.map((p) => [p.name, p.saved, p.colors]));
    if (sig !== lastGridSig) {
      lastGridSig = sig;
      const active = document.activeElement;
      const focusName = grid.contains(active) ? active.closest('.pal')?.dataset.name : null;
      const tiles = pals.map((p) => {
        const wrap = document.createElement('div');
        wrap.className = 'pal';
        wrap.dataset.name = p.name;
        wrap.dataset.saved = String(p.saved);
        const applyBtn = document.createElement('button');
        applyBtn.type = 'button';
        applyBtn.className = 'pal-apply';
        applyBtn.innerHTML = `<span class="swatches">${p.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="pal-name"></span>`;
        applyBtn.querySelector('.pal-name').textContent = p.saved ? `${p.name} (saved)` : p.name;
        applyBtn.title = `Apply ${p.name}`;
        wrap.append(applyBtn);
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
      add.innerHTML = `<button type="button" class="pal-apply pal-new" id="palette-save" title="Save this ${noun}’s colors (and the background) as a palette in this browser"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Save as palette</button>`;
      grid.replaceChildren(...tiles, add);
      if (focusName) grid.querySelector(`.pal[data-name="${CSS.escape(focusName)}"] .pal-apply`)?.focus();
    }
    for (const tile of grid.querySelectorAll('.pal[data-name]')) {
      const on = !!current && tile.dataset.name === current.name && tile.dataset.saved === String(current.saved);
      tile.querySelector('.pal-apply').setAttribute('aria-pressed', String(on));
    }
    $('colors-meta').textContent = current ? current.name : 'Custom';
  }

  const form = $('palette-save-form');
  const showForm = (open) => {
    form.hidden = !open;
    if (open) {
      const current = matching(getColors() || []);
      $('palette-name').value = current?.saved ? current.name : '';
      $('palette-name').focus();
      $('palette-name').select();
    }
  };
  grid.addEventListener('click', (e) => {
    const tile = e.target.closest('.pal');
    if (!tile) return;
    if (e.target.closest('#palette-save')) { showForm(true); return; }
    const pal = all().find((p) => p.name === tile.dataset.name && String(p.saved) === tile.dataset.saved);
    if (!pal) return;
    if (e.target.closest('.pal-del')) {
      if (!confirm(`Delete saved palette “${pal.name}”?`)) return;
      if (deletePalette(pal.name)) { savedChanged(); toast(`Deleted palette “${pal.name}”`); }
      return;
    }
    if (e.target.closest('.pal-apply')) apply(pal);
  });

  const cancel = () => { showForm(false); $('palette-save')?.focus(); };
  $('palette-save-cancel').addEventListener('click', cancel);
  $('palette-name').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const colors = getColors();
    const input = $('palette-name');
    const name = input.value.trim();
    const retry = (msg) => { toast(msg, 'error'); input.focus(); };
    if (!colors) return;
    if (!name) { retry('Enter a palette name'); return; }
    if (builtin.some((p) => p.name === name)) { retry(`“${name}” is a built-in palette; pick another name`); return; }
    if (listPalettes().some((p) => p.name === name) && !confirm(`Overwrite saved palette “${name}”?`)) { input.focus(); return; }
    const { background } = store.getDesign().canvas;
    if (savePalette(name, { bg: background === 'transparent' ? null : background, colors: colors.slice() })) {
      showForm(false);
      savedChanged();
      toast(`Saved palette “${name}”`);
    }
  });

  return sync;
}
