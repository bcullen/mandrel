// Helpers for controls: element lookup, syncing without fighting the control being used, sliders and
// color fields.
import { HEX } from './sanitize.js';

export { HEX };
export const $ = (id) => document.getElementById(id);
const focused = (el) => document.activeElement === el;

let forceSync = false;
let syncAll = () => {};

/** Register the function that re-syncs every control from the store. */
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

/** A segmented control's state: `on` gets aria-checked=true, the rest false. */
export function setChecked(buttons, on) {
  for (const btn of buttons) btn.setAttribute('aria-checked', String(btn === on));
}

/** Remember which inspector groups are open or closed between visits, under `key`. */
export function initGroups(key) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* defaults */ }
  for (const el of document.querySelectorAll('details.grp')) {
    if (el.id in saved) el.open = !!saved[el.id];
    el.addEventListener('toggle', () => {
      saved[el.id] = el.open;
      try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* not critical */ }
    });
  }
  document.body.getBoundingClientRect(); // settle the styles first, so only later changes ease
  document.documentElement.classList.add('ui-ready');
}
