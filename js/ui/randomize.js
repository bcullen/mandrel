// The randomize settings pane: the sliders button beside Randomize all opens it. Its groups set the
// ranges and chances Randomize all uses (and the inspector's Randomize bundle and Add bundle, apart
// from the bundle count). Settings are kept in this browser.
import { RANDOM_DEFAULTS, RANDOM_LIMITS, sanitizeRandomSettings } from '../random.js';
import * as storage from '../storage.js';
import { $ } from './common.js';
import { allPalettes } from './colors.js';

let settings = storage.loadRandomSettings();

/** The current randomize settings and the palettes they may draw from, for random.js. */
export const randomOptions = () => ({ s: settings, palettes: allPalettes() });

const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

// The pane's groups. A control is [kind, key, label, extra]: range (a min–max pair), pct (one
// percentage), choice (segmented buttons: [value, label] pairs), check, or palette (a select).
const GROUPS = [
  ['Bundles', [
    ['range', 'bundles', 'Bundles', { title: 'How many bundles Randomize all makes; fewer are likelier' }],
    ['range', 'turns', 'Turns'],
    ['pct', 'angle45', '45° turns', { title: 'Share of turns that are 45° instead of 90°' }],
    ['pct', 'angled', 'Sharp corners', { title: 'Share of corners that are angled instead of rounded' }],
    ['range', 'radius', 'Corner radius', { unit: '× stroke' }],
    ['check', 'knockout', 'Knock out overlapping bundles', { title: 'When there is more than one bundle, each covers the ones beneath with a background-colored band' }],
  ]],
  ['Lines', [
    ['range', 'lines', 'Lines'],
    ['range', 'stroke', 'Stroke width', { unit: '% of canvas', title: 'Stroke width as a share of the canvas’s shorter side' }],
    ['range', 'spacing', 'Spacing', { unit: '% of stroke' }],
    ['choice', 'cap', 'Line ends', { options: [['butt', 'Square'], ['round', 'Round'], ['mixed', 'Either']] }],
  ]],
  ['Colors', [
    ['palette', 'palette', 'Palette'],
    ['check', 'samePalette', 'One palette for every bundle'],
    ['check', 'paletteBg', 'Use the palette’s background', { title: 'Otherwise the current background is kept' }],
  ]],
  ['Perspective', [
    ['pct', 'perspective', 'Bundles with perspective'],
    ['choice', 'taper', 'Taper', { options: [['linear', 'Linear'], ['smooth', 'Smooth'], ['mixed', 'Either']] }],
    ['choice', 'aim', 'Widths', { options: [['widths', 'Random'], ['vp', 'Vanishing pt'], ['mixed', 'Either']], title: 'Random widths at each point, or aimed at a shared vanishing point' }],
    ['range', 'widths', 'Random widths', { unit: '%' }],
  ]],
];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function controlHTML([kind, key, label, extra = {}]) {
  const title = extra.title ? ` title="${esc(extra.title)}"` : '';
  const id = `rnd-${key}`;
  if (kind === 'range') {
    const [lo, hi, step] = RANDOM_LIMITS[key];
    const attrs = `type="number" min="${lo}" max="${hi}" step="${step}"`;
    return `<div class="rnd-range" data-key="${key}"${title}>
      <span class="label">${esc(label)}${extra.unit ? ` <span class="muted">${esc(extra.unit)}</span>` : ''}</span>
      <span class="row center tight-gap">
        <input ${attrs} class="num" data-end="0" aria-label="${esc(label)} minimum">
        <span class="muted" aria-hidden="true">–</span>
        <input ${attrs} class="num" data-end="1" aria-label="${esc(label)} maximum">
      </span>
    </div>`;
  }
  if (kind === 'pct') {
    return `<div class="slider" data-key="${key}"${title}>
      <label for="${id}">${esc(label)} <span class="muted">%</span></label>
      <input id="${id}-num" class="num" type="number" min="0" max="100" step="1" aria-label="${esc(label)} percent">
      <input id="${id}" type="range" min="0" max="100" step="1">
    </div>`;
  }
  if (kind === 'choice') {
    return `<div class="field"${title}>${esc(label)}
      <div class="segmented" role="radiogroup" aria-label="${esc(label)}" data-key="${key}">
        ${extra.options.map(([v, l]) => `<button type="button" role="radio" data-value="${v}">${esc(l)}</button>`).join('')}
      </div>
    </div>`;
  }
  if (kind === 'check') {
    return `<label class="check"${title}><input type="checkbox" data-key="${key}"> ${esc(label)}</label>`;
  }
  return `<label class="field">${esc(label)}<select id="${id}" data-key="${key}"></select></label>`;
}

