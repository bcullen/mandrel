// Layers: every bundle (see tool-ui/js/layers.js) and every guide (mandrels, the vanishing point).
import * as store from '../state.js';
import { isAimed } from '../state.js';
import { randomBundle, ensureVanishingPoint } from '../random.js';
import { randomOptions } from './randomize.js';
import { $, bundleLabel } from './common.js';
import { createLayerList } from '../../tool-ui/js/layers.js';
import { setNewBundleSource } from '../editor.js';

/** A new bundle with the Randomize settings: from Layers' + button, or as the Pen tool's style. */
function newBundle() {
  const d = store.getDesign();
  return randomBundle(d.canvas.width, d.canvas.height, { ...randomOptions(), knockout: true });
}

const MANDREL_ICON = '<svg class="guide-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke-dasharray="3 2.5"/><path d="M10 12h4M12 10v4"/></svg>';
const VP_ICON = '<svg class="guide-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v18M3 12h18"/></svg>';

let syncList = () => {};
let lastSig = '';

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

export function syncLayers(design, ui) {
  const kind = inspectorKind(design, ui);
  syncList(design, kind === 'bundle' ? ui.bundleId : null);
  const guides = design.mandrels.map((m) => {
    const users = design.bundles.filter((b) => b.points.some((p) => p.wrap?.m === m.id)).length;
    return { id: m.id, icon: MANDREL_ICON, name: `Mandrel ⌀${Math.round(m.d)}`, meta: users ? `${users} wrapped` : 'free', on: m.id === ui.mandrelId };
  });
  if (design.vp) {
    const aimed = design.bundles.filter((b) => isAimed(b, design)).length;
    guides.push({ id: 'vp', icon: VP_ICON, name: 'Vanishing point', meta: aimed ? `${aimed} aimed` : 'unused', on: kind === 'vp' });
  }
  const sig = JSON.stringify(guides.map((g) => [g.id, g.name, g.meta, g.on]));
  if (sig === lastSig) return;
  lastSig = sig;

  const active = document.activeElement;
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
  syncList = createLayerList({
    list: $('bundle-list'),
    store,
    noun: 'Bundle',
    items: (d) => d.bundles,
    label: bundleLabel,
    meta: (b) => `${b.lineCount} line${b.lineCount === 1 ? '' : 's'}`,
    select: (id) => store.setUI({ bundleId: id, pointIndex: null, mandrelId: null }),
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
