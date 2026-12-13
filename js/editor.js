// Stage rendering and pointer interaction: select bundles, add/drag/delete turn points.
import * as store from './state.js';
import { MIN_SCALE, MAX_SCALE, isAimed, aimScales, setPointScale, normalizeDesign } from './state.js';
import {
  renderArt, geometryFor, bundleWidth, bundleFolds, noNewFold, isTapered, pointScale, taperedOutlineD,
} from './render.js';
import { toast } from './export.js';
import {
  offsetPathD, nearestPointOnPolyline, fmt, boundsCenter, flipPoints, rotatePoints, add, sub, mul, dot, norm, normal, dist,
} from './geometry.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const GRID = 20;
const DRAG_THRESHOLD_PX = 3;
/** Gap between a bundle's edge and its width handles, in screen pixels. */
const WIDTH_HANDLE_GAP_PX = 12;

let stage, artDefs, ghost, art, overlay, hint, slideX, slideY, tools;
let drag = null;
let dragSeq = 0;

const $ = (id) => document.getElementById(id);

function unitsPerPixel() {
  const m = stage.getScreenCTM();
  return m && m.a ? 1 / m.a : 1;
}

function toSVG(e) {
  const p = stage.createSVGPoint();
  p.x = e.clientX;
  p.y = e.clientY;
  const m = stage.getScreenCTM();
  const r = m ? p.matrixTransform(m.inverse()) : p;
  return { x: r.x, y: r.y };
}

export function renderStage() {
  const design = store.getDesign();
  if (!design) return;
  const { width: W, height: H, background } = design.canvas;
  const pad = viewPad(design);
  stage.setAttribute('viewBox', `${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`);
  for (const id of ['clip-rect', 'canvas-under', 'canvas-frame']) {
    $(id).setAttribute('width', W);
    $(id).setAttribute('height', H);
  }
  $('canvas-under').setAttribute('display', background === 'transparent' ? 'inline' : 'none');

  const { defs, body } = renderArt(design, { idPrefix: 'stage' });
  artDefs.innerHTML = defs;
  ghost.innerHTML = body;
  art.innerHTML = body;
  renderOverlay();
}

const SLIDER_GAP_PX = 8;

/** Margin of the stage around the canvas, in canvas units. */
const viewPad = (design) => Math.round(Math.max(design.canvas.width, design.canvas.height) * 0.12);

/** A bundle as it would be with its widths recomputed (when aimed at the vanishing point). */
function withAimedScales(b) {
  const design = store.getDesign();
  if (!isAimed(b, design)) return b;
  const c = structuredClone(b);
  aimScales(c, design.vp);
  return c;
}

/** Center of a bundle's turn-point bounding box. */
const bundleCenter = (b) => boundsCenter(b.points);

/** Show the X/Y sliders beside the canvas frame for the selected bundle, and sync their values. */
function syncSliders() {
  const b = store.selectedBundle();
  // The toolbar stays visible (undo/redo); only its transform buttons need a selection.
  slideX.hidden = slideY.hidden = !b;
  for (const btn of tools.querySelectorAll('button[data-action]')) btn.hidden = !b;
  const frame = $('canvas-frame').getBoundingClientRect();
  const wrap = stage.parentElement.getBoundingClientRect();
  const left = frame.left - wrap.left;
  const top = frame.top - wrap.top;
  Object.assign(tools.style, { top: `${top}px`, left: `${left + frame.width + SLIDER_GAP_PX}px` });
  if (!b) return;
  const { width: W, height: H } = store.getDesign().canvas;
  // Extend each track by half a thumb at both ends so the thumb center lines up with canvas coordinates.
  const thumb = slideX.offsetHeight;
  Object.assign(slideX.style, {
    left: `${left - thumb / 2}px`,
    width: `${frame.width + thumb}px`,
    top: `${top + frame.height + SLIDER_GAP_PX}px`,
  });
  Object.assign(slideY.style, {
    top: `${top - thumb / 2}px`,
    height: `${frame.height + thumb}px`,
    left: `${left - SLIDER_GAP_PX - thumb}px`,
  });
  slideX.max = W;
  slideY.max = H;
  slideX.min = slideY.min = 0;
  const c = bundleCenter(b);
  const vx = String(Math.round(c.x));
  const vy = String(Math.round(c.y));
  if (slideX.value !== vx) slideX.value = vx;
  if (slideY.value !== vy) slideY.value = vy;
}

