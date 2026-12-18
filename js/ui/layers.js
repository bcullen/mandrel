// Layers: every bundle (topmost first) and every guide (mandrels, the vanishing point). Click a row to
// select it, drag a bundle row (or Alt+↑/↓) to change what's drawn on top, double-click a name (or
// F2) to rename it, and use the eye to hide a bundle from the canvas and the export.
import * as store from '../state.js';
import { isAimed } from '../state.js';
import { randomBundle, ensureVanishingPoint } from '../random.js';
import { randomOptions } from './randomize.js';
import { $, bundleLabel } from './common.js';
import { setNewBundleSource } from '../editor.js';

/** A new bundle with the Randomize settings: from Layers' + button, or as the Pen tool's style. */
function newBundle() {
  const d = store.getDesign();
  return randomBundle(d.canvas.width, d.canvas.height, { ...randomOptions(), knockout: true });
}

const GRIP = '<svg class="grip" viewBox="0 0 10 16" aria-hidden="true"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg>';
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>';
const MANDREL_ICON = '<svg class="guide-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke-dasharray="3 2.5"/><path d="M10 12h4M12 10v4"/></svg>';
const VP_ICON = '<svg class="guide-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v18M3 12h18"/></svg>';

let renaming = null;
let lastSig = '';

/** Move bundle `id` to position `to` in the drawing order (0 = drawn first, at the bottom). */
function moveBundle(id, to) {
  store.update((d) => {
    const from = d.bundles.findIndex((b) => b.id === id);
    if (from < 0) return;
    const [b] = d.bundles.splice(from, 1);
    d.bundles.splice(Math.max(0, Math.min(d.bundles.length, to)), 0, b);
  });
}

function rename(id, name) {
  store.update((d) => {
    const b = d.bundles.find((x) => x.id === id);
    const v = name.trim().slice(0, 60);
    if (v) b.name = v;
    else delete b.name;
  });
}

function startRename(li) {
  const id = li.dataset.id;
  const b = store.getDesign().bundles.find((x) => x.id === id);
  if (!b) return;
  renaming = id;
  const label = li.querySelector('.layer-name');
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'layer-rename';
  input.maxLength = 60;
  const original = bundleLabel(store.getDesign(), b);
  input.value = original;
  input.setAttribute('aria-label', 'Bundle name');
  label.replaceWith(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    renaming = null;
    lastSig = '';
    if (save && input.value.trim() !== original) rename(id, input.value);
    else render(store.getDesign(), store.getUI(), true);
    $('bundle-list').querySelector(`li[data-id="${id}"] .layer-select`)?.focus();
  };
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', (e) => e.stopPropagation());
}

function bundleRow(design, ui, b, kind) {
  const li = document.createElement('li');
  li.dataset.id = b.id;
  li.draggable = true;
  li.className = `${kind === 'bundle' && b.id === ui.bundleId ? 'on' : ''}${b.hidden ? ' off' : ''}`;
  const sel = document.createElement('button');
  sel.className = 'layer-select';
  sel.setAttribute('aria-pressed', String(b.id === ui.bundleId));
  const name = bundleLabel(design, b);
  sel.innerHTML = `${GRIP}<span class="swatches">${b.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="layer-name"></span><span class="layer-meta">${b.lineCount} line${b.lineCount === 1 ? '' : 's'}</span>`;
  sel.querySelector('.layer-name').textContent = name;
  sel.title = `${name}. Drag to reorder (Alt+↑/↓), double-click the name to rename (F2).`;
  const eye = document.createElement('button');
  eye.className = 'mini eye';
  const label = `${b.hidden ? 'Show' : 'Hide'} ${name}`;
  eye.title = label;
  eye.setAttribute('aria-label', label);
  eye.setAttribute('aria-pressed', String(!!b.hidden));
  eye.innerHTML = b.hidden ? EYE_OFF : EYE;
  li.append(sel, eye);
  return li;
}

function guideRow({ id, icon, name, meta, on }) {
  const li = document.createElement('li');
  li.dataset.guide = id;
  if (on) li.className = 'on';
  const sel = document.createElement('button');
  sel.className = 'layer-select';
  sel.setAttribute('aria-pressed', String(on));
  sel.innerHTML = `${icon}<span class="layer-name"></span><span class="layer-meta"></span>`;
  sel.querySelector('.layer-name').textContent = name;
  sel.querySelector('.layer-meta').textContent = meta;
  li.append(sel);
  return li;
}

/** Which inspector is showing: the mandrel, the vanishing point, a bundle, or the canvas. */
export function inspectorKind(design, ui) {
  if (store.selectedMandrel()) return 'mandrel';
  if (ui.vpSelected && design.vp) return 'vp';
  if (store.selectedBundle()) return 'bundle';
  return 'canvas';
}

