// Sidebar: binds every control to the store and re-syncs the controls when the store changes.
import * as store from './state.js';
import { PALETTES, paletteByName, paletteColors } from './palettes.js';
import { randomBundle, randomDesign, uid } from './random.js';
import { geometryFor, noNewFold, noNewFoldAll, pointScale } from './render.js';
import {
  deleteSelectedPoint, warnFold, wrapPoint, wrapSelectedBundle, nearestMandrel, deleteSelectedMandrel,
  setMandrelTool, rememberDiameter,
} from './editor.js';
import { wrapRun, MAX_DIAMETER } from './mandrel.js';
import { downloadSVG, copySVG, toast } from './export.js';
import * as storage from './storage.js';

const $ = (id) => document.getElementById(id);
const HEX = /^#[0-9a-f]{6}$/i;
const focused = (el) => document.activeElement === el;

let forceSync = false;

function setVal(el, v) {
  if ((forceSync || !focused(el)) && el.value !== String(v)) el.value = v;
}

/** Mutate the selected bundle. Changes that would make its lines fold over themselves are refused. */
function editBundle(fn, key) {
  const b = store.selectedBundle();
  if (!b) return;
  let folded = false;
  const fold = noNewFold(store.getDesign(), b.id);
  const ok = store.update((d) => fn(d.bundles.find((x) => x.id === b.id), d), {
    key,
    validate: (d) => { const v = fold(d); folded = !v; return v; },
  });
  if (!ok) {
    // Put the control being used back to the value that was kept.
    resync();
    if (folded) warnFold(); // a wrap that can't reach its mandrel is reported by the store
  }
  return ok;
}

function resync() {
  forceSync = true;
  try { sync(); } finally { forceSync = false; }
}

function editPoint(fn, key) {
  const { pointIndex } = store.getUI();
  if (pointIndex == null) return;
  editBundle((b, d) => fn(b.points[pointIndex], b, d, pointIndex), key);
}

/** Apply `fn` to every point of the wrap the selected point belongs to. */
function editWrapRun(fn) {
  editPoint((p, b, d, i) => {
    const [a, z] = wrapRun(b.points, i) || [i, i];
    for (let j = a; j <= z; j++) fn(b.points[j], b, d);
  });
}

/** Move the shared vanishing point; refused if it would make any bundle fold. */
function moveVanishingPoint(axis, v) {
  const design = store.getDesign();
  if (!design.vp) return;
  let folded = false;
  const fold = noNewFoldAll(design);
  const ok = store.update((d) => { d.vp[axis] = v; }, {
    key: `vp-${axis}`,
    validate: (d) => { const r = fold(d); folded = !r; return r; },
  });
  if (!ok) {
    resync();
    if (folded) warnFold();
  }
}

/** Change the selected mandrel; refused if it would fold a bundle or pull a wrap off it. */
function editMandrel(patch, key) {
  const m = store.selectedMandrel();
  if (!m) return;
  let folded = false;
  const fold = noNewFoldAll(store.getDesign());
  const ok = store.update((d) => Object.assign(d.mandrels.find((x) => x.id === m.id), patch), {
    key,
    validate: (d) => { const r = fold(d); folded = !r; return r; },
  });
  if (!ok) {
    resync();
    if (folded) warnFold();
  } else if (patch.d != null) {
    rememberDiameter(patch.d);
  }
}

/** Top-left of the bundle's centerline points; the bundle's X/Y position. */
const bundleOrigin = (b) => ({
  x: Math.min(...b.points.map((p) => p.x)),
  y: Math.min(...b.points.map((p) => p.y)),
});

/** Translate the selected bundle so its origin lands on (x, y); null keeps that axis. */
function moveBundleTo(x, y) {
  editBundle((b, d) => {
    const o = bundleOrigin(b);
    const dx = x == null ? 0 : x - o.x;
    const dy = y == null ? 0 : y - o.y;
    for (const p of b.points) { p.x += dx; p.y += dy; }
    store.carryMandrels(d, b, (c) => ({ x: c.x + dx, y: c.y + dy }));
  });
}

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

let lastColorsSig = '';

