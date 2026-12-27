// The canvas: draws the design and the selected ribbon's handles, and turns pointer and keyboard
// input into edits. Each station has a round handle on either edge and a square one that moves both.
import * as store from './state.js';
import { renderRibbons } from './render.js';
import { bandPath } from './geometry.js';
import { middle, widthOf, flowAt, moveRibbon, moveStation, addStation, removeStation, flipRibbon, rotateRibbon } from './edit.js';
import { $ } from '../../tool-ui/js/dom.js';
import { toast } from '../../tool-ui/js/output.js';

const GRID = 20;
const SLOP = 3; // px the pointer can wander in a click
const ZOOMS = [1, 0.7, 0.45, 0.3, 0.18];

const TRANSFORMS = {
  'flip-h': (r) => flipRibbon(r, 'x'),
  'flip-v': (r) => flipRibbon(r, 'y'),
  'rotate-ccw': (r) => rotateRibbon(r, -15),
  'rotate-cw': (r) => rotateRibbon(r, 15),
};

let stage;
let zoom = 0; // index into ZOOMS
let drag = null;
let spaceHeld = false; // the Hand tool is on only while Space is held

const upp = () => 1 / (stage.getScreenCTM()?.a || 1); // canvas units per screen pixel
const toCanvas = (e) => new DOMPoint(e.clientX, e.clientY).matrixTransform(stage.getScreenCTM().inverse());

function drawArt() {
  const design = store.getDesign();
  const { width: W, height: H, background } = design.canvas;
  const pad = Math.min(W, H) * 0.14; // room for the handles where ribbons meet, just off the canvas
  const w = (W + 2 * pad) / ZOOMS[zoom];
  const h = (H + 2 * pad) / ZOOMS[zoom];
  stage.setAttribute('viewBox', `${(W - w) / 2} ${(H - h) / 2} ${w} ${h}`);
  for (const id of ['canvas-under', 'clip-rect', 'canvas-frame']) {
    $(id).setAttribute('width', W);
    $(id).setAttribute('height', H);
  }
  $('canvas-under').setAttribute('fill', background === 'transparent' ? 'url(#checker)' : background);
  $('art').innerHTML = renderRibbons(design);
}

/** Where station `i`'s square handle goes: its middle, or beside it when the edges are too close to fit it. */
function gripAt(stations, i, px) {
  const m = middle(stations[i]);
  if (widthOf(stations[i]) > 40 * px) return m;
  const flow = flowAt(stations, i);
  const away = i === stations.length - 1 ? -24 : 24;
  return { x: m.x + flow.x * away * px, y: m.y + flow.y * away * px };
}

function drawOverlay() {
  const r = store.selectedRibbon();
  const { stationIndex } = store.getUI();
  if (!r) { $('overlay').innerHTML = ''; return; }
  const px = upp();
  const outline = `<path class="ribbon-outline" d="${bandPath(r.stations, 0, 1)}" stroke-width="${1.5 * px}" stroke-dasharray="${6 * px} ${4 * px}"/>`;
  const stations = r.stations.map((s, i) => {
    const on = i === stationIndex ? ' active' : '';
    const g = gripAt(r.stations, i, px);
    const m = middle(s);
    const size = 5 * px;
    const dot = (p, edge) => `<circle class="handle${on}" data-station="${i}" data-part="${edge}" cx="${p.x}" cy="${p.y}" r="${6 * px}" stroke-width="${1.8 * px}"/>`;
    return `<path class="cross-line" d="M${s.a.x} ${s.a.y}L${s.b.x} ${s.b.y}M${m.x} ${m.y}L${g.x} ${g.y}" stroke-width="${1.2 * px}"/>`
      + `<rect class="handle grip-handle${on}" data-station="${i}" data-part="both" x="${g.x - size}" y="${g.y - size}" width="${2 * size}" height="${2 * size}" stroke-width="${1.8 * px}"/>`
      + dot(s.a, 'a') + dot(s.b, 'b');
  });
  $('overlay').innerHTML = outline + stations.join('');
}

function drawStatus() {
  const r = store.selectedRibbon();
  const { tool, stationIndex } = store.getUI();
  const [mode, hint, keys] = tool === 'hand'
    ? ['Hand', `Drag anywhere to move every ribbon as one.${spaceHeld ? ' Let go of Space to go back to Select.' : ''}`,
      [['Shift', 'horizontal or vertical'], ['Alt', 'grid'], ...(spaceHeld ? [] : [['V', 'Select tool']])]]
    : !r
      ? ['Canvas', 'Click a ribbon to select it.', [['⌘Z', 'undo'], ['?', 'shortcuts']]]
      : stationIndex == null
        ? ['Ribbon', 'Drag the handles to reshape it. Double-click to add a station.', [['←↑→↓', 'nudge'], ['⌫', 'delete ribbon'], ['Esc', 'deselect']]]
        : ['Station', 'Round handles move one edge, the square moves both.', [['←↑→↓', 'nudge'], ['⌫', 'delete station'], ['Esc', 'deselect']]];
  $('status-mode').textContent = mode;
  $('status-mode').classList.toggle('hand', tool === 'hand');
  $('status-hint').textContent = hint;
  $('status-keys').innerHTML = keys.map(([k, what]) => `<span><kbd>${k}</kbd>${what}</span>`).join('');
}