function render(design, ui, force = false) {
  if (renaming) return;
  const kind = inspectorKind(design, ui);
  const guides = design.mandrels.map((m) => {
    const users = design.bundles.filter((b) => b.points.some((p) => p.wrap?.m === m.id)).length;
    return { id: m.id, icon: MANDREL_ICON, name: `Mandrel ⌀${Math.round(m.d)}`, meta: users ? `${users} wrapped` : 'free', on: m.id === ui.mandrelId };
  });
  if (design.vp) {
    const aimed = design.bundles.filter((b) => isAimed(b, design)).length;
    guides.push({ id: 'vp', icon: VP_ICON, name: 'Vanishing point', meta: aimed ? `${aimed} aimed` : 'unused', on: kind === 'vp' });
  }
  const sig = JSON.stringify([
    design.bundles.map((b) => [b.id, b.name, b.colors, b.lineCount, b.hidden]),
    guides.map((g) => [g.id, g.name, g.meta, g.on]), ui.bundleId, kind,
  ]);
  if (!force && sig === lastSig) return;
  lastSig = sig;

  const list = $('bundle-list');
  const active = document.activeElement;
  const focusId = list.contains(active) ? active.closest('li')?.dataset.id : null;
  const focusEye = active?.classList?.contains('eye');
  list.replaceChildren(...[...design.bundles].reverse().map((b) => bundleRow(design, ui, b, kind)));
  if (focusId) list.querySelector(`li[data-id="${focusId}"] ${focusEye ? '.eye' : '.layer-select'}`)?.focus();

  const glist = $('guide-list');
  const gActive = glist.contains(active) ? active.closest('li')?.dataset.guide : null;
  if (guides.length) {
    glist.replaceChildren(...guides.map(guideRow));
  } else {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No mandrels yet. Press M to draw one.';
    glist.replaceChildren(li);
  }
  if (gActive) glist.querySelector(`li[data-guide="${gActive}"] .layer-select`)?.focus();
}

export function initLayers() {
  setNewBundleSource(newBundle);
  const list = $('bundle-list');

  list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    if (e.target.closest('.eye')) {
      store.update((d) => {
        const b = d.bundles.find((x) => x.id === li.dataset.id);
        if (b.hidden) delete b.hidden;
        else b.hidden = true;
      });
      return;
    }
    if (e.target.closest('.layer-select')) store.setUI({ bundleId: li.dataset.id, pointIndex: null, mandrelId: null });
  });
  list.addEventListener('dblclick', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li && e.target.closest('.layer-name')) startRename(li);
  });
  list.addEventListener('keydown', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || !e.target.classList.contains('layer-select')) return;
    if (e.key === 'F2') {
      e.preventDefault();
      startRename(li);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      // Up in the list = drawn later (on top).
      e.preventDefault();
      const d = store.getDesign();
      const i = d.bundles.findIndex((b) => b.id === li.dataset.id);
      moveBundle(li.dataset.id, i + (e.key === 'ArrowUp' ? 1 : -1));
    }
  });

  // Drag a row to reorder. The list is topmost first, so dropping above a row puts the bundle over it.
  let dragId = null;
  const clearMarks = () => list.querySelectorAll('.drop-above, .drop-below').forEach((el) => el.classList.remove('drop-above', 'drop-below'));
  list.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || renaming) { e.preventDefault(); return; }
    dragId = li.dataset.id;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  list.addEventListener('dragover', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li) return;
    e.preventDefault();
    clearMarks();
    if (li.dataset.id === dragId) return;
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-above' : 'drop-below');
  });
  list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clearMarks(); });
  list.addEventListener('drop', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li) return;
    e.preventDefault();
    const above = li.classList.contains('drop-above');
    clearMarks();
    if (li.dataset.id === dragId) return;
    const d = store.getDesign();
    const ids = d.bundles.map((b) => b.id).filter((id) => id !== dragId);
    const t = ids.indexOf(li.dataset.id);
    moveBundle(dragId, above ? t + 1 : t);
  });
  list.addEventListener('dragend', () => {
    dragId = null;
    clearMarks();
    list.querySelector('.dragging')?.classList.remove('dragging');
  });

  $('guide-list').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-guide]');
    if (!li) return;
    if (li.dataset.guide === 'vp') store.setUI({ vpSelected: true, mandrelId: null, pointIndex: null });
    else store.setUI({ mandrelId: li.dataset.guide, pointIndex: null });
  });

  $('bundle-add').addEventListener('click', () => {
    const nb = newBundle();
    store.update((dd) => { dd.bundles.push(nb); ensureVanishingPoint(dd); });
    store.setUI({ bundleId: nb.id, pointIndex: null, mandrelId: null });
  });
}

export const syncLayers = (design, ui) => render(design, ui);
