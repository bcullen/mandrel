// Stage rendering and pointer interaction: the tools (select, point, pen, mandrel, hand), dragging bundles,
// turns, mandrels and the vanishing point, keyboard shortcuts, and the status bar.
import * as store from './state.js';
import {
  MIN_SCALE, MAX_SCALE, isAimed, setPointScale, normalizeDesign, normalizeBundle, carryMandrels, sanitizeDesign,
} from './state.js';
import {
  renderArt, geometryFor, bundleWidth, bundleFolds, noNewFold, noNewFoldAll, isTapered, pointScale, taperedOutlineD,
} from './render.js';
import { toast } from '../tool-ui/js/output.js';
import {
  offsetPathD, nearestPointOnPolyline, fmt, boundsCenter, flipPoints, rotatePoints, add, sub, mul, dot, norm, normal, dist,
} from './geometry.js';
import { tagWrap, wrapRun, wrapSiteFor, MAX_DIAMETER } from './mandrel.js';
import { uid } from './random.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const GRID = 20;
const DRAG_THRESHOLD_PX = 3;
/** Gap between a bundle's edge and its width handles, in screen pixels. */
const WIDTH_HANDLE_GAP_PX = 12;
/** Diameter of a mandrel placed with a click (no drag); afterwards, the last one drawn or set. */
let lastDiameter = 120;
export const rememberDiameter = (d) => { if (d > 0) lastDiameter = d; };

/** Two presses on the same bundle within this long (and this close) make a double-click. */
const DOUBLE_CLICK_MS = 400;
const DOUBLE_CLICK_PX = 6;

let stage, artDefs, ghost, art, overlay, rail;
let drag = null;
let dragSeq = 0;
/** The last press on a bundle, to spot a double-click in the Select tool. */
let lastPress = null;

/**
 * The Pen tool's bundle in progress: its style (a bundle without points), the points placed so far,
 * and where the next one would go (the pointer). It joins the design when finished.
 */
let pen = null;
/** A Pen click this close to the last point (screen pixels) finishes the bundle: so does a double-click. */
const PEN_FINISH_PX = 8;
/**
 * The tool to go back to while Space holds the Hand tool on, or null. `springRelease` marks Space
 * let go mid-drag: the switch back waits for the drag to end.
 */
let springFrom = null;
let springRelease = false;
/** Makes a new bundle in the current Randomize settings; set by Layers, which adds bundles too. */
let newBundleSource = null;
export const setNewBundleSource = (fn) => { newBundleSource = fn; };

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

  // The Pen tool's bundle in progress is drawn on top, as it will look.
  const draft = penBundle();
  const shown = draft ? { ...design, bundles: [...design.bundles, draft] } : design;
  const { defs, body } = renderArt(shown, { idPrefix: 'stage' });
  artDefs.innerHTML = defs;
  ghost.innerHTML = body;
  art.innerHTML = body;
  renderOverlay();
}

/** Margin of the stage around the canvas, in canvas units. */
const viewPad = (design) => Math.round(Math.max(design.canvas.width, design.canvas.height) * 0.12);

/**
 * Whether bundle `b` (a candidate edit, not yet in the store) is blocked: its lines would fold, or
 * one of its wraps couldn't reach its mandrel. Wraps and aimed widths are recomputed first.
 */
let lastBlock = 'fold';
function blocked(b) {
  const design = store.getDesign();
  lastBlock = 'fold';
  if (!isAimed(b, design) && !b.points.some((p) => p.wrap)) return bundleFolds(b);
  const c = structuredClone(b);
  if (!normalizeBundle(c, design)) {
    lastBlock = 'wrap';
    return true;
  }
  return bundleFolds(c);
}

/** Explain why the last candidate checked with `blocked` was refused. */
const warnBlocked = () => (lastBlock === 'wrap' ? warnWrap() : warnFold());

/** Show which tool is on, and enable the transforms only while a bundle is selected. */
function syncRail() {
  const ui = store.getUI();
  for (const btn of rail.querySelectorAll('[data-tool]')) btn.setAttribute('aria-pressed', String(btn.dataset.tool === ui.tool));
  const none = !store.selectedBundle();
  for (const btn of rail.querySelectorAll('[data-action]')) btn.disabled = none;
  stage.classList.toggle('drawing', ui.tool === 'mandrel' || ui.tool === 'pen');
  stage.classList.toggle('tool-point', ui.tool === 'point');
  stage.classList.toggle('tool-hand', ui.tool === 'hand');
}

/** Switch the canvas tool: 'select', 'point', 'pen', 'mandrel' or 'hand'. Leaving Pen keeps a bundle in progress. */
export function setTool(tool) {
  springFrom = null;
  springRelease = false;
  if (pen && tool !== 'pen') commitPen();
  store.setUI({ tool, ...(tool === 'mandrel' ? { mandrelId: null } : {}) });
}

/** Flip or rotate the selected bundle about its center. */
function transformBundle(action) {
  const b = store.selectedBundle();
  if (!b) return;
  store.update((d) => {
    const bb = d.bundles.find((x) => x.id === b.id);
    const c = boundsCenter(bb.points);
    if (action === 'flip-h' || action === 'flip-v') {
      const axis = action === 'flip-h' ? 'x' : 'y';
      flipPoints(bb.points, axis, c);
      carryMandrels(d, bb, (q) => flipPoints([q], axis, c)[0], { mirror: true });
      // A mirror image also swaps which side of the path each line is on.
      bb.colors.reverse();
    } else {
      const deg = action === 'rotate-cw' ? 15 : -15;
      rotatePoints(bb.points, deg, c);
      carryMandrels(d, bb, (q) => rotatePoints([q], deg, c)[0]);
    }
  });
}

