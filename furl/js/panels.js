// The sidebar: Layers, then settings for the selected ribbon (and its selected station), or for the
// canvas when nothing is selected.
import * as store from './state.js';
import { LIMITS } from './state.js';
import { SEQUENCES } from './palettes.js';
import { randomRibbon, uid } from './random.js';
import { moveRibbon, setWidth, twistAt, widthOf } from './edit.js';
import { editRibbon, deleteRibbon, deleteStation } from './editor.js';
import { $, setVal, setSyncAll, bindSlider, syncSlider, bindColorPair, numOrNull, resync, requestSync, initGroups } from '../../tool-ui/js/dom.js';
import { extendColors } from '../../tool-ui/js/palettes.js';
import { createLayerList } from '../../tool-ui/js/layers.js';
import { createPaletteGrid } from '../../tool-ui/js/palette-grid.js';
import { initCanvasControls, syncCanvasControls } from '../../tool-ui/js/canvas-controls.js';

const label = (design, r) => r.name || `Ribbon ${design.ribbons.indexOf(r) + 1}`;
const newSeed = () => Math.floor(Math.random() * 0xffffffff);

let syncLayers;
let syncPalettes;

function initRibbonActions() {
  const add = (r, at = Infinity) => {
    store.update((d) => { d.ribbons.splice(at, 0, r); });
    store.setUI({ ribbonId: r.id, stationIndex: null });
  };
  $('layer-add').addEventListener('click', () => add(randomRibbon(store.getDesign())));
  $('rb-dup').addEventListener('click', () => {
    const { ribbons } = store.getDesign();
    const r = store.selectedRibbon();
    const copy = { ...structuredClone(r), id: uid() };
    if (r.name) copy.name = `${r.name} copy`.slice(0, 60);
    moveRibbon(copy, 40, 40);
    add(copy, ribbons.indexOf(r) + 1);
  });
  $('rb-random').addEventListener('click', () => {
    const { id, name, hidden, ...rest } = randomRibbon(store.getDesign());
    editRibbon((r) => Object.assign(r, rest));
    store.setUI({ stationIndex: null });
  });
  $('rb-del').addEventListener('click', deleteRibbon);
}

function initShape() {
  const slider = (id, limits, set) => bindSlider($(id), $(`${id}-num`), (v, key) => editRibbon((r) => set(r, v), { key }), { ...limits, key: id });
  slider('bands', { min: LIMITS.bands[0], max: LIMITS.bands[1] }, (r, v) => { r.bands = Math.round(v); });
  slider('variation', { min: 0, max: 100 }, (r, v) => { r.variation = v / 100; });
  slider('steps', { min: 0, max: 100 }, (r, v) => { r.steps = v / 100; });
  $('reshuffle').addEventListener('click', () => editRibbon((r) => { r.seed = newSeed(); }));

  const station = (fn, options) => editRibbon((r) => fn(r, store.getUI().stationIndex), options);
  bindSlider($('st-width'), $('st-width-num'), (v, key) => station((r, i) => setWidth(r, i, v), { key }), { min: 0, max: 20000, key: 'st-width' });
  $('st-twist').addEventListener('click', () => station(twistAt));
  $('st-del').addEventListener('click', deleteStation);
}

function initColors() {
  const row = $('colors');
  row.addEventListener('input', (e) => {
    const { i } = e.target.dataset;
    if (i != null) editRibbon((r) => { r.colors[Number(i)] = e.target.value; }, { key: `color-${i}` });
  });
  row.addEventListener('focusout', () => requestSync());
  $('color-add').addEventListener('click', () => editRibbon((r) => {
    r.colors = extendColors(r.colors, Math.min(LIMITS.colors, r.colors.length + 1), SEQUENCES);
  }));
  $('color-remove').addEventListener('click', () => editRibbon((r) => { if (r.colors.length > 1) r.colors.pop(); }));
  $('colors-reverse').addEventListener('click', () => editRibbon((r) => { r.reverse = !r.reverse; }));
  $('colors-shuffle').addEventListener('click', () => editRibbon((r) => {
    for (let i = r.colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r.colors[i], r.colors[j]] = [r.colors[j], r.colors[i]];
    }
  }));
  syncPalettes = createPaletteGrid({
    store,
    builtin: SEQUENCES,
    noun: 'ribbon',
    getColors: () => store.selectedRibbon()?.colors ?? null,
    apply: (p) => editRibbon((r) => { r.colors = p.colors.slice(0, LIMITS.colors); }),
  });
}

