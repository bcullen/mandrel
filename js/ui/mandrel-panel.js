// Inspector for the selected mandrel: position, diameter, what's wrapped round it, wrap and delete.
import * as store from '../state.js';
import { wrapSelectedBundle, deleteSelectedMandrel } from '../editor.js';
import { MAX_DIAMETER } from '../mandrel.js';
import { $, setVal, numOrNull, resync, editMandrel, bindSlider, syncSlider, bundleLabel } from './common.js';

export function initMandrelPanel() {
  for (const [id, axis] of [['mx', 'x'], ['my', 'y']]) {
    $(id).addEventListener('change', (e) => {
      const v = numOrNull(e.target.value);
      if (v == null) { resync(); return; }
      editMandrel({ [axis]: v });
    });
  }
  bindSlider($('md-range'), $('md'), (v, key) => editMandrel({ d: v }, key), { min: 0, max: MAX_DIAMETER, key: 'mandrel-d' });
  $('mandrel-wrap').addEventListener('click', () => {
    const m = store.selectedMandrel();
    if (m) wrapSelectedBundle(m.id);
  });
  $('mandrel-del').addEventListener('click', () => deleteSelectedMandrel());
}

export function syncMandrelPanel(design, ui, m) {
  setVal($('mx'), Math.round(m.x * 10) / 10);
  setVal($('my'), Math.round(m.y * 10) / 10);
  syncSlider($('md-range'), $('md'), m.d);
  const users = design.bundles.filter((x) => x.points.some((p) => p.wrap?.m === m.id));
  $('mandrel-users').textContent = users.length
    ? `Wrapped round it: ${users.map((x) => bundleLabel(design, x)).join(', ')}.`
    : 'Nothing is wrapped round it yet. Drop a bundle’s turn on it to bend the bundle round it.';
  const b = store.selectedBundle();
  const wrapBtn = $('mandrel-wrap');
  wrapBtn.disabled = !b;
  wrapBtn.textContent = b ? `Wrap ${bundleLabel(design, b)}` : 'Wrap selected bundle';
  wrapBtn.title = b
    ? 'Bend the bundle round this mandrel, at its turn or spot nearest the mandrel'
    : 'Select a bundle first, then select this mandrel';
}