function renderOverlay() {
  const design = store.getDesign();
  if (!design) return;
  const ui = store.getUI();
  const upp = unitsPerPixel();
  let html = mandrelsUnder(design, ui, upp);

  for (const b of design.bundles) {
    if (b.hidden) continue;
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
  if (b && !b.hidden) {
    const line = b.points.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(' ');
    html += `<polyline class="spine" points="${line}" stroke-width="${fmt(1.5 * upp)}" stroke-dasharray="${fmt(6 * upp)} ${fmt(4 * upp)}"/>`;
    const r = 7 * upp;
    const activeRun = ui.pointIndex != null ? wrapRun(b.points, ui.pointIndex) : null;
    b.points.forEach((p, i) => {
      const end = i === 0 || i === b.points.length - 1;
      const inActiveRun = activeRun && i >= activeRun[0] && i <= activeRun[1];
      const cls = `handle${end ? ' end' : ''}${i === ui.pointIndex || inActiveRun ? ' active' : ''}${p.corner?.type === 'angle' ? ' angle' : ''}${p.wrap ? ' wrapped' : ''}`;
      const sw = fmt(2 * upp);
      if (p.wrap) {
        html += `<circle class="${cls}" data-index="${i}" cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(r * 0.7)}" stroke-width="${sw}"><title>Wrapped round a mandrel. Drag to move the mandrel.</title></circle>`;
      } else if (p.corner?.type === 'angle' && !end) {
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
        // A wrap keeps one width all round; it's set from the Selected point panel.
        if (p.wrap) return;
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
  html += mandrelsOver(design, ui, upp);
  html += vanishingPointMarker(design, upp, ui);
  html += penOverlay(upp);
  overlay.innerHTML = html;
  syncRail();
  renderStatus(design, ui, b);
}

/**
 * The status bar under the canvas: the tool, one short hint for what you have selected, and the
 * keys that apply right now. The full list is in the keyboard shortcuts dialog.
 */
function statusFor(design, ui, b) {
  const m = store.selectedMandrel();
  const target = dropTarget();
  const sizing = drag?.mode === 'mandrel-new' || drag?.mode === 'mandrel-size';
  if (ui.tool === 'mandrel' || sizing) {
    return sizing
      ? { hint: `Diameter ${Math.round(m?.d ?? 0)}`, keys: [['Shift', '10px steps']] }
      : {
        hint: `Click to place a mandrel’s center and drag outward to size it, or just click for a ⌀${Math.round(lastDiameter)} one.`,
        keys: [['Shift', '10px steps'], ['Alt', 'snap center to grid'], ['Esc', 'cancel']],
      };
  }
  if (ui.tool === 'pen') {
    const n = pen?.points.length ?? 0;
    if (!n) {
      return {
        hint: 'Click to place the first point of a new bundle, then click to add more.',
        keys: [['Shift', 'snap 45°'], ['Alt', 'grid'], ['Esc', 'Select tool']],
      };
    }
    return {
      hint: n < 2
        ? 'Click to place the next point.'
        : `${n} points. Click to add another; double-click, or click the last point, to finish.`,
      keys: [['Enter', 'finish'], ['⌫', 'remove last point'], ['Shift', 'snap 45°'], ['Alt', 'grid'], ['Esc', 'cancel']],
    };
  }
  if (ui.tool === 'hand') {
    const hint = 'Drag anywhere to move every bundle, with its mandrels and the vanishing point, as one.';
    const keys = [['Shift', 'horizontal or vertical'], ['Alt', 'grid']];
    return springFrom
      ? { hint: `${hint} Let go of Space to go back to ${TOOL_NAMES[springFrom]}.`, keys }
      : { hint, keys: [...keys, ['V', 'Select tool']] };
  }
  if (target) return { hint: 'Release to wrap the bundle round this mandrel.', keys: [] };
  if (ui.tool === 'point') {
    return {
      hint: 'Click a bundle to add a turn there. Drag while clicking to bend it straight away.',
      keys: [['Shift', 'snap 45°'], ['Alt', 'grid'], ['V', 'Select tool']],
    };
  }
  if (m) {
    return {
      hint: 'Drag to move it, or drag the square on its rim to resize. Drop a bundle’s turn on it to wrap round it.',
      keys: [['←↑→↓', 'nudge'], ['⌫', 'delete'], ['Esc', 'deselect']],
    };
  }
  if (ui.vpSelected) return { hint: 'Drag the crosshair to move the vanishing point.', keys: [['Alt', 'grid'], ['Esc', 'deselect']] };
  if (!b) {
    return {
      hint: 'Click a bundle or mandrel to select it.',
      keys: [['P', 'draw a bundle'], ['A', 'add turns'], ['M', 'draw a mandrel'], ['H', 'move everything'], ['?', 'all shortcuts']],
    };
  }
  const p = ui.pointIndex != null ? b.points[ui.pointIndex] : null;
  if (p?.wrap) {
    return {
      hint: 'This turn is wrapped round a mandrel: drag it to move the mandrel, and the bend follows.',
      keys: [['←↑→↓', 'nudge'], ['⌫', 'delete wrap'], ['Esc', 'deselect']],
    };
  }
  if (p) {
    return {
      hint: `Drag to move this turn${design.mandrels.length ? ', or drop it on a mandrel to wrap round it' : ''}.${b.perspective ? ' Drag the bars beside it to change its width.' : ''}`,
      keys: [['Shift', 'snap 45°'], ['Alt', 'grid'], ['←↑→↓', 'nudge'], ['⌫', 'delete'], ['Esc', 'deselect']],
    };
  }
  if (b.hidden) return { hint: 'This bundle is hidden. Show it from Layers to edit it on the canvas.', keys: [['Esc', 'deselect']] };
  return {
    hint: isAimed(b, design)
      ? 'Widths follow the vanishing point: drag the crosshair, or move turns toward or away from it.'
      : 'Drag the bundle to move it, or a handle to move a turn.',
    keys: [['Double-click', 'add a turn'], ['←↑→↓', 'nudge (Shift ×10)'], ['Esc', 'deselect']],
  };
}

const TOOL_NAMES = { select: 'Select', point: 'Point', pen: 'Pen', mandrel: 'Mandrel', hand: 'Hand' };

function renderStatus(design, ui, b) {
  const { hint, keys } = statusFor(design, ui, b);
  const mode = $('status-mode');
  mode.textContent = TOOL_NAMES[ui.tool] || 'Select';
  mode.className = `status-mode ${ui.tool}`;
  $('status-hint').textContent = hint;
  const el = $('status-keys');
  el.replaceChildren(...keys.map(([k, t]) => {
    const span = document.createElement('span');
    const kbd = document.createElement('kbd');
    kbd.textContent = k;
    span.append(kbd, t);
    return span;
  }));
}

/** The mandrel a dragged turn would wrap round if dropped now: one whose circle contains it. */
function dropTarget() {
  if (drag?.mode !== 'point' || !drag.moved) return null;
  const b = store.selectedBundle();
  const p = b?.points[drag.index];
  if (!p || p.wrap || drag.index === 0 || drag.index === b.points.length - 1) return null;
  const slack = 4 * unitsPerPixel();
  let best = null;
  for (const m of store.getDesign().mandrels) {
    const gap = dist(p, m) - (m.d / 2 + slack);
    if (gap <= 0 && (!best || dist(p, m) < dist(p, best))) best = m;
  }
  return best;
}

/** Mandrel outlines, drawn beneath the bundles' hit areas. */
function mandrelsUnder(design, ui, upp) {
  const target = dropTarget();
  let html = '';
  for (const m of design.mandrels) {
    const cls = `mandrel${m.id === ui.mandrelId ? ' selected' : ''}${m === target ? ' target' : ''}`;
    const r = Math.max(m.d / 2, 2 * upp);
    const arm = 6 * upp;
    html += `<g class="${cls}" stroke-width="${fmt(1.5 * upp)}">` +
      `<circle cx="${fmt(m.x)}" cy="${fmt(m.y)}" r="${fmt(r)}" stroke-dasharray="${fmt(5 * upp)} ${fmt(4 * upp)}"/>` +
      `<path d="M${fmt(m.x - arm)} ${fmt(m.y)}H${fmt(m.x + arm)}M${fmt(m.x)} ${fmt(m.y - arm)}V${fmt(m.y + arm)}"/>` +
      `</g>`;
  }
  return html;
}

/** Where a selected mandrel's resize handle sits: on its rim, up and to the right. */
const rimHandle = (m, upp) => {
  const r = Math.max(m.d / 2, 6 * upp);
  return { x: m.x + r * Math.SQRT1_2, y: m.y - r * Math.SQRT1_2 };
};

/** Mandrel grab areas (inside the rim, so bundles wrapped round it stay clickable) and handles. */
function mandrelsOver(design, ui, upp) {
  let html = '';
  for (const m of design.mandrels) {
    const title = `<title>Mandrel ⌀${Math.round(m.d)} at (${Math.round(m.x)}, ${Math.round(m.y)}). Drag to move it.</title>`;
    const band = 8 * upp;
    const r = m.d / 2 - band / 2;
    if (r > band) {
      html += `<circle class="mandrel-grab" data-mandrel="${m.id}" cx="${fmt(m.x)}" cy="${fmt(m.y)}" r="${fmt(r)}" stroke-width="${fmt(band)}">${title}</circle>`;
    }
    html += `<circle class="mandrel-center${m.id === ui.mandrelId ? ' active' : ''}" data-mandrel="${m.id}" cx="${fmt(m.x)}" cy="${fmt(m.y)}" r="${fmt(5 * upp)}" stroke-width="${fmt(1.5 * upp)}">${title}</circle>`;
    if (m.id === ui.mandrelId) {
      const h = rimHandle(m, upp);
      const s = 5 * upp;
      html += `<rect class="mandrel-size" data-msize="${m.id}" x="${fmt(h.x - s)}" y="${fmt(h.y - s)}" width="${fmt(2 * s)}" height="${fmt(2 * s)}" stroke-width="${fmt(1.5 * upp)}"><title>Drag to resize (Shift: 10px steps)</title></rect>`;
      html += `<text class="mandrel-label" x="${fmt(h.x + 9 * upp)}" y="${fmt(h.y - 6 * upp)}" font-size="${fmt(12 * upp)}">⌀${Math.round(m.d)}</text>`;
    }
  }
  return html;
}

/**
 * The shared vanishing point, while some bundle is aimed at it. When it lies outside the stage it is
 * pinned to the stage's edge (hollow) so it can still be grabbed and dragged back into view.
 */
function vanishingPointMarker(design, upp, ui) {
  const { vp } = design;
  if (!vp || !(ui.vpSelected || design.bundles.some((b) => isAimed(b, design)))) return '';
  const pad = viewPad(design);
  const inset = 12 * upp;
  const c = {
    x: Math.min(design.canvas.width + pad - inset, Math.max(-pad + inset, vp.x)),
    y: Math.min(design.canvas.height + pad - inset, Math.max(-pad + inset, vp.y)),
  };
  const off = c.x !== vp.x || c.y !== vp.y;
  const r = 9 * upp;
  const arm = 14 * upp;
  return `<g class="vp${off ? ' off' : ''}${ui.vpSelected ? ' selected' : ''}" data-vp="1" stroke-width="${fmt(1.5 * upp)}">` +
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
  const mhandle = e.target.closest('[data-mandrel]');
  const msize = e.target.closest('[data-msize]');
  const ui = store.getUI();

  if (ui.tool === 'pen') {
    penDown(e, p);
  } else if (ui.tool === 'hand') {
    // Hand: a drag anywhere moves the whole design. The selection stays as it is.
    startDrag(e, null, false, 'pan');
    const d = store.getDesign();
    drag.origin = p;
    drag.applied = { x: 0, y: 0 };
    drag.anchor = d.bundles[0]?.points[0] ?? d.mandrels[0] ?? null;
    stage.classList.add('panning');
  } else if (ui.tool === 'mandrel') {
    const c = e.altKey ? { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID } : { x: Math.round(p.x), y: Math.round(p.y) };
    const m = { id: uid(), x: c.x, y: c.y, d: lastDiameter };
    store.update((d) => { d.mandrels.push(m); });
    store.setUI({ mandrelId: m.id, pointIndex: null });
    startDrag(e, null, true, 'mandrel-new');
    drag.mandrelId = m.id;
  } else if (msize) {
    startDrag(e, null, false, 'mandrel-size');
    drag.mandrelId = msize.dataset.msize;
  } else if (mhandle) {
    const m = store.getDesign().mandrels.find((x) => x.id === mhandle.dataset.mandrel);
    store.setUI({ mandrelId: m.id, pointIndex: null });
    startDrag(e, null, false, 'mandrel-move');
    Object.assign(drag, { mandrelId: m.id, grab: sub(m, p) });
  } else if (handle && store.selectedBundle()?.points[Number(handle.dataset.index)]?.wrap) {
    // Dragging a wrapped turn moves its mandrel; the bend follows.
    const index = Number(handle.dataset.index);
    const w = store.selectedBundle().points[index].wrap;
    const m = store.getDesign().mandrels.find((x) => x.id === w.m);
    store.setUI({ pointIndex: index, mandrelId: null });
    startDrag(e, index, false, 'mandrel-move');
    Object.assign(drag, { mandrelId: m.id, grab: sub(m, p) });
  } else if (e.target.closest('[data-vp]')) {
    startDrag(e, null, false, 'vp');
  } else if (whandle) {
    const index = Number(whandle.dataset.windex);
    store.setUI({ pointIndex: index, mandrelId: null });
    startDrag(e, index, false, 'width');
  } else if (handle) {
    const index = Number(handle.dataset.index);
    store.setUI({ pointIndex: index, mandrelId: null });
    startDrag(e, index, false);
  } else if (hit) {
    const id = hit.dataset.hit;
    const now = performance.now();
    const double = lastPress && lastPress.id === id && id === ui.bundleId &&
      now - lastPress.t < DOUBLE_CLICK_MS &&
      Math.hypot(e.clientX - lastPress.x, e.clientY - lastPress.y) < DOUBLE_CLICK_PX;
    lastPress = double ? null : { id, t: now, x: e.clientX, y: e.clientY };
    if (ui.tool === 'point' || double) {
      // Point: every click adds a turn. Select: a double-click on the selected bundle does.
      if (id !== ui.bundleId) store.setUI({ bundleId: id, pointIndex: null, mandrelId: null });
      addTurnAt(e, id, p);
    } else {
      // Select: pick the bundle, and a drag moves the whole of it.
      if (id !== ui.bundleId || ui.pointIndex != null || ui.mandrelId != null) {
        store.setUI({ bundleId: id, pointIndex: null, mandrelId: null });
      }
      startDrag(e, null, false, 'bundle');
      drag.last = p;
      drag.bundleId = id;
    }
  } else if (ui.mandrelId != null) {
    store.setUI({ mandrelId: null });
  } else if (ui.vpSelected) {
    store.setUI({ vpSelected: false });
  } else if (ui.pointIndex != null) {
    store.setUI({ pointIndex: null });
  } else {
    store.setUI({ bundleId: null, pointIndex: null });
  }
}

/** The style for a bundle drawn with Pen: the Randomize settings, without perspective. */
function penStyle() {
  const d = store.getDesign();
  const nb = newBundleSource ? newBundleSource() : { lineCount: 4, strokeWidth: 24, spacing: 8, knockout: true, points: [] };
  for (const k of ['perspective', 'taper', 'aimVP', 'vpK']) delete nb[k];
  const corner = nb.points[1]?.corner ?? { type: 'round', radius: Math.round(nb.strokeWidth * 1.5) };
  // Sanitizing fills in every field a bundle needs, so the preview draws like the real thing.
  const [style] = sanitizeDesign({ canvas: d.canvas, bundles: [{ ...nb, points: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }] }).bundles;
  return { style, corner };
}

/** A bundle through `points` in the style of Pen draft `draft`. */
function penBundleThrough(draft, points) {
  return {
    ...draft.style,
    points: points.map((q) => ({ x: q.x, y: q.y, corner: { ...draft.corner }, scale: 1 })),
  };
}

/** The bundle in progress as it would be with a click at the pointer, or null while it has under two points. */
function penBundle() {
  if (!pen || store.getUI().tool !== 'pen') return null;
  const pts = [...pen.points];
  const last = pts[pts.length - 1];
  if (pen.cursor && last && dist(pen.cursor, last) > 0.5) pts.push(pen.cursor);
  return pts.length >= 2 ? penBundleThrough(pen, pts) : null;
}

/** Where a Pen click at `p` puts its point: Shift snaps to 45° from the last point, Alt to the grid. */
function penSnap(p, e) {
  const points = pen?.points ?? [];
  const q = snap({ points }, points.length, p, e);
  return { x: Math.round(q.x), y: Math.round(q.y) };
}

/** Pen: start a bundle, add a point to it, or finish it (a click on its last point, or a double-click). */
function penDown(e, p) {
  e.preventDefault();
  if (!pen) {
    pen = { ...penStyle(), points: [penSnap(p, e)], cursor: null };
    store.setUI({ bundleId: null, pointIndex: null, mandrelId: null });
    renderStage();
    return;
  }
  const last = pen.points[pen.points.length - 1];
  if (dist(p, last) / unitsPerPixel() < PEN_FINISH_PX) {
    finishPen();
    return;
  }
  const q = penSnap(p, e);
  const next = [...pen.points, q];
  if (next.length >= 3 && blocked(penBundleThrough(pen, next))) {
    warnBlocked();
    return;
  }
  pen.points = next;
  pen.cursor = q;
  renderStage();
}

/** Add the bundle in progress to the design (one undo step) and select it. Under two points, drop it. */
function commitPen() {
  const draft = pen;
  pen = null;
  if (!draft || draft.points.length < 2) {
    renderStage();
    return false;
  }
  const nb = penBundleThrough(draft, draft.points);
  store.update((d) => { d.bundles.push(nb); });
  store.setUI({ bundleId: nb.id, pointIndex: null, mandrelId: null });
  return true;
}

/** Finish the bundle in progress and go back to Select, to edit it. */
function finishPen() {
  if (commitPen()) setTool('select');
}

function cancelPen() {
  pen = null;
  renderStage();
}

/** Take back the last point placed; the bundle in progress goes once none are left. */
function undoPenPoint() {
  pen.points.pop();
  if (!pen.points.length) cancelPen();
  else renderStage();
}

/** The Pen tool's guides: the path so far, a dashed line to the pointer, and its points. */
function penOverlay(upp) {
  if (!pen || store.getUI().tool !== 'pen') return '';
  const pts = pen.points;
  const sw = fmt(1.5 * upp);
  let html = '';
  if (pts.length > 1) {
    html += `<polyline class="pen-path" points="${pts.map((q) => `${fmt(q.x)},${fmt(q.y)}`).join(' ')}" stroke-width="${sw}"/>`;
  }
  const last = pts[pts.length - 1];
  if (pen.cursor && dist(pen.cursor, last) > 0.5) {
    html += `<line class="pen-next" x1="${fmt(last.x)}" y1="${fmt(last.y)}" x2="${fmt(pen.cursor.x)}" y2="${fmt(pen.cursor.y)}" stroke-width="${sw}" stroke-dasharray="${fmt(6 * upp)} ${fmt(4 * upp)}"/>`;
  }
  pts.forEach((q, i) => {
    const isLast = i === pts.length - 1;
    html += `<circle class="pen-point${isLast ? ' last' : ''}" cx="${fmt(q.x)}" cy="${fmt(q.y)}" r="${fmt((isLast ? 6 : 5) * upp)}" stroke-width="${fmt(2 * upp)}"/>`;
  });
  return html;
}

/** Add a turn to bundle `id` at the spot on it nearest `p`, and start dragging it (to bend straight away). */
function addTurnAt(e, id, p) {
  const b = store.getDesign().bundles.find((x) => x.id === id);
  const near = nearestPointOnPolyline(b.points, p);
  const index = near.index + 1;
  const [p0, p1] = [b.points[near.index], b.points[index]];
  if (p0.wrap && p1.wrap && p0.wrap.m === p1.wrap.m) {
    // Inside a wrap: select it rather than add a turn to it.
    store.setUI({ pointIndex: near.index, mandrelId: null });
    return;
  }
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
  store.setUI({ pointIndex: index, mandrelId: null });
  startDrag(e, index, true);
}

/**
 * Hand tool: move every bundle as one, with the mandrels and the vanishing point, so wraps and
 * aimed widths stay as they were. Shift keeps to horizontal or vertical; Alt snaps the first
 * bundle's first point (or the first mandrel) to the grid.
 */
function dragAll(e) {
  let total = sub(toSVG(e), drag.origin);
  if (e.shiftKey) total = Math.abs(total.x) >= Math.abs(total.y) ? { x: total.x, y: 0 } : { x: 0, y: total.y };
  if (e.altKey && drag.anchor) {
    const q = add(drag.anchor, total);
    total = sub({ x: Math.round(q.x / GRID) * GRID, y: Math.round(q.y / GRID) * GRID }, drag.anchor);
  }
  const dx = Math.round((total.x - drag.applied.x) * 10) / 10;
  const dy = Math.round((total.y - drag.applied.y) * 10) / 10;
  if (!dx && !dy) return;
  const first = !drag.moved;
  drag.moved = true;
  drag.applied = add(drag.applied, { x: dx, y: dy });
  store.update((d) => {
    for (const b of d.bundles) for (const q of b.points) { q.x += dx; q.y += dy; }
    for (const m of d.mandrels) { m.x += dx; m.y += dy; }
    if (d.vp) d.vp = { x: d.vp.x + dx, y: d.vp.y + dy };
  }, { history: first, key: drag.key });
  // A Pen bundle in progress (Space-panning mid-draw) comes along too.
  if (pen) for (const q of pen.points) { q.x += dx; q.y += dy; }
}

/** Select tool: drag the whole bundle. Its mandrels come along, as with the arrow keys. */
function dragBundle(e) {
  const p = toSVG(e);
  let delta = sub(p, drag.last);
  if (e.altKey) {
    // Snap the bundle's first point to the grid.
    const b = store.getDesign().bundles.find((x) => x.id === drag.bundleId);
    if (!b) return;
    const q = add(b.points[0], delta);
    delta = sub({ x: Math.round(q.x / GRID) * GRID, y: Math.round(q.y / GRID) * GRID }, b.points[0]);
  }
  const dx = Math.round(delta.x * 10) / 10;
  const dy = Math.round(delta.y * 10) / 10;
  if (!dx && !dy) return;
  const first = !drag.moved;
  drag.moved = true;
  drag.last = add(drag.last, { x: dx, y: dy });
  store.update((d) => {
    const bb = d.bundles.find((x) => x.id === drag.bundleId);
    for (const q of bb.points) { q.x += dx; q.y += dy; }
    carryMandrels(d, bb, (c) => ({ x: c.x + dx, y: c.y + dy }));
  }, { history: first, key: drag.key });
}

const FOLD_MESSAGE = 'That would fold the lines over themselves';
const WRAP_MESSAGE = 'That would pull a wrap off its mandrel: the points either side of a wrap must stay outside the circle it follows';
const lastWarning = {};

function warnOnce(msg) {
  const now = Date.now();
  if (now - (lastWarning[msg] || 0) < 3000) return;
  lastWarning[msg] = now;
  toast(msg, 'error');
}

/** Tell the user an edit was blocked to stop the bundle folding (at most every few seconds). */
export const warnFold = () => warnOnce(FOLD_MESSAGE);

/** Tell the user an edit was blocked because a wrap could no longer reach its mandrel. */
export const warnWrap = () => warnOnce(WRAP_MESSAGE);

/**
 * The farthest position from `from` toward `to` where moving point `index` keeps bundle `b`
 * from folding. Returns `to` when it's fine, or when the bundle already folded at `from`.
 */
function unfoldedPosition(b, index, from, to) {
  const at = (q) => blocked({ ...b, points: b.points.map((p, i) => (i === index ? { ...p, ...q } : p)) });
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
    return blocked(c);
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
  if (s !== want) warnBlocked();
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
  if (!drag && pen && store.getUI().tool === 'pen') {
    // Show where the next point would go.
    pen.cursor = penSnap(toSVG(e), e);
    renderStage();
    return;
  }
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
  if (drag.mode === 'vp') {
    dragVanishingPoint(e);
    return;
  }
  if (drag.mode.startsWith('mandrel')) {
    dragMandrel(e);
    return;
  }
  if (drag.mode === 'bundle') {
    dragBundle(e);
    return;
  }
  if (drag.mode === 'pan') {
    dragAll(e);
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
  if (q !== want) warnBlocked();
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

/**
 * Mandrel drags: draw a new one (its size follows the pointer), resize from the rim handle, or move
 * it. Moves that would fold a wrapped bundle, or pull a wrap off, are refused.
 */
function dragMandrel(e) {
  const design = store.getDesign();
  const m = design.mandrels.find((x) => x.id === drag.mandrelId);
  if (!m) return;
  const p = toSVG(e);
  const first = !drag.moved;
  let patch;
  if (drag.mode === 'mandrel-move') {
    let c = add(p, drag.grab);
    if (e.altKey) c = { x: Math.round(c.x / GRID) * GRID, y: Math.round(c.y / GRID) * GRID };
    patch = { x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10 };
    if (patch.x === m.x && patch.y === m.y) return;
  } else {
    let dia = 2 * dist(p, m);
    dia = e.shiftKey ? Math.round(dia / 10) * 10 : Math.round(dia);
    patch = { d: Math.min(MAX_DIAMETER, Math.max(0, dia)) };
    if (patch.d === m.d) return;
  }
  let folded = false;
  const fold = noNewFoldAll(design);
  const ok = store.update(
    (d) => Object.assign(d.mandrels.find((x) => x.id === m.id), patch),
    {
      history: first && !drag.historyDone,
      key: drag.key,
      validate: (d) => { const v = fold(d); folded = !v; return v; },
    },
  );
  if (!ok && folded) warnFold();
  if (ok) {
    drag.moved = true;
    if (patch.d != null) rememberDiameter(patch.d);
  }
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
  const target = dropTarget();
  const done = drag;
  drag = null;
  stage.classList.remove('panning');
  if (springRelease) endSpring();
  if (done.mode === 'mandrel-new') {
    store.setUI({ tool: 'select' });
  } else if (done.mode === 'vp' && !done.moved) {
    // A click (not a drag) on the crosshair selects the vanishing point.
    store.setUI({ vpSelected: true, mandrelId: null, pointIndex: null });
  } else if (target) {
    // Merged into the drag's undo step.
    wrapPoint(store.getUI().bundleId, done.index, target.id, { history: false, key: done.key });
  } else {
    renderOverlay();
  }
}

/**
 * Wrap turn `index` of bundle `bundleId` round mandrel `mandrelId`. Returns whether it worked;
 * if not, the user has been told why.
 */
export function wrapPoint(bundleId, index, mandrelId, opts = {}) {
  let folded = false;
  const fold = noNewFold(store.getDesign(), bundleId);
  const ok = store.update(
    (d) => tagWrap(d.bundles.find((x) => x.id === bundleId), index, d.mandrels.find((x) => x.id === mandrelId)),
    { ...opts, validate: (d) => { const v = fold(d); folded = !v; return v; } },
  );
  if (!ok && folded) warnFold();
  if (ok) store.setUI({ bundleId, pointIndex: index, mandrelId: null });
  return ok;
}

/** Wrap the selected bundle round mandrel `mandrelId`, at the turn or spot on it nearest the mandrel. */
export function wrapSelectedBundle(mandrelId) {
  const b = store.selectedBundle();
  const m = store.getDesign().mandrels.find((x) => x.id === mandrelId);
  if (!b || !m) return false;
  const site = wrapSiteFor(b, m, nearestPointOnPolyline);
  if (!site) {
    toast('Put the mandrel beside the middle of the bundle, not past its ends or on a part that’s already wrapped', 'error');
    return false;
  }
  let folded = false;
  const fold = noNewFold(store.getDesign(), b.id);
  const ok = store.update((d) => {
    const bb = d.bundles.find((x) => x.id === b.id);
    if (site.insert) {
      const s0 = pointScale(bb.points[site.index - 1]);
      const s1 = pointScale(bb.points[site.index]);
      bb.points.splice(site.index, 0, {
        x: site.insert.point.x,
        y: site.insert.point.y,
        corner: { type: 'round', radius: 0 },
        scale: Math.round((s0 + (s1 - s0) * site.insert.t) * 100) / 100,
      });
    }
    tagWrap(bb, site.index, d.mandrels.find((x) => x.id === m.id));
  }, { validate: (d) => { const v = fold(d); folded = !v; return v; } });
  if (!ok && folded) warnFold();
  if (ok) store.setUI({ pointIndex: site.index, mandrelId: null });
  return ok;
}

/** The mandrel nearest point `p` (by distance from its rim), or null when there are none. */
export function nearestMandrel(p) {
  let best = null;
  let bestGap = Infinity;
  for (const m of store.getDesign().mandrels) {
    const gap = Math.abs(dist(p, m) - m.d / 2);
    if (gap < bestGap) { best = m; bestGap = gap; }
  }
  return best;
}

export function deleteSelectedMandrel() {
  const m = store.selectedMandrel();
  if (!m) return false;
  // Bundles wrapped round it let go and keep their shape.
  store.update((d) => {
    d.mandrels = d.mandrels.filter((x) => x.id !== m.id);
    for (const b of d.bundles) for (const p of b.points) if (p.wrap?.m === m.id) delete p.wrap;
  });
  store.setUI({ mandrelId: null });
  return true;
}

export function setMandrelTool(on) {
  setTool(on ? 'mandrel' : 'select');
}

export function deleteSelectedPoint() {
  const b = store.selectedBundle();
  const { pointIndex } = store.getUI();
  if (!b || pointIndex == null) return false;
  if (pointIndex === 0 || pointIndex === b.points.length - 1 || b.points.length <= 2) return false;
  // Deleting a wrapped turn removes the whole wrap.
  const [first, last] = wrapRun(b.points, pointIndex) || [pointIndex, pointIndex];
  let folded = false;
  const fold = noNewFold(store.getDesign(), b.id);
  const ok = store.update(
    (d) => d.bundles.find((x) => x.id === b.id).points.splice(first, last - first + 1),
    { validate: (d) => { const v = fold(d); folded = !v; return v; } },
  );
  if (!ok) { if (folded) warnFold(); return false; }
  store.setUI({ pointIndex: null });
  return true;
}

/** Space held: the Hand tool, until it's let go. Not while a control has focus, so Space still presses buttons. */
const SPACE_IGNORES = 'button, a, summary, input, select, textarea, [contenteditable], [role="menuitem"], [role="option"], [tabindex]:not(#stage)';

function spaceIsOurs(e) {
  const t = e.target;
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return false;
  return !(t instanceof Element && t.closest(SPACE_IGNORES));
}

function startSpring() {
  const { tool } = store.getUI();
  if (tool === 'hand' || drag) return;
  springFrom = tool;
  springRelease = false;
  // Straight to the store, not setTool, so a Pen bundle in progress isn't finished.
  store.setUI({ tool: 'hand' });
}

function endSpring() {
  if (!springFrom) return;
  if (drag?.mode === 'pan') { springRelease = true; return; }
  const back = springFrom;
  springFrom = null;
  springRelease = false;
  store.setUI({ tool: back });
}

function onKeyUp(e) {
  if (e.key === ' ' && springFrom) {
    e.preventDefault();
    endSpring();
  }
}

function onKeyDown(e) {
  if (e.key === ' ' && (springFrom || spaceIsOurs(e))) {
    e.preventDefault();
    if (!e.repeat) startSpring();
    return;
  }

  const t = e.target;
  const typing = t instanceof HTMLElement && (t.matches('input, select, textarea') || t.isContentEditable);
  const mod = e.metaKey || e.ctrlKey;

  if (pen && store.getUI().tool === 'pen' && !typing && !document.querySelector('dialog[open]')) {
    // While drawing with Pen, these keys act on the bundle in progress.
    const undoKey = mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z');
    const handled = undoKey || (!mod && ['Enter', 'Escape', 'Backspace', 'Delete'].includes(e.key));
    if (handled) {
      e.preventDefault();
      if (e.key === 'Enter') finishPen();
      else if (e.key === 'Escape') cancelPen();
      else undoPenPoint();
      return;
    }
  }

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
  // Open dialogs and menus handle their own keys.
  if (typing || mod || document.querySelector('dialog[open]') || e.defaultPrevented) return;
  if (t instanceof HTMLElement && t.closest('[role="menu"]')) return;

  const ui = store.getUI();
  const b = store.selectedBundle();
  const m = store.selectedMandrel();
  const wrappedPoint = b && ui.pointIndex != null ? b.points[ui.pointIndex]?.wrap : null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (e.key === 'Escape') {
    if (ui.tool !== 'select') setTool('select');
    else if (m) store.setUI({ mandrelId: null });
    else if (ui.vpSelected) store.setUI({ vpSelected: false });
    else store.setUI(ui.pointIndex != null ? { pointIndex: null } : { bundleId: null });
  } else if (key === 'v' && !e.altKey) {
    setTool('select');
  } else if (key === 'p' && !e.altKey) {
    setTool('pen');
  } else if (key === 'a' && !e.altKey) {
    setTool('point');
  } else if (key === 'h' && !e.altKey) {
    setTool('hand');
  } else if (key === 'm' && !e.altKey) {
    setMandrelTool(ui.tool !== 'mandrel');
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && m) {
    e.preventDefault();
    deleteSelectedMandrel();
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && ui.pointIndex != null) {
    e.preventDefault();
    deleteSelectedPoint();
  } else if ((m || wrappedPoint) && e.key.startsWith('Arrow')) {
    // Nudge the selected mandrel (or the one under the selected wrapped turn).
    e.preventDefault();
    const id = m ? m.id : wrappedPoint.m;
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    let folded = false;
    const fold = noNewFoldAll(store.getDesign());
    const ok = store.update(
      (d) => { const mm = d.mandrels.find((x) => x.id === id); mm.x += dx; mm.y += dy; },
      { key: `nudge-m-${id}`, validate: (d) => { const v = fold(d); folded = !v; return v; } },
    );
    if (!ok && folded) warnFold();
  } else if (b && e.key.startsWith('Arrow')) {
    // Nudge the selected point, or the whole bundle when no point is selected.
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    const single = ui.pointIndex != null;
    let folded = false;
    const fold = single ? noNewFold(store.getDesign(), b.id) : () => true;
    const ok = store.update(
      (d) => {
        const bb = d.bundles.find((x) => x.id === b.id);
        const pts = bb.points;
        for (const pt of single ? [pts[ui.pointIndex]] : pts) {
          pt.x += dx;
          pt.y += dy;
        }
        if (!single) carryMandrels(d, bb, (c) => ({ x: c.x + dx, y: c.y + dy }));
      },
      { key: single ? `nudge-${b.id}-${ui.pointIndex}` : `nudge-${b.id}`, validate: (d) => { const v = fold(d); folded = !v; return v; } },
    );
    if (!ok && folded) warnFold();
  }
}

export function initEditor() {
  stage = $('stage');
  artDefs = $('art-defs');
  ghost = $('ghost');
  art = $('art');
  overlay = $('overlay');
  rail = document.querySelector('.rail');
  rail.addEventListener('click', (e) => {
    const action = e.target.closest('button[data-action]');
    if (action) transformBundle(action.dataset.action);
    const tool = e.target.closest('button[data-tool]');
    if (tool) setTool(tool.dataset.tool);
    // A mouse click shouldn't leave focus on the button, or Space would press it instead of holding the Hand.
    if ((tool || action) && e.detail > 0) e.target.closest('button').blur();
  });
  store.setWrapErrorHandler(warnWrap);
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('pointerleave', () => {
    if (pen?.cursor) { pen.cursor = null; renderStage(); }
  });
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  // Space let go in another window never arrives here: drop the Hand when focus leaves.
  window.addEventListener('blur', () => { springRelease = false; endSpring(); });
  new ResizeObserver(() => renderOverlay()).observe(stage);
  store.subscribe(({ designChanged }) => (designChanged ? renderStage() : renderOverlay()));
}
