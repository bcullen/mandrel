// Helpers shared by the sidebar and top-bar modules: the generic control helpers, and edits that are
// refused when they would fold a bundle.
import * as store from '../state.js';
import { noNewFold, noNewFoldAll } from '../render.js';
import { warnFold, rememberDiameter } from '../editor.js';
import { wrapRun } from '../mandrel.js';
import { resync } from '../../tool-ui/js/dom.js';

export {
  $, HEX, setVal, setSyncAll, requestSync, resync, numOrNull, bindColorPair, bindSlider, syncSlider, setChecked,
} from '../../tool-ui/js/dom.js';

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

/** Top-left of the bundle's centerline points; the bundle's X/Y position. */
export const bundleOrigin = (b) => ({
  x: Math.min(...b.points.map((p) => p.x)),
  y: Math.min(...b.points.map((p) => p.y)),
});

/** A bundle's name as shown in Layers and the inspector. */
export const bundleLabel = (design, b) => b.name || `Bundle ${design.bundles.indexOf(b) + 1}`;