function renderColors(b) {
  const list = $('colors');
  const sig = `${b.id}:${b.lineCount}`;
  if (sig !== lastColorsSig) {
    lastColorsSig = sig;
    list.innerHTML = '';
    b.colors.forEach((_, i) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="idx">${i + 1}</span><input type="color" data-i="${i}" aria-label="Line ${i + 1} color"><input type="text" data-hex="${i}" maxlength="7" spellcheck="false" aria-label="Line ${i + 1} hex">`;
      list.appendChild(li);
    });
  }
  b.colors.forEach((c, i) => {
    setVal(list.querySelector(`[data-i="${i}"]`), c);
    setVal(list.querySelector(`[data-hex="${i}"]`), c);
  });
}

function renderBundleList(design, ui) {
  const list = $('bundle-list');
  list.innerHTML = '';
  // Top of list = topmost (drawn last).
  [...design.bundles].reverse().forEach((b) => {
    const idx = design.bundles.indexOf(b);
    const li = document.createElement('li');
    li.className = b.id === ui.bundleId ? 'selected' : '';
    li.dataset.id = b.id;
    li.tabIndex = 0;
    li.innerHTML = `<span class="swatches">${b.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span>Bundle ${idx + 1}</span><span class="muted small">${b.lineCount} lines</span>`;
    list.appendChild(li);
  });
}

// Palette select values are `b:<name>` for built-in palettes and `c:<name>` for saved ones.
function selectedPalette() {
  const v = $('palette').value;
  if (v.startsWith('c:')) {
    const pal = storage.listPalettes().find((p) => p.name === v.slice(2));
    if (pal) return pal;
  }
  return paletteByName(v.slice(2));
}

function updatePaletteButtons() {
  $('palette-delete').disabled = !$('palette').value.startsWith('c:');
}

function renderPalettes(select) {
  const sel = $('palette');
  const current = select ?? sel.value;
  const option = (value, label) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  };
  const builtIn = document.createElement('optgroup');
  builtIn.label = 'Built-in';
  PALETTES.forEach((p) => builtIn.append(option(`b:${p.name}`, p.name)));
  sel.replaceChildren(builtIn);
  const saved = storage.listPalettes();
  if (saved.length) {
    const group = document.createElement('optgroup');
    group.label = 'Saved';
    saved.forEach((p) => group.append(option(`c:${p.name}`, p.name)));
    sel.append(group);
  }
  if ([...sel.options].some((o) => o.value === current)) sel.value = current;
  updatePaletteButtons();
}

function renderPresets() {
  const sel = $('preset-list');
  const current = sel.value;
  const names = storage.presetNames();
  sel.innerHTML = names.length
    ? names.map((n) => `<option></option>`).join('')
    : '<option value="" disabled selected>No saved designs yet</option>';
  if (names.length) {
    [...sel.options].forEach((o, i) => { o.value = names[i]; o.textContent = names[i]; });
    if (names.includes(current)) sel.value = current;
  }
}

function sync() {
  const design = store.getDesign();
  const ui = store.getUI();
  if (!design) return;
  const { width, height, background } = design.canvas;

  $('undo').disabled = !store.canUndo();
  $('redo').disabled = !store.canRedo();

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

  renderBundleList(design, ui);
  const b = store.selectedBundle();
  for (const id of ['bundle-dup', 'bundle-del', 'bundle-up', 'bundle-down', 'bundle-random']) $(id).disabled = !b;
  $('bundle-empty').hidden = !!b;
  $('bundle-controls').hidden = !b;

  const point = b && ui.pointIndex != null ? b.points[ui.pointIndex] : null;
  $('point-empty').hidden = !!point;
  $('point-controls').hidden = !point;

  if (b) {
    const o = bundleOrigin(b);
    setVal($('bx'), Math.round(o.x * 10) / 10);
    setVal($('by'), Math.round(o.y * 10) / 10);
    setVal($('lines'), b.lineCount);
    $('lines-out').textContent = b.lineCount;
    setVal($('sw'), Math.min(b.strokeWidth, 160));
    $('sw-out').textContent = b.strokeWidth;
    setVal($('sp'), Math.min(b.spacing, 160));
    $('sp-out').textContent = b.spacing;
    setVal($('cap'), b.cap);
    $('knockout').checked = b.knockout;
    $('radius-edge').checked = !!b.radiusAtEdge;
    $('perspective').checked = !!b.perspective;
    $('perspective-controls').hidden = !b.perspective;
    const smooth = b.taper === 'smooth';
    $('taper-linear').setAttribute('aria-checked', String(!smooth));
    $('taper-smooth').setAttribute('aria-checked', String(smooth));
    const aimed = store.isAimed(b, design);
    $('aim-vp').checked = !!b.aimVP;
    $('vp-row').hidden = !aimed;
    if (aimed) {
      setVal($('vpx'), Math.round(design.vp.x));
      setVal($('vpy'), Math.round(design.vp.y));
    }
    $('widths-reset').disabled = aimed || b.points.every((p) => pointScale(p) === 1);
    $('widths-reset').title = aimed
      ? 'Widths follow the vanishing point; turn off “Aim at vanishing point” to set them freely'
      : 'Set every point back to 100% width';
    $('width-help').innerHTML = aimed
      ? 'Widths follow the vanishing point. A point’s <em>Width</em>, or the bars beside it, resizes the whole bundle.'
      : 'Set each point’s width under <em>Selected point</em>, or drag the bars beside it on the canvas.';
    renderColors(b);
  }

  // Mandrels
  const m = store.selectedMandrel();
  $('mandrel-draw').setAttribute('aria-pressed', String(ui.tool === 'mandrel'));
  $('mandrel-empty').hidden = !!m;
  $('mandrel-empty').textContent = design.mandrels.length
    ? 'Click a mandrel on the canvas to select it.'
    : 'Draw a circle on the canvas, then bend a bundle round it.';
  $('mandrel-controls').hidden = !m;
  if (m) {
    setVal($('mx'), Math.round(m.x * 10) / 10);
    setVal($('my'), Math.round(m.y * 10) / 10);
    setVal($('md'), Math.round(m.d * 10) / 10);
    setVal($('md-range'), Math.min(Math.round(m.d), 600));
    $('md-out').textContent = Math.round(m.d);
    const users = design.bundles.filter((x) => x.points.some((p) => p.wrap?.m === m.id)).length;
    $('mandrel-users').textContent = users
      ? `${users} bundle${users > 1 ? 's are' : ' is'} wrapped round it.`
      : 'Nothing is wrapped round it yet.';
    $('mandrel-wrap').disabled = !b;
    $('mandrel-wrap').title = b
      ? 'Bend the selected bundle round this mandrel, at its turn or spot nearest the mandrel'
      : 'Select a bundle first';
  }

  if (point) {
    const end = ui.pointIndex === 0 || ui.pointIndex === b.points.length - 1;
    const wrapped = !!point.wrap;
    const wm = wrapped ? design.mandrels.find((x) => x.id === point.wrap.m) : null;
    $('wrap-info').hidden = !wrapped;
    if (wm) {
      const run = wrapRun(b.points, ui.pointIndex);
      const turns = run[1] - run[0] + 1;
      $('wrap-text').textContent = `Wrapped round a ⌀${Math.round(wm.d)} mandrel${turns > 1 ? ` (${turns} turns)` : ''}. Drag it, or the mandrel, to move both.`;
    }
    $('wrap-point').hidden = wrapped || end || !design.mandrels.length;
    for (const id of ['turn-type', 'px', 'py']) $(id).closest('.segmented, .row').hidden = wrapped;
    const angle = point.corner.type === 'angle';
    $('turn-round').setAttribute('aria-checked', String(!angle));
    $('turn-angle').setAttribute('aria-checked', String(angle));
    $('turn-round').disabled = end;
    $('turn-angle').disabled = end;
    $('radius-field').hidden = angle || end || wrapped;
    setVal($('radius'), Math.min(point.corner.radius, 600));
    let label = `${Math.round(point.corner.radius)}`;
    if (!angle && !end) {
      const c = geometryFor(b).corners[ui.pointIndex];
      if (c && c.kind === 'round' && c.clamped) label += ` (fits: ${Math.max(0, Math.round(c.effectiveInnerRadius))})`;
    }
    $('radius-out').textContent = label;
    $('width-field').hidden = !b.perspective;
    $('width-field').title = store.isAimed(b, design)
      ? 'The bundle’s width at this point. It follows the vanishing point, so changing it resizes the whole bundle.'
      : 'The bundle’s width at this point, relative to its stroke width and spacing';
    setVal($('width'), Math.round(pointScale(point) * 100));
    $('width-out').textContent = `${Math.round(pointScale(point) * 100)}%`;
    setVal($('px'), Math.round(point.x * 10) / 10);
    setVal($('py'), Math.round(point.y * 10) / 10);
    $('point-del').disabled = end || b.points.length <= 2;
    $('point-del').title = end ? 'Endpoints can’t be deleted' : wrapped ? 'Removes the whole wrap' : '';
    $('point-del').textContent = wrapped ? 'Delete wrap' : 'Delete point';
  }
}

function bindColorPair(colorEl, hexEl, apply, key) {
  colorEl.addEventListener('input', () => apply(colorEl.value, key));
  hexEl.addEventListener('input', () => {
    let v = hexEl.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (HEX.test(v)) apply(v.toLowerCase(), key);
  });
  hexEl.addEventListener('blur', () => sync());
}

// The design as last randomized or loaded (JSON), so Randomize all can tell whether there is work to lose.
let pristine = null;

/** Record the current design as having no unsaved changes. */
export function markPristine() {
  pristine = JSON.stringify(store.getDesign());
  storage.markPristine(store.getDesign());
}

/** True when the design differs from how it was last randomized or loaded, and from every saved design. */
function hasUnsavedChanges() {
  const cur = JSON.stringify(store.getDesign());
  if (cur === pristine) return false;
  return !Object.values(storage.listPresets()).some((d) => JSON.stringify(d) === cur);
}

function randomizeAll() {
  const { width, height } = store.getDesign().canvas;
  store.replace(randomDesign(width, height));
  markPristine();
}

/** Save the current design under `name` (asking before overwriting). Returns true once saved. */
function saveDesignAs(name) {
  if (!name) { toast('Enter a name first', 'error'); return false; }
  if (storage.presetNames().includes(name) && !confirm(`Overwrite saved design “${name}”?`)) return false;
  if (!storage.savePreset(name, store.getDesign())) return false;
  toast(`Saved “${name}”`);
  renderPresets();
  $('preset-list').value = name;
  $('preset-name').value = name;
  return true;
}

/** Randomize all, first offering to save a design that has unsaved changes. */
function initRandomizeAll() {
  const dlg = $('randomize-dialog');
  const nameEl = $('randomize-save-name');
  $('randomize-all').addEventListener('click', () => {
    if (!hasUnsavedChanges()) { randomizeAll(); return; }
    nameEl.value = $('preset-name').value.trim();
    syncSave();
    dlg.showModal();
    nameEl.focus();
    nameEl.select();
  });
  const syncSave = () => { $('randomize-save').disabled = !nameEl.value.trim(); };
  nameEl.addEventListener('input', syncSave);
  const save = () => {
    if (!nameEl.value.trim()) return;
    if (!saveDesignAs(nameEl.value.trim())) { nameEl.focus(); return; }
    dlg.close();
    randomizeAll();
  };
  $('randomize-save').addEventListener('click', save);
  nameEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
  });
  $('randomize-discard').addEventListener('click', () => { dlg.close(); randomizeAll(); });
  $('randomize-cancel').addEventListener('click', () => dlg.close());
}

export function initControls() {
  // Undo / redo / randomize all
  $('undo').addEventListener('click', () => store.undo());
  $('redo').addEventListener('click', () => store.redo());
  initRandomizeAll();

  // Canvas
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

  // Bundles
  const selectFromList = (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) store.setUI({ bundleId: li.dataset.id, pointIndex: null });
  };
  $('bundle-list').addEventListener('click', selectFromList);
  $('bundle-list').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectFromList(e); } });

  $('bundle-add').addEventListener('click', () => {
    const d = store.getDesign();
    const nb = randomBundle(d.canvas.width, d.canvas.height, undefined, { knockout: true });
    store.update((dd) => dd.bundles.push(nb));
    store.setUI({ bundleId: nb.id, pointIndex: null });
  });
  $('bundle-dup').addEventListener('click', () => {
    const b = store.selectedBundle();
    if (!b) return;
    const copy = structuredClone(b);
    copy.id = uid();
    // The copy is offset from the mandrels, so it lets go of them and keeps its shape.
    store.unwrapAll(copy);
    const off = Math.round(b.strokeWidth * 3);
    copy.points.forEach((p) => { p.x += off; p.y += off; });
    store.update((d) => d.bundles.splice(d.bundles.findIndex((x) => x.id === b.id) + 1, 0, copy));
    store.setUI({ bundleId: copy.id, pointIndex: null });
  });
  $('bundle-del').addEventListener('click', () => {
    const b = store.selectedBundle();
    if (!b) return;
    if (store.getDesign().bundles.length <= 1) {
      toast('A design needs at least one bundle', 'error');
      return;
    }
    store.update((d) => { d.bundles = d.bundles.filter((x) => x.id !== b.id); });
  });
  const move = (delta) => {
    const b = store.selectedBundle();
    if (!b) return;
    store.update((d) => {
      const i = d.bundles.findIndex((x) => x.id === b.id);
      const j = i + delta;
      if (j < 0 || j >= d.bundles.length) return;
      [d.bundles[i], d.bundles[j]] = [d.bundles[j], d.bundles[i]];
    });
  };
  $('bundle-up').addEventListener('click', () => move(1));
  $('bundle-down').addEventListener('click', () => move(-1));
  $('bundle-random').addEventListener('click', () => {
    const d = store.getDesign();
    editBundle((b) => {
      const nb = randomBundle(d.canvas.width, d.canvas.height, undefined, { knockout: b.knockout });
      Object.assign(b, { ...nb, id: b.id });
    });
  });

  // Selected bundle
  const numOrNull = (v) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  $('bx').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveBundleTo(v, null); else sync(); });
  $('by').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveBundleTo(null, v); else sync(); });
  $('lines').addEventListener('input', (e) => editBundle((b) => {
    const n = Number(e.target.value);
    const base = b.colors.slice();
    b.colors = Array.from({ length: n }, (_, i) => base[i] ?? base[i % base.length]);
    b.lineCount = n;
  }, 'lines'));
  $('sw').addEventListener('input', (e) => editBundle((b) => { b.strokeWidth = Number(e.target.value); }, 'sw'));
  $('sp').addEventListener('input', (e) => editBundle((b) => { b.spacing = Number(e.target.value); }, 'sp'));
  $('cap').addEventListener('change', (e) => editBundle((b) => { b.cap = e.target.value; }));
  $('knockout').addEventListener('change', (e) => editBundle((b) => { b.knockout = e.target.checked; }));
  $('radius-edge').addEventListener('change', (e) => editBundle((b) => { b.radiusAtEdge = e.target.checked; }));
  $('perspective').addEventListener('change', (e) => editBundle((b) => { b.perspective = e.target.checked; }));
  $('taper-linear').addEventListener('click', () => editBundle((b) => { b.taper = 'linear'; }));
  $('taper-smooth').addEventListener('click', () => editBundle((b) => { b.taper = 'smooth'; }));
  $('widths-reset').addEventListener('click', () => editBundle((b) => { for (const p of b.points) p.scale = 1; }));
  $('aim-vp').addEventListener('change', (e) => editBundle((b, d) => {
    b.aimVP = e.target.checked;
    if (!b.aimVP) return; // the widths it had stay as ordinary per-point widths
    b.vpK = 0; // fit to the current widths (see aimScales)
    if (!d.vp) d.vp = store.defaultVanishingPoint(b);
  }));
  $('vpx').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveVanishingPoint('x', v); else sync(); });
  $('vpy').addEventListener('change', (e) => { const v = numOrNull(e.target.value); if (v != null) moveVanishingPoint('y', v); else sync(); });

  $('palette').addEventListener('change', updatePaletteButtons);
  $('palette-apply').addEventListener('click', () => editBundle((b, d) => {
    const pal = selectedPalette();
    b.colors = paletteColors(pal, b.lineCount);
    if (pal.bg && d.canvas.background !== 'transparent' && d.bundles.length === 1) d.canvas.background = pal.bg;
  }));
  // Save as palette: swaps the Save/Delete buttons for an inline name field with save (✓) and cancel (✕).
  const showPaletteForm = (open) => {
    $('palette-actions').hidden = open;
    $('palette-save-form').hidden = !open;
  };
  $('palette-save').addEventListener('click', () => {
    const current = $('palette').value;
    $('palette-name').value = current.startsWith('c:') ? current.slice(2) : '';
    showPaletteForm(true);
    $('palette-name').focus();
    $('palette-name').select();
  });
  const cancelPaletteForm = () => {
    showPaletteForm(false);
    $('palette-save').focus();
  };
  $('palette-save-cancel').addEventListener('click', cancelPaletteForm);
  $('palette-name').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); cancelPaletteForm(); }
  });
  $('palette-save-form').addEventListener('submit', (e) => {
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
      renderPalettes(`c:${name}`);
      showPaletteForm(false);
      $('palette-save').focus();
      toast(`Saved palette “${name}”`);
    }
  });
  $('palette-delete').addEventListener('click', () => {
    const v = $('palette').value;
    if (!v.startsWith('c:')) return;
    const name = v.slice(2);
    if (!confirm(`Delete saved palette “${name}”?`)) return;
    if (storage.deletePalette(name)) { renderPalettes(); toast(`Deleted palette “${name}”`); }
  });
  $('colors-reverse').addEventListener('click', () => editBundle((b) => b.colors.reverse()));
  $('colors-shuffle').addEventListener('click', () => editBundle((b) => {
    for (let i = b.colors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [b.colors[i], b.colors[j]] = [b.colors[j], b.colors[i]];
    }
  }));
  const colors = $('colors');
  const setColor = (i, v) => editBundle((b) => { b.colors[i] = v; }, `color-${i}`);
  colors.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.i != null) setColor(Number(t.dataset.i), t.value);
    if (t.dataset.hex != null) {
      let v = t.value.trim();
      if (!v.startsWith('#')) v = '#' + v;
      if (HEX.test(v)) setColor(Number(t.dataset.hex), v.toLowerCase());
    }
  });
  colors.addEventListener('focusout', () => sync());

  // Selected point
  $('turn-round').addEventListener('click', () => editPoint((p) => { p.corner.type = 'round'; }));
  $('turn-angle').addEventListener('click', () => editPoint((p) => { p.corner.type = 'angle'; }));
  $('radius').addEventListener('input', (e) => editPoint((p) => { p.corner.radius = Number(e.target.value); }, 'radius'));
  $('width').addEventListener('input', (e) => editPoint((p, b, d, i) => {
    const s = Number(e.target.value) / 100;
    const run = !store.isAimed(b, d) && wrapRun(b.points, i);
    // A wrap keeps one width all the way round.
    if (run) for (let j = run[0]; j <= run[1]; j++) b.points[j].scale = s;
    else store.setPointScale(b, i, s, d);
  }, 'width'));
  $('px').addEventListener('change', (e) => editPoint((p) => { p.x = Number(e.target.value) || 0; }));
  $('py').addEventListener('change', (e) => editPoint((p) => { p.y = Number(e.target.value) || 0; }));
  $('point-del').addEventListener('click', () => deleteSelectedPoint());
  $('wrap-point').addEventListener('click', () => {
    const b = store.selectedBundle();
    const { pointIndex } = store.getUI();
    const m = b && pointIndex != null && nearestMandrel(b.points[pointIndex]);
    if (m) wrapPoint(b.id, pointIndex, m.id);
  });
  $('wrap-side').addEventListener('click', () => editWrapRun((p) => { p.wrap.s = -p.wrap.s; }));
  $('wrap-unwrap').addEventListener('click', () => editWrapRun((p) => { delete p.wrap; }));

  // Mandrels
  $('mandrel-draw').addEventListener('click', () => setMandrelTool(store.getUI().tool !== 'mandrel'));
  const mandrelNum = (axis, el) => el.addEventListener('change', () => {
    const v = numOrNull(el.value);
    if (v == null) { resync(); return; }
    editMandrel({ [axis]: axis === 'd' ? Math.min(MAX_DIAMETER, Math.max(0, v)) : v });
  });
  mandrelNum('x', $('mx'));
  mandrelNum('y', $('my'));
  mandrelNum('d', $('md'));
  $('md-range').addEventListener('input', (e) => editMandrel({ d: Number(e.target.value) }, 'mandrel-d'));
  $('mandrel-wrap').addEventListener('click', () => {
    const m = store.selectedMandrel();
    if (m) wrapSelectedBundle(m.id);
  });
  $('mandrel-del').addEventListener('click', () => deleteSelectedMandrel());

  // Export
  $('download').addEventListener('click', () => downloadSVG(store.getDesign()));
  $('copy').addEventListener('click', () => copySVG(store.getDesign()));

  // Presets
  $('preset-save').addEventListener('click', () => {
    saveDesignAs($('preset-name').value.trim());
  });
  $('preset-load').addEventListener('click', () => {
    const name = $('preset-list').value;
    const d = name && storage.loadPreset(name);
    if (!d) return;
    store.replace(d);
    markPristine();
    $('preset-name').value = name;
    toast(`Loaded “${name}”`);
  });
  $('preset-rename').addEventListener('click', () => {
    const from = $('preset-list').value;
    if (!from) return;
    const to = prompt('Rename saved design', from)?.trim();
    if (!to || to === from) return;
    if (storage.presetNames().includes(to) && !confirm(`Overwrite saved design “${to}”?`)) return;
    if (storage.renamePreset(from, to)) { renderPresets(); $('preset-list').value = to; }
  });
  $('preset-delete').addEventListener('click', () => {
    const name = $('preset-list').value;
    if (!name || !confirm(`Delete saved design “${name}”?`)) return;
    if (storage.deletePreset(name)) { renderPresets(); toast(`Deleted “${name}”`); }
  });

  renderPalettes();
  renderPresets();
  store.subscribe(sync);
  sync();
}