/** Translate the selected bundle so its center lies at `value` on `axis`. */
function onSlide(axis, value) {
  const b = store.selectedBundle();
  if (!b) return;
  const delta = Number(value) - bundleCenter(b)[axis];
  if (!delta) return;
  store.update(
    (d) => { for (const p of d.bundles.find((x) => x.id === b.id).points) p[axis] += delta; },
    { key: `slide-${axis}-${b.id}` },
  );
}

/** Flip or rotate the selected bundle about its center. */
function transformBundle(action) {
  const b = store.selectedBundle();
  if (!b) return;
  store.update((d) => {
    const bb = d.bundles.find((x) => x.id === b.id);
    if (action === 'flip-h' || action === 'flip-v') {
      flipPoints(bb.points, action === 'flip-h' ? 'x' : 'y');
      // A mirror image also swaps which side of the path each line is on.
      bb.colors.reverse();
    } else {
      rotatePoints(bb.points, action === 'rotate-cw' ? 15 : -15);
    }
  });
}

function renderOverlay() {
  const design = store.getDesign();
  if (!design) return;
  const ui = store.getUI();
  const upp = unitsPerPixel();
  let html = '';

  for (const b of design.bundles) {
    const geom = geometryFor(b);
    const d = offsetPathD(geom, 0);
    const cls = `hit${b.id === ui.bundleId ? ' selected' : ''}`;
    if (isTapered(b)) {
      // The bundle's own (scaled) outline, plus a thin band along the centerline for narrow parts.
      const half = bundleWidth(b) / 2 + b.spacing / 2;
      html += `<path class="${cls} fill" data-hit="${b.id}" d="${taperedOutlineD(b, geom, half)}"/>`;
      html += `<path class="${cls}" data-hit="${b.id}" d="${d}" stroke-width="${fmt(14 * upp)}"/>`;
    } else {
      const w = bundleWidth(b) + Math.max(b.spacing, 10 * upp);
      html += `<path class="${cls}" data-hit="${b.id}" d="${d}" stroke-width="${fmt(w)}"/>`;
    }
  }

  const b = store.selectedBundle();
  if (b) {
    const line = b.points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
    html += `<polyline class="spine" points="${line}" stroke-width="${fmt(1.5 * upp)}" stroke-dasharray="${fmt(6 * upp)} ${fmt(4 * upp)}"/>`;
    const r = 7 * upp;
    b.points.forEach((p, i) => {
      const end = i === 0 || i === b.points.length - 1;
      const cls = `handle${end ? ' end' : ''}${i === ui.pointIndex ? ' active' : ''}${p.corner?.type === 'angle' ? ' angle' : ''}`;
      const sw = fmt(2 * upp);
      if (p.corner?.type === 'angle' && !end) {
        const s = r * 1.15;
        html += `<rect class="${cls}" data-index="${i}" x="${fmt(p.x - s)}" y="${fmt(p.y - s)}" width="${fmt(2 * s)}" height="${fmt(2 * s)}" transform="rotate(45 ${fmt(p.x)} ${fmt(p.y)})" stroke-width="${sw}"/>`;
      } else {
        html += `<circle class="${cls}" data-index="${i}" cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(end ? r * 0.85 : r)}" stroke-width="${sw}"/>`;
      }
    });
    if (b.perspective && isAimed(b, design)) {
      // Rays from the vanishing point through each turn, to help aim segments at it.
      for (const p of b.points) {
        html += `<line class="vp-ray" x1="${fmt(design.vp.x)}" y1="${fmt(design.vp.y)}" x2="${fmt(p.x)}" y2="${fmt(p.y)}" stroke-width="${fmt(upp)}" stroke-dasharray="${fmt(4 * upp)} ${fmt(4 * upp)}"/>`;
      }
    }
    if (b.perspective) {
      // Width handles: a bar on each side of every point, just outside the bundle's edge.
      b.points.forEach((p, i) => {
        const w = widthAxis(b, i);
        if (!w) return;
        const reach = w.half * pointScale(p) + WIDTH_HANDLE_GAP_PX * upp;
        const deg = (Math.atan2(w.n.y, w.n.x) * 180) / Math.PI;
        for (const side of [-1, 1]) {
          const c = add(p, mul(w.n, side * reach));
          html += `<rect class="whandle${i === ui.pointIndex ? ' active' : ''}" data-windex="${i}" x="${fmt(c.x - 3.5 * upp)}" y="${fmt(c.y - 8 * upp)}" width="${fmt(7 * upp)}" height="${fmt(16 * upp)}" rx="${fmt(2 * upp)}" transform="rotate(${fmt(deg)} ${fmt(c.x)} ${fmt(c.y)})" stroke-width="${fmt(1.5 * upp)}"><title>Drag to change the width here (${Math.round(pointScale(p) * 100)}%)</title></rect>`;
        }
      });
    }
  }
  html += vanishingPointMarker(design, upp);
  overlay.innerHTML = html;
  syncSliders();

  hint.textContent = !b
    ? 'Click a bundle to select it.'
    : isAimed(b, design) && ui.pointIndex == null
      ? 'Widths follow the vanishing point: drag the crosshair, or move turns toward or away from it. Drag the bars beside a point to resize the whole bundle.'
      : ui.pointIndex == null
      ? `Click the bundle to add a turn (drag to bend it). Drag handles to move.${b.perspective ? ' Drag the bars beside a point to change its width.' : ''} Arrows nudge the bundle. Shift: snap 45°. Alt: snap to grid.`
      : `Drag to move · ${b.perspective ? 'Drag the bars to change the width (Shift: 5% steps) · ' : ''}Shift snaps 45° · Alt snaps to grid · Arrows nudge · Delete removes · Esc deselects`;
}