function buildPane(pane) {
  pane.innerHTML = `<div class="rnd-head"><h2>Randomize settings</h2>
      <button type="button" class="mini" id="rnd-close" title="Close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg></button>
    </div>
    <div class="rnd-body">${GROUPS.map(([name, controls]) => `
      <details class="grp" id="rgrp-${name.toLowerCase()}" open>
        <summary>${CHEV}${esc(name)}</summary>
        <div class="grp-body">${controls.map(controlHTML).join('')}</div>
      </details>`).join('')}
    </div>
    <div class="rnd-foot">
      <button type="button" class="btn" id="rnd-reset" title="Put every randomize setting back to its default">Reset</button>
      <button type="button" class="btn primary" id="rnd-go">Randomize all</button>
    </div>`;
}

function syncPalettes() {
  const sel = $('rnd-palette');
  const names = allPalettes().map((p) => p.name);
  const sig = names.join('\n');
  if (sel.dataset.sig !== sig) {
    sel.dataset.sig = sig;
    sel.innerHTML = `<option value="">Any palette</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}`;
  }
  // A saved palette that has since been deleted reads as Any.
  sel.value = names.includes(settings.palette) ? settings.palette : '';
}

/** Show the settings in the pane's controls. */
function syncPane(pane) {
  for (const el of pane.querySelectorAll('.rnd-range')) {
    const v = settings[el.dataset.key];
    for (const input of el.querySelectorAll('input')) input.value = v[input.dataset.end];
  }
  for (const el of pane.querySelectorAll('.slider[data-key]')) {
    const v = settings[el.dataset.key];
    for (const input of el.querySelectorAll('input')) input.value = v;
  }
  for (const el of pane.querySelectorAll('.segmented[data-key]')) {
    for (const b of el.querySelectorAll('button')) b.setAttribute('aria-checked', String(b.dataset.value === settings[el.dataset.key]));
  }
  for (const el of pane.querySelectorAll('input[type="checkbox"][data-key]')) el.checked = settings[el.dataset.key];
  syncPalettes();
  // Perspective options only matter when some bundles get perspective; random widths only when used.
  const persp = settings.perspective > 0;
  for (const key of ['taper', 'aim']) pane.querySelector(`.segmented[data-key="${key}"]`).closest('.field').classList.toggle('off', !persp);
  pane.querySelector('.rnd-range[data-key="widths"]').classList.toggle('off', !persp || settings.aim === 'vp');
  pane.querySelector('.rnd-range[data-key="radius"]').classList.toggle('off', settings.angled >= 100);
}

function set(pane, patch) {
  settings = sanitizeRandomSettings({ ...settings, ...patch });
  storage.saveRandomSettings(settings);
  syncPane(pane);
}

function bindPane(pane) {
  pane.addEventListener('change', (e) => {
    const t = e.target;
    const range = t.closest('.rnd-range');
    if (range) {
      const key = range.dataset.key;
      const n = Number(t.value);
      if (t.value.trim() === '' || !Number.isFinite(n)) { syncPane(pane); return; }
      // Moving one end past the other drags the other along.
      const end = Number(t.dataset.end);
      const v = settings[key].slice();
      v[end] = n;
      if (v[0] > v[1]) v[1 - end] = n;
      set(pane, { [key]: v });
    } else if (t.matches('input[type="checkbox"][data-key]')) {
      set(pane, { [t.dataset.key]: t.checked });
    } else if (t.matches('select[data-key]')) {
      set(pane, { [t.dataset.key]: t.value });
    } else if (t.matches('.slider input[type="number"]')) {
      if (t.value.trim() === '') { syncPane(pane); return; }
      set(pane, { [t.closest('.slider').dataset.key]: Number(t.value) });
    }
  });
  pane.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('.slider input[type="range"]')) set(pane, { [t.closest('.slider').dataset.key]: Number(t.value) });
  });
  pane.addEventListener('click', (e) => {
    const b = e.target.closest('.segmented[data-key] button');
    if (b) set(pane, { [b.closest('.segmented').dataset.key]: b.dataset.value });
  });
  $('rnd-reset').addEventListener('click', () => set(pane, RANDOM_DEFAULTS));
  $('rnd-go').addEventListener('click', () => $('randomize-all').click());
}

export function initRandomizePane() {
  const btn = $('random-settings-btn');
  const pane = $('random-pane');
  buildPane(pane);
  bindPane(pane);

  const open = (show) => {
    if (show) syncPane(pane);
    pane.hidden = !show;
    btn.setAttribute('aria-expanded', String(show));
    btn.classList.toggle('on', show);
  };
  btn.addEventListener('click', () => open(pane.hidden));
  $('rnd-close').addEventListener('click', () => { open(false); btn.focus(); });
  pane.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    open(false);
    btn.focus();
  });
  // A click elsewhere closes it, except on Randomize all or its save dialog, so you can tweak a
  // setting, randomize, and tweak again.
  document.addEventListener('pointerdown', (e) => {
    if (pane.hidden) return;
    const t = e.target;
    if (pane.contains(t) || btn.contains(t) || $('randomize-all').contains(t) || t.closest?.('dialog')) return;
    open(false);
  });
}