export function setZoom(i) {
  zoom = Math.max(0, Math.min(ZOOMS.length - 1, i));
  $('zoom-in').disabled = zoom === 0;
  $('zoom-out').disabled = zoom === ZOOMS.length - 1;
  drawArt();
  drawOverlay();
}

/** Change the selected ribbon as one undo step (or several quick ones, with `key`). */
export function editRibbon(fn, options) {
  const { ribbonId } = store.getUI();
  return !!store.selectedRibbon() && store.update((d) => fn(d.ribbons.find((r) => r.id === ribbonId), d), options);
}

export function deleteRibbon() {
  const { ribbonId } = store.getUI();
  store.update((d) => { d.ribbons = d.ribbons.filter((r) => r.id !== ribbonId); });
}

export function deleteStation() {
  const r = store.selectedRibbon();
  const { stationIndex } = store.getUI();
  if (!r || stationIndex == null) return;
  // Check first, so a refusal isn't an empty undo step.
  if (!removeStation(structuredClone(r), stationIndex)) { toast('A ribbon needs at least two stations', 'error'); return; }
  editRibbon((x) => removeStation(x, stationIndex));
  store.setUI({ stationIndex: null });
}

function setTool(tool) {
  spaceHeld = false;
  store.setUI({ tool });
}

/** Space let go: back to Select, once any drag that's under way has finished. */
function releaseSpace() {
  if (spaceHeld && !drag) setTool('select');
  else if (spaceHeld) drag.thenSelect = true;
}

const ribbonUnder = (el) => el.closest?.('#art [id^="ribbon-"]')?.id.slice('ribbon-'.length) ?? null;

function onPointerDown(e) {
  if (e.button !== 0 || drag) return;
  document.activeElement?.blur?.(); // finish typing in the sidebar
  const { station, part } = e.target.dataset;
  const hand = store.getUI().tool === 'hand';
  if (hand) {
    // A drag anywhere moves the whole design. The selection stays as it is.
    if (!store.getDesign().ribbons.length) return;
  } else if (part) {
    store.setUI({ stationIndex: Number(station) });
  } else {
    const id = ribbonUnder(e.target);
    if (id !== store.getUI().ribbonId || store.getUI().stationIndex != null) store.setUI({ ribbonId: id, stationIndex: null });
    if (!id) return;
  }
  drag = {
    pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false,
    ...(hand
      ? { part: 'all', ribbons: structuredClone(store.getDesign().ribbons) }
      : { part: part || 'ribbon', index: Number(station), stations: structuredClone(store.selectedRibbon().stations) }),
  };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
}

/** Shift keeps a move to 45° directions; Alt lands the point that's being dragged on the grid. */
function snapped(e, start, dx, dy) {
  if (e.shiftKey) {
    const l = Math.hypot(dx, dy);
    const a = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI) / 4;
    return [Math.cos(a) * l, Math.sin(a) * l];
  }
  if (e.altKey) {
    return [Math.round((start.x + dx) / GRID) * GRID - start.x, Math.round((start.y + dy) / GRID) * GRID - start.y];
  }
  return [dx, dy];
}

/** Hand tool: Shift keeps to horizontal or vertical; Alt lands the first ribbon's start on the grid. */
function dragAll(e, dx, dy) {
  if (e.shiftKey) [dx, dy] = Math.abs(dx) >= Math.abs(dy) ? [dx, 0] : [0, dy];
  else [dx, dy] = snapped(e, middle(drag.ribbons[0].stations[0]), dx, dy);
  store.update((d) => {
    for (const from of drag.ribbons) {
      const r = d.ribbons.find((x) => x.id === from.id);
      if (!r) continue;
      r.stations = structuredClone(from.stations); // from where the drag began, so rounding doesn't add up
      moveRibbon(r, dx, dy);
    }
  }, { history: !drag.moved });
  drag.moved = true;
}

function onPointerMove(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < SLOP) return;
  // Measured in pixels, so the canvas can change size mid-drag (when the status bar wraps).
  const px = upp();
  if (drag.part === 'all') { dragAll(e, (e.clientX - drag.x) * px, (e.clientY - drag.y) * px); return; }
  const { part, index, stations } = drag;
  const start = part === 'ribbon' ? middle(stations[0]) : part === 'both' ? middle(stations[index]) : stations[index][part];
  const [dx, dy] = snapped(e, start, (e.clientX - drag.x) * px, (e.clientY - drag.y) * px);
  editRibbon((r) => {
    r.stations = structuredClone(stations); // from where the drag began, so rounding doesn't add up
    if (part === 'ribbon') moveRibbon(r, dx, dy);
    else if (part === 'both') moveStation(r.stations[index], dx, dy);
    else r.stations[index][part] = { x: start.x + dx, y: start.y + dy };
  }, { history: !drag.moved });
  drag.moved = true;
}