/**
 * The shared vanishing point, while some bundle is aimed at it. When it lies outside the stage it is
 * pinned to the stage's edge (hollow) so it can still be grabbed and dragged back into view.
 */
function vanishingPointMarker(design, upp) {
  const { vp } = design;
  if (!vp || !design.bundles.some((b) => isAimed(b, design))) return '';
  const pad = viewPad(design);
  const inset = 12 * upp;
  const c = {
    x: Math.min(design.canvas.width + pad - inset, Math.max(-pad + inset, vp.x)),
    y: Math.min(design.canvas.height + pad - inset, Math.max(-pad + inset, vp.y)),
  };
  const off = c.x !== vp.x || c.y !== vp.y;
  const r = 9 * upp;
  const arm = 14 * upp;
  return `<g class="vp${off ? ' off' : ''}" data-vp="1" stroke-width="${fmt(1.5 * upp)}">` +
    `<title>Vanishing point (${Math.round(vp.x)}, ${Math.round(vp.y)})${off ? ', outside the view' : ''}. Drag to move it.</title>` +
    `<circle cx="${fmt(c.x)}" cy="${fmt(c.y)}" r="${fmt(r)}"/>` +
    `<path d="M${fmt(c.x - arm)} ${fmt(c.y)}H${fmt(c.x + arm)}M${fmt(c.x)} ${fmt(c.y - arm)}V${fmt(c.y + arm)}"/>` +
    `</g>`;
}

/**
 * The axis a point's width handles move along: the corner's bisector normal (the segment's normal
 * at an end), and the bundle's half-width at 100% measured along it (a sharp turn is wider there).
 */
function widthAxis(b, i) {
  const pts = b.points;
  const dirIn = i > 0 ? norm(sub(pts[i], pts[i - 1])) : null;
  const dirOut = i < pts.length - 1 ? norm(sub(pts[i + 1], pts[i])) : null;
  const n1 = dirIn && normal(dirIn);
  const n2 = dirOut && normal(dirOut);
  const base = n1 || n2;
  if (!base || (!base.x && !base.y)) return null;
  let n = n1 && n2 ? norm(add(n1, n2)) : base;
  if (!n.x && !n.y) n = base;
  const stretch = 1 / Math.max(0.35, Math.abs(dot(n, base)));
  return { n, half: (bundleWidth(b) / 2) * stretch };
}

function defaultRadius(b, index) {
  const neighbour = b.points[index - 1] || b.points[index + 1];
  const r = neighbour?.corner?.radius;
  return Number.isFinite(r) ? r : Math.round(b.strokeWidth * 1.5);
}

function onPointerDown(e) {
  if (e.button !== 0) return;
  const p = toSVG(e);
  const handle = e.target.closest('[data-index]');
  const whandle = e.target.closest('[data-windex]');
  const hit = e.target.closest('[data-hit]');
  const ui = store.getUI();

  if (e.target.closest('[data-vp]')) {
    startDrag(e, null, false, 'vp');
  } else if (whandle) {
    const index = Number(whandle.dataset.windex);
    store.setUI({ pointIndex: index });
    startDrag(e, index, false, 'width');
  } else if (handle) {
    const index = Number(handle.dataset.index);
    store.setUI({ pointIndex: index });
    startDrag(e, index, false);
  } else if (hit) {
    const id = hit.dataset.hit;
    if (id === ui.bundleId) {
      const b = store.selectedBundle();
      const near = nearestPointOnPolyline(b.points, p);
      const index = near.index + 1;
      store.update((d) => {
        const bb = d.bundles.find((x) => x.id === id);
        // Keep the width where the turn is added, so the bundle doesn't change shape.
        const s0 = pointScale(bb.points[near.index]);
        const s1 = pointScale(bb.points[near.index + 1]);
        bb.points.splice(index, 0, {
          x: Math.round(near.point.x),
          y: Math.round(near.point.y),
          corner: { type: 'round', radius: defaultRadius(bb, index) },
          scale: Math.round((s0 + (s1 - s0) * near.t) * 100) / 100,
        });
      });
      store.setUI({ pointIndex: index });
      startDrag(e, index, true);
    } else {
      store.setUI({ bundleId: id, pointIndex: null });
    }
  } else if (ui.pointIndex != null) {
    store.setUI({ pointIndex: null });
  } else {
    store.setUI({ bundleId: null, pointIndex: null });
  }
}

