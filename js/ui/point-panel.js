// The Turn group, pinned at the top of the bundle inspector while a point is selected: its wrap,
// turn type, inner radius, width (perspective), position, and wrap / delete.
import * as store from '../state.js';
import { geometryFor, pointScale } from '../render.js';
import { deleteSelectedPoint, wrapPoint, nearestMandrel } from '../editor.js';
import { wrapRun } from '../mandrel.js';
import { $, setVal, editPoint, editWrapRun, bindSlider, syncSlider, setChecked } from './common.js';

export function initPointPanel() {
  $('turn-round').addEventListener('click', () => editPoint((p) => { p.corner.type = 'round'; }));
  $('turn-angle').addEventListener('click', () => editPoint((p) => { p.corner.type = 'angle'; }));
  bindSlider($('radius'), $('radius-num'), (v, key) => editPoint((p) => { p.corner.radius = v; }, key), { min: 0, max: 5000, key: 'radius' });
  bindSlider($('width'), $('width-num'), (v, key) => editPoint((p, b, d, i) => {
    const s = v / 100;
    const run = !store.isAimed(b, d) && wrapRun(b.points, i);
    // A wrap keeps one width all the way round.
    if (run) for (let j = run[0]; j <= run[1]; j++) b.points[j].scale = s;
    else store.setPointScale(b, i, s, d);
  }, key), { min: 5, max: 400, key: 'width' });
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
}

export function syncPointPanel(design, ui, b) {
  const point = ui.pointIndex != null ? b.points[ui.pointIndex] : null;
  $('grp-turn').hidden = !point;
  if (!point) return;

  const i = ui.pointIndex;
  const end = i === 0 || i === b.points.length - 1;
  const wrapped = !!point.wrap;
  $('turn-title').textContent = wrapped ? 'Wrap' : end ? 'Endpoint' : `Turn ${i}`;
  $('turn-meta').textContent = `point ${i + 1} of ${b.points.length}`;

  const wm = wrapped ? design.mandrels.find((x) => x.id === point.wrap.m) : null;
  $('wrap-info').hidden = !wrapped;
  if (wm) {
    const run = wrapRun(b.points, i);
    const turns = run[1] - run[0] + 1;
    $('wrap-text').textContent = `Wrapped round a ⌀${Math.round(wm.d)} mandrel${turns > 1 ? ` (${turns} turns)` : ''}. Drag the turn, or the mandrel, to move both.`;
  }
  $('wrap-point').hidden = wrapped || end || !design.mandrels.length;
  $('turn-type').hidden = wrapped || end;
  $('point-xy').hidden = wrapped;

  const angle = point.corner.type === 'angle';
  setChecked([$('turn-round'), $('turn-angle')], angle ? $('turn-angle') : $('turn-round'));
  $('radius-field').hidden = angle || end || wrapped;
  syncSlider($('radius'), $('radius-num'), point.corner.radius);
  let fit = '';
  if (!angle && !end && !wrapped) {
    const c = geometryFor(b).corners[i];
    if (c && c.kind === 'round' && c.clamped) fit = `(fits: ${Math.max(0, Math.round(c.effectiveInnerRadius))})`;
  }
  $('radius-fit').textContent = fit;

  $('width-field').hidden = !b.perspective;
  $('width-field').title = store.isAimed(b, design)
    ? 'The bundle’s width at this point. It follows the vanishing point, so changing it resizes the whole bundle.'
    : 'The bundle’s width at this point, relative to its stroke width and spacing';
  syncSlider($('width'), $('width-num'), Math.round(pointScale(point) * 100));

  setVal($('px'), Math.round(point.x * 10) / 10);
  setVal($('py'), Math.round(point.y * 10) / 10);
  $('point-del').disabled = end || b.points.length <= 2;
  $('point-del').title = end ? 'Endpoints can’t be deleted' : wrapped ? 'Removes the whole wrap' : '';
  $('point-del').textContent = wrapped ? 'Delete wrap' : 'Delete point';
}
