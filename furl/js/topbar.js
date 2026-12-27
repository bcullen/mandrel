// Top bar: the Designs and Export menus, undo and redo, the canvas button, Randomize all, and the
// shortcuts that work everywhere.
import * as store from './state.js';
import * as storage from './storage.js';
import { renderSVG } from './render.js';
import { randomDesign } from './random.js';
import { shareURL } from './share.js';
import { $ } from '../../tool-ui/js/dom.js';
import { initDesigns, saveDesign } from '../../tool-ui/js/designs.js';
import { downloadSVG, copySVG, copyShareLink } from '../../tool-ui/js/output.js';
import { initMenu } from '../../tool-ui/js/menus.js';
import { initTheme } from '../../tool-ui/js/theme.js';

/** A new design on the same canvas; the outline and a transparent background are choices to keep. */
function randomize({ canvas, outline }) {
  const d = randomDesign(canvas.width, canvas.height);
  if (canvas.background === 'transparent') d.canvas.background = 'transparent';
  return { ...d, outline: { ...outline } };
}

function openShortcuts() {
  if (!$('keys-dialog').open) $('keys-dialog').showModal();
}

function onKeyDown(e) {
  if (document.querySelector('dialog[open]')) return;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  const typing = e.target instanceof HTMLElement && e.target.matches('input[type="text"], input[type="number"], select, textarea');
  if (mod && !e.altKey && key === 's') saveDesign();
  else if (typing) return;
  else if (mod && !e.altKey && key === 'z') (e.shiftKey ? store.redo : store.undo)();
  else if (!mod && e.key === '?') openShortcuts();
  else return;
  e.preventDefault();
}

function sync() {
  const { width, height, background } = store.getDesign().canvas;
  $('undo').disabled = !store.canUndo();
  $('redo').disabled = !store.canRedo();
  $('canvas-chip-size').textContent = `${width} × ${height}`;
  const sw = $('canvas-chip-swatch');
  sw.classList.toggle('transparent', background === 'transparent');
  sw.style.background = background === 'transparent' ? '' : background;
}

export function initTopbar() {
  $('undo').addEventListener('click', () => store.undo());
  $('redo').addEventListener('click', () => store.redo());
  initMenu($('designs-btn'), $('designs-menu'));
  initMenu($('export-btn'), $('export-menu'));
  initDesigns({
    prefix: 'ribbons',
    store,
    storage,
    renderSVG,
    describe: (d) => `${d.ribbons.length} ribbon${d.ribbons.length === 1 ? '' : 's'}`,
    randomize,
  });
  initTheme();
  $('download').addEventListener('click', () => downloadSVG(renderSVG(store.getDesign()), 'furl'));
  $('copy').addEventListener('click', () => copySVG(renderSVG(store.getDesign())));
  for (const id of ['copy-link', 'share-btn']) {
    $(id).addEventListener('click', () => copyShareLink(shareURL(store.getDesign(), location.href)));
  }
  // Deselecting shows the canvas's settings.
  $('canvas-chip').addEventListener('click', () => store.setUI({ ribbonId: null, stationIndex: null }));
  $('shortcuts-btn').addEventListener('click', openShortcuts);
  for (const btn of document.querySelectorAll('dialog [data-close]')) {
    btn.addEventListener('click', () => btn.closest('dialog').close());
  }
  document.addEventListener('keydown', onKeyDown);
  store.subscribe(sync);
}