const FOLD_MESSAGE = 'That would fold the lines over themselves';
let lastFoldWarning = 0;

/** Tell the user an edit was blocked to stop the bundle folding (at most every few seconds). */
export function warnFold() {
  const now = Date.now();
  if (now - lastFoldWarning < 3000) return;
  lastFoldWarning = now;
  toast(FOLD_MESSAGE, 'error');
}

/**
 * The farthest position from `from` toward `to` where moving point `index` keeps bundle `b`
 * from folding. Returns `to` when it's fine, or when the bundle already folded at `from`.
 */
function unfoldedPosition(b, index, from, to) {
  const at = (q) => bundleFolds(withAimedScales({ ...b, points: b.points.map((p, i) => (i === index ? { ...p, ...q } : p)) }));
  if (!at(to) || at(from)) return to;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    if (at({ x: from.x + (to.x - from.x) * mid, y: from.y + (to.y - from.y) * mid })) hi = mid;
    else lo = mid;
  }
  const r = (v) => Math.round(v * 10) / 10;
  const q = { x: r(from.x + (to.x - from.x) * lo), y: r(from.y + (to.y - from.y) * lo) };
  return at(q) ? from : q;
}

/** Like unfoldedPosition, for a point's width scale: the closest scale to `to` that doesn't fold. */
function unfoldedScale(b, index, from, to) {
  const design = store.getDesign();
  const at = (s) => {
    const c = structuredClone(b);
    setPointScale(c, index, s, design);
    return bundleFolds(withAimedScales(c));
  };
  if (!at(to) || at(from)) return to;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 12; k++) {
    const mid = (lo + hi) / 2;
    if (at(from + (to - from) * mid)) hi = mid;
    else lo = mid;
  }
  const s = Math.round((from + (to - from) * lo) * 100) / 100;
  return at(s) ? from : s;
}

function startDrag(e, index, historyDone, mode = 'point') {
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  drag = { index, mode, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, historyDone, key: `drag-${++dragSeq}` };
}

/** Moving the vanishing point re-widens every aimed bundle; stop short of folding any of them. */
function dragVanishingPoint(e) {
  const design = store.getDesign();
  let want = toSVG(e);
  if (e.altKey) want = { x: Math.round(want.x / GRID) * GRID, y: Math.round(want.y / GRID) * GRID };
  want = { x: Math.round(want.x), y: Math.round(want.y) };
  const from = design.vp;
  const folded = new Map(design.bundles.map((b) => [b.id, bundleFolds(b)]));
  const at = (q) => {
    const d = structuredClone(design);
    d.vp = q;
    normalizeDesign(d);
    return d.bundles.some((b) => !folded.get(b.id) && bundleFolds(b));
  };
  let q = want;
  if (at(want)) {
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 12; k++) {
      const mid = (lo + hi) / 2;
      if (at({ x: from.x + (want.x - from.x) * mid, y: from.y + (want.y - from.y) * mid })) hi = mid;
      else lo = mid;
    }
    q = { x: Math.round(from.x + (want.x - from.x) * lo), y: Math.round(from.y + (want.y - from.y) * lo) };
    if (at(q)) q = from;
    warnFold();
  }
  if (dist(q, from) < 0.5) return;
  const first = !drag.moved;
  drag.moved = true;
  store.update((d) => { d.vp = q; }, { history: first, key: drag.key });
}

/** Width-handle drag: the pointer's distance from the point, along the handle axis, sets the scale. */
function dragWidth(b, e) {
  const w = widthAxis(b, drag.index);
  if (!w) return;
  const p = b.points[drag.index];
  const reach = Math.abs(dot(sub(toSVG(e), p), w.n)) - WIDTH_HANDLE_GAP_PX * unitsPerPixel();
  let want = Math.max(0, reach) / w.half;
  if (e.shiftKey) want = Math.round(want * 20) / 20;
  want = Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, want)) * 100) / 100;
  const cur = pointScale(p);
  const s = unfoldedScale(b, drag.index, cur, want);
  if (s !== want) warnFold();
  if (s === cur && drag.moved) return;
  const first = !drag.moved;
  drag.moved = true;
  store.update(
    (d) => setPointScale(d.bundles.find((x) => x.id === b.id), drag.index, s, d),
    { history: first && !drag.historyDone, key: drag.key },
  );
}

