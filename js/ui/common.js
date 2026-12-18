// Helpers shared by the sidebar and top-bar modules: element lookup, syncing controls without
// fighting the one being used, and edits that are refused when they would fold a bundle.
import * as store from '../state.js';
import { noNewFold, noNewFoldAll } from '../render.js';
import { warnFold, rememberDiameter } from '../editor.js';
import { wrapRun } from '../mandrel.js';

export const $ = (id) => document.getElementById(id);
export const HEX = /^#[0-9a-f]{6}$/i;
const focused = (el) => document.activeElement === el;

let forceSync = false;
let syncAll = () => {};

/** Register the function that re-syncs every control from the store (controls.js). */
export function setSyncAll(fn) {
  syncAll = fn;
}

/** Re-sync every control from the store. */
export const requestSync = () => syncAll();

/** Set a control's value, unless it has focus (the user is typing in it) and this isn't a forced sync. */
export function setVal(el, v) {
  if ((forceSync || !focused(el)) && el.value !== String(v)) el.value = v;
}

/** Re-sync every control, even the focused one: puts a refused value back. */
export function resync() {
  forceSync = true;
  try { syncAll(); } finally { forceSync = false; }
}

/** Parse a number box; null when it's empty or not a number. */
export const numOrNull = (v) => (String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Mutate the selected bundle. Changes that would make its lines fold over themselves are refused. */
export function editBundle(fn, key) {
  const b = store.selectedBundle();
  if (!b) return false;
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

export function editPoint(fn, key) {
  const { pointIndex } = store.getUI();
  if (pointIndex == null) return false;
  return editBundle((b, d) => fn(b.points[pointIndex], b, d, pointIndex), key);
}

/** Apply `fn` to every point of the wrap the selected point belongs to. */
export function editWrapRun(fn) {
  return editPoint((p, b, d, i) => {
    const [a, z] = wrapRun(b.points, i) || [i, i];
    for (let j = a; j <= z; j++) fn(b.points[j], b, d);
  });
}

/** Move the shared vanishing point; refused if it would make any bundle fold. */
export function moveVanishingPoint(axis, v) {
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
export function editMandrel(patch, key) {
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

/** A color input and a hex text box that edit the same value. */
export function bindColorPair(colorEl, hexEl, apply, key) {
  colorEl.addEventListener('input', () => apply(colorEl.value, key));
  hexEl.addEventListener('input', () => {
    let v = hexEl.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (HEX.test(v)) apply(v.toLowerCase(), key);
  });
  hexEl.addEventListener('blur', () => requestSync());
}

/**
 * A slider with an exact-value number box beside it. The slider covers the usual range; the box
 * accepts anything from `min` to `max`, past the slider's end. `apply(value, key)` makes the edit.
 */
export function bindSlider(range, num, apply, { min, max, key }) {
  range.addEventListener('input', () => apply(Number(range.value), key));
  num.addEventListener('change', () => {
    const v = numOrNull(num.value);
    if (v == null) { resync(); return; }
    apply(Math.min(max, Math.max(min, v)));
  });
}

/** Show `v` in a slider (pinned to its range) and its number box. */
export function syncSlider(range, num, v) {
  setVal(range, Math.min(Number(range.max), Math.max(Number(range.min), Math.round(v))));
  setVal(num, Math.round(v * 10) / 10);
}

/** Top-left of the bundle's centerline points; the bundle's X/Y position. */
export const bundleOrigin = (b) => ({
  x: Math.min(...b.points.map((p) => p.x)),
  y: Math.min(...b.points.map((p) => p.y)),
});

/** A bundle's name as shown in Layers and the inspector. */
export const bundleLabel = (design, b) => b.name || `Bundle ${design.bundles.indexOf(b) + 1}`;

/** A segmented control's state: `on` gets aria-checked=true, the rest false. */
export function setChecked(buttons, on) {
  for (const btn of buttons) btn.setAttribute('aria-checked', String(btn === on));
}
