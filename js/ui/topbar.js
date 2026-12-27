// Top bar: undo/redo, the Designs and Export menus, the canvas size button, and app-wide shortcuts
// (⌘S saves, ? lists the shortcuts).
import * as store from '../state.js';
import { downloadSVG, copySVG, copyShareLink } from '../export.js';
import { $ } from './common.js';
import { initMenu } from '../../tool-ui/js/menus.js';
import { initDesigns, saveDesign } from './designs.js';
import { initRandomizePane } from './randomize.js';
import { initTheme } from '../../tool-ui/js/theme.js';

function openShortcuts() {
  const dlg = $('keys-dialog');
  if (!dlg.open) dlg.showModal();
}

export function initTopbar() {
  $('undo').addEventListener('click', () => store.undo());
  $('redo').addEventListener('click', () => store.redo());

  initMenu($('designs-btn'), $('designs-menu'));
  initMenu($('export-btn'), $('export-menu'));
  initDesigns();
  initRandomizePane();
  initTheme();

  $('download').addEventListener('click', () => downloadSVG(store.getDesign()));
  $('copy').addEventListener('click', () => copySVG(store.getDesign()));
  for (const id of ['copy-link', 'share-btn']) {
    $(id).addEventListener('click', () => copyShareLink(store.getDesign()));
  }

  // The canvas button deselects everything, which shows the canvas's settings.
  $('canvas-chip').addEventListener('click', () => {
    store.setUI({ bundleId: null, pointIndex: null, mandrelId: null, vpSelected: false });
  });

  $('shortcuts-btn').addEventListener('click', openShortcuts);
  for (const btn of document.querySelectorAll('dialog [data-close]')) {
    btn.addEventListener('click', () => btn.closest('dialog').close());
  }

  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      if (!document.querySelector('dialog[open]')) saveDesign();
      return;
    }
    const t = e.target;
    const typing = t instanceof HTMLElement && (t.matches('input, select, textarea') || t.isContentEditable);
    if (e.key === '?' && !mod && !typing && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      openShortcuts();
    }
  });
}

export function syncTopbar(design) {
  $('undo').disabled = !store.canUndo();
  $('redo').disabled = !store.canRedo();
  const { width, height, background } = design.canvas;
  $('canvas-chip-size').textContent = `${width} × ${height}`;
  const sw = $('canvas-chip-swatch');
  sw.classList.toggle('transparent', background === 'transparent');
  sw.style.background = background === 'transparent' ? '' : background;
}