function snap(b, index, p, e) {
  let q = { ...p };
  if (e.shiftKey) {
    const ref = b.points[index - 1] || b.points[index + 1];
    if (ref) {
      const dx = q.x - ref.x;
      const dy = q.y - ref.y;
      const L = Math.hypot(dx, dy);
      const step = Math.PI / 4;
      const a = Math.round(Math.atan2(dy, dx) / step) * step;
      q = { x: ref.x + L * Math.cos(a), y: ref.y + L * Math.sin(a) };
    }
  }
  if (e.altKey) q = { x: Math.round(q.x / GRID) * GRID, y: Math.round(q.y / GRID) * GRID };
  return { x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 };
}

function onPointerMove(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
  if (drag.mode === 'vp') {
    dragVanishingPoint(e);
    return;
  }
  const b = store.selectedBundle();
  if (!b) return;
  if (drag.mode === 'width') {
    dragWidth(b, e);
    return;
  }
  const want = snap(b, drag.index, toSVG(e), e);
  const cur = b.points[drag.index];
  const q = unfoldedPosition(b, drag.index, { x: cur.x, y: cur.y }, want);
  if (q !== want) warnFold();
  if (q.x === cur.x && q.y === cur.y && drag.moved) return;
  const first = !drag.moved;
  drag.moved = true;
  store.update(
    (d) => {
      const pt = d.bundles.find((x) => x.id === b.id).points[drag.index];
      pt.x = q.x;
      pt.y = q.y;
    },
    { history: first && !drag.historyDone, key: drag.key },
  );
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
  drag = null;
}

export function deleteSelectedPoint() {
  const b = store.selectedBundle();
  const { pointIndex } = store.getUI();
  if (!b || pointIndex == null) return false;
  if (pointIndex === 0 || pointIndex === b.points.length - 1 || b.points.length <= 2) return false;
  const ok = store.update(
    (d) => d.bundles.find((x) => x.id === b.id).points.splice(pointIndex, 1),
    { validate: noNewFold(store.getDesign(), b.id) },
  );
  if (!ok) { warnFold(); return false; }
  store.setUI({ pointIndex: null });
  return true;
}

function onKeyDown(e) {
  const t = e.target;
  const typing = t instanceof HTMLElement && (t.matches('input, select, textarea') || t.isContentEditable);
  const mod = e.metaKey || e.ctrlKey;

  if (mod && !typing && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault();
    e.shiftKey ? store.redo() : store.undo();
    return;
  }
  if (mod && !typing && (e.key === 'y' || e.key === 'Y')) {
    e.preventDefault();
    store.redo();
    return;
  }
  if (typing || mod) return;

  const ui = store.getUI();
  const b = store.selectedBundle();
  if (e.key === 'Escape') {
    store.setUI(ui.pointIndex != null ? { pointIndex: null } : { bundleId: null });
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.pointIndex != null) {
    e.preventDefault();
    deleteSelectedPoint();
  } else if (b && e.key.startsWith('Arrow')) {
    // Nudge the selected point, or the whole bundle when no point is selected.
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const single = ui.pointIndex != null;
    const ok = store.update(
      (d) => {
        const pts = d.bundles.find((x) => x.id === b.id).points;
        for (const pt of single ? [pts[ui.pointIndex]] : pts) {
          pt.x += dx;
          pt.y += dy;
        }
      },
      { key: single ? `nudge-${b.id}-${ui.pointIndex}` : `nudge-${b.id}`, validate: single ? noNewFold(store.getDesign(), b.id) : null },
    );
    if (!ok) warnFold();
  }
}

export function initEditor() {
  stage = $('stage');
  artDefs = $('art-defs');
  ghost = $('ghost');
  art = $('art');
  overlay = $('overlay');
  hint = $('hint');
  slideX = $('slide-x');
  slideY = $('slide-y');
  tools = $('stage-tools');
  tools.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (btn) transformBundle(btn.dataset.action);
  });
  slideX.addEventListener('input', () => onSlide('x', slideX.value));
  slideY.addEventListener('input', () => onSlide('y', slideY.value));
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  document.addEventListener('keydown', onKeyDown);
  new ResizeObserver(() => renderOverlay()).observe(stage);
  store.subscribe(({ designChanged }) => (designChanged ? renderStage() : renderOverlay()));
}