function initCanvas() {
  initCanvasControls(store, (d, sx, sy) => {
    for (const r of d.ribbons) for (const s of r.stations) for (const p of [s.a, s.b]) { p.x *= sx; p.y *= sy; }
  });
  const outline = (patch, key) => store.update((d) => Object.assign(d.outline, patch), { key });
  $('outline-on').addEventListener('change', (e) => outline({ on: e.target.checked }));
  bindColorPair($('outline-color'), $('outline-hex'), (color, key) => outline({ color }, key), 'outline-color');
  $('outline-width').addEventListener('change', (e) => {
    const v = numOrNull(e.target.value);
    if (v == null) resync();
    else outline({ width: Math.min(LIMITS.outline[1], Math.max(LIMITS.outline[0], v)) });
  });
}

function syncColors(r) {
  const row = $('colors');
  if (row.children.length !== r.colors.length) {
    row.replaceChildren(...r.colors.map((_, i) => {
      const input = document.createElement('input');
      input.type = 'color';
      input.dataset.i = i;
      return input;
    }));
  }
  r.colors.forEach((c, i) => {
    const input = row.children[i];
    setVal(input, c);
    input.title = `Color ${i + 1}: ${c}`;
    input.setAttribute('aria-label', input.title);
  });
  $('color-add').disabled = r.colors.length >= LIMITS.colors;
  $('color-remove').disabled = r.colors.length <= 1;
  syncPalettes(r.colors);
}

function sync() {
  const design = store.getDesign();
  if (!design) return;
  const { stationIndex } = store.getUI();
  const r = store.selectedRibbon();
  syncLayers(design, r?.id ?? null);

  $('inspector-title').textContent = r ? `${label(design, r)}${r.hidden ? ' (hidden)' : ''}` : 'Canvas';
  $('rb-actions').hidden = !r;
  $('panel-ribbon').hidden = !r;
  $('panel-canvas').hidden = !!r;

  syncCanvasControls(design);
  const { on, width, color } = design.outline;
  $('outline-on').checked = on;
  for (const id of ['outline-color', 'outline-hex', 'outline-width']) $(id).disabled = !on;
  setVal($('outline-color'), color);
  setVal($('outline-hex'), color);
  setVal($('outline-width'), width);

  if (!r) return;
  syncSlider($('bands'), $('bands-num'), r.bands);
  syncSlider($('variation'), $('variation-num'), r.variation * 100);
  syncSlider($('steps'), $('steps-num'), r.steps * 100);
  $('grp-station').hidden = stationIndex == null;
  if (stationIndex != null) {
    $('st-title').textContent = `Station ${stationIndex + 1} of ${r.stations.length}`;
    syncSlider($('st-width'), $('st-width-num'), widthOf(r.stations[stationIndex]));
    $('st-twist').disabled = stationIndex === 0; // that would only swap the whole ribbon's edges
    $('st-del').disabled = r.stations.length <= LIMITS.stations[0];
  }
  syncColors(r);
}

export function initPanels() {
  setSyncAll(sync);
  syncLayers = createLayerList({
    list: $('layer-list'),
    store,
    noun: 'Ribbon',
    items: (d) => d.ribbons,
    label,
    meta: (r) => `${r.bands} band${r.bands === 1 ? '' : 's'}`,
    select: (id) => store.setUI({ ribbonId: id, stationIndex: null }),
  });
  initRibbonActions();
  initShape();
  initColors();
  initCanvas();
  initGroups('ribbons:groups');
  store.subscribe(sync);
}