function onPointerUp(e) {
  if (!drag || e.pointerId !== drag.pointer) return;
  const { thenSelect } = drag;
  drag = null;
  stage.classList.remove('dragging');
  if (thenSelect) releaseSpace();
}

function onDoubleClick(e) {
  const r = store.selectedRibbon();
  // The clicks were captured by the stage, so look up what's really there.
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (store.getUI().tool === 'hand' || !r || !el || el.dataset.part || ribbonUnder(el) !== r.id) return;
  const p = toCanvas(e);
  if (addStation(structuredClone(r), p) < 0) { toast('This ribbon has the most stations it can', 'error'); return; }
  let index;
  editRibbon((x) => { index = addStation(x, p); });
  store.setUI({ stationIndex: index });
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Controls that Space presses or types in, so holding it there isn't the Hand tool.
const SPACE_IGNORES = 'button, a, summary, input, select, textarea, [role="menuitem"], [role="option"], [tabindex]';

/** Hold Space for the Hand tool. Returns true when the key was ours. */
function onSpaceDown(e) {
  const busy = e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || e.target.closest?.(SPACE_IGNORES);
  if (!spaceHeld && busy) return false;
  if (drag) {
    delete drag.thenSelect; // held again before the drag finished
  } else if (!e.repeat && store.getUI().tool !== 'hand') {
    spaceHeld = true;
    store.setUI({ tool: 'hand' });
  }
  return true;
}

function onKeyUp(e) {
  if (e.key !== ' ' || !spaceHeld) return;
  e.preventDefault();
  releaseSpace();
}

function onKeyDown(e) {
  const t = e.target;
  if (e.key === ' ') {
    if (onSpaceDown(e)) e.preventDefault();
    return;
  }
  if (document.querySelector('dialog[open]') || drag) return;
  if (t instanceof HTMLElement && (t.matches('input, select, textarea') || t.closest('.menu'))) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const { tool, ribbonId, stationIndex } = store.getUI();
  if (e.key.toLowerCase() === 'v') setTool('select');
  else if (e.key.toLowerCase() === 'h') setTool('hand');
  else if (e.key === 'Escape' && tool === 'hand') setTool('select');
  else if (e.key === '-') setZoom(zoom + 1);
  else if (e.key === '=' || e.key === '+') setZoom(zoom - 1);
  else if (e.key === '0') setZoom(0);
  else if (!ribbonId) return;
  else if (ARROWS[e.key]) {
    const [dx, dy] = ARROWS[e.key].map((v) => v * (e.shiftKey ? 10 : 1));
    editRibbon((r) => {
      if (stationIndex == null) moveRibbon(r, dx, dy);
      else moveStation(r.stations[stationIndex], dx, dy);
    }, { key: `nudge-${ribbonId}-${stationIndex}` });
  } else if (e.key === 'Backspace' || e.key === 'Delete') {
    if (stationIndex == null) deleteRibbon();
    else deleteStation();
  } else if (e.key === 'Escape') {
    store.setUI(stationIndex == null ? { ribbonId: null } : { stationIndex: null });
  } else return;
  e.preventDefault();
}

export function initEditor() {
  stage = $('stage');
  stage.addEventListener('pointerdown', onPointerDown);
  stage.addEventListener('pointermove', onPointerMove);
  stage.addEventListener('pointerup', onPointerUp);
  stage.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('dblclick', onDoubleClick);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseSpace); // Space let go in another window never arrives here
  const tools = document.querySelectorAll('.rail [data-tool]');
  for (const btn of tools) btn.addEventListener('click', () => setTool(btn.dataset.tool));
  // A mouse click shouldn't leave focus on the button, or Space would press it instead of holding the Hand.
  document.querySelector('.rail').addEventListener('click', (e) => {
    if (e.detail > 0) e.target.closest('button')?.blur();
  });
  $('zoom-in').addEventListener('click', () => setZoom(zoom - 1));
  $('zoom-out').addEventListener('click', () => setZoom(zoom + 1));
  const transforms = document.querySelectorAll('.rail [data-action]');
  for (const btn of transforms) btn.addEventListener('click', () => editRibbon(TRANSFORMS[btn.dataset.action]));
  new ResizeObserver(() => { if (store.getDesign()) drawOverlay(); }).observe(stage); // handles keep their size
  store.subscribe(({ designChanged }) => {
    if (designChanged) drawArt();
    drawOverlay();
    drawStatus();
    const { tool } = store.getUI();
    stage.classList.toggle('tool-hand', tool === 'hand');
    for (const btn of tools) btn.setAttribute('aria-pressed', String(btn.dataset.tool === tool));
    for (const btn of transforms) btn.disabled = !store.selectedRibbon();
  });
}
