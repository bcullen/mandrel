// Saved designs: the Designs menu (Save, Save as, Open), the Saved designs dialog, Randomize all
// and opening shared designs, which both offer to save first. The name of the design you're working
// on is shown in the top bar. Both apps' pages have the same markup for these.
import { toast } from './output.js';
import { $ } from './dom.js';
import { placeholderName } from './names.js';

// What the app passes to initDesigns: `prefix` (of its storage keys), `store`, `storage`,
// `renderSVG(design)`, `describe(design)` (its contents in a few words) and `randomize(design)`
// (a new random design to replace this one).
let app = null;
let currentName = null; // null until the design is saved
let placeholder = ''; // generated name shown, and suggested when saving, until then

/** A design as text to compare. Keys are sorted, because editing and reloading can order them differently. */
const asText = (design) => JSON.stringify(design, (_, v) => (
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
));

/** Set the saved name, or null for an unsaved design, which gets `suggested` or a new placeholder name. */
function setCurrentName(name, suggested = null) {
  currentName = name || null;
  placeholder = currentName ? '' : suggested || placeholderName(app.storage.presetNames());
  const el = $('design-name');
  el.textContent = currentName || placeholder;
  el.classList.toggle('unsaved', !currentName);
  try {
    for (const [key, value] of [['current', currentName], ['placeholder', placeholder]]) {
      if (value) localStorage.setItem(`${app.prefix}:${key}`, value);
      else localStorage.removeItem(`${app.prefix}:${key}`);
    }
  } catch { /* not critical */ }
}

// The design as last randomized or loaded (as text), so Randomize all can tell whether there is work to lose.
let pristine = null;

/** Record the current design as having no unsaved changes. */
export function markPristine() {
  pristine = asText(app.store.getDesign());
  app.storage.markPristine(app.store.getDesign());
}

/** True when the design differs from how it was last randomized or loaded, and from every saved design. */
function hasUnsavedChanges() {
  const cur = asText(app.store.getDesign());
  if (cur === pristine) return false;
  return !Object.values(app.storage.listPresets()).some((d) => asText(d) === cur);
}

/** Ask for a name in a small dialog. Resolves to the trimmed name, or null if cancelled. */
function askName({ title, value = '', ok = 'Save' }) {
  const dlg = $('name-dialog');
  const input = $('name-input');
  $('name-dialog-title').textContent = title;
  $('name-ok').textContent = ok;
  input.value = value;
  dlg.returnValue = '';
  dlg.showModal();
  input.focus();
  input.select();
  return new Promise((resolve) => {
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'ok' && input.value.trim() ? input.value.trim() : null);
    }, { once: true });
  });
}

/** Save the current design under `name` (asking before overwriting another). Returns true once saved. */
function saveAs(name) {
  if (!name) { toast('Enter a name first', 'error'); return false; }
  if (name !== currentName && app.storage.presetNames().includes(name) && !confirm(`Overwrite saved design “${name}”?`)) return false;
  if (!app.storage.savePreset(name, app.store.getDesign())) return false;
  setCurrentName(name);
  toast(`Saved “${name}”`);
  return true;
}

async function saveAsPrompt() {
  const name = await askName({ title: 'Save design as', value: currentName || placeholder });
  if (name) saveAs(name);
}

/** Save over the current design's name, or ask for one. */
export function saveDesign() {
  if (currentName) saveAs(currentName);
  else saveAsPrompt();
}

function thumbnail(design) {
  const img = document.createElement('img');
  img.alt = '';
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(app.renderSVG(design))}`;
  return img;
}

function renderDesignsList() {
  const list = $('designs-list');
  const names = app.storage.presetNames();
  if (!names.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No saved designs yet. Use Save in the design menu.';
    list.replaceChildren(li);
    return;
  }
  list.replaceChildren(...names.map((name) => {
    const d = app.storage.loadPreset(name);
    const li = document.createElement('li');
    if (name === currentName) li.className = 'current';
    const info = document.createElement('span');
    info.className = 'info';
    const strong = document.createElement('strong');
    strong.textContent = name;
    const meta = document.createElement('span');
    meta.className = 'muted small';
    meta.textContent = d ? `${app.describe(d)} · ${d.canvas.width} × ${d.canvas.height}` : 'Can’t be read';
    info.append(strong, meta);
    const open = button('Open', 'btn', () => openDesign(name));
    open.disabled = !d;
    const rename = iconButton('Rename', '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', () => renameDesign(name));
    const del = iconButton('Delete', '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', () => deleteDesign(name));
    li.append(d ? thumbnail(d) : document.createElement('span'), info, open, rename, del);
    return li;
  }));
}

function button(label, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  b.textContent = label;
  b.addEventListener('click', onClick);
  return b;
}

function iconButton(label, path, onClick) {
  const b = button('', 'mini', onClick);
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
  return b;
}

function openDesign(name) {
  const d = app.storage.loadPreset(name);
  if (!d) return;
  app.store.replace(d);
  markPristine();
  setCurrentName(name);
  $('designs-dialog').close();
  toast(`Opened “${name}”`);
}

async function renameDesign(from) {
  const to = await askName({ title: `Rename “${from}”`, value: from, ok: 'Rename' });
  if (!to || to === from) return;
  if (app.storage.presetNames().includes(to) && !confirm(`Overwrite saved design “${to}”?`)) return;
  if (app.storage.renamePreset(from, to)) {
    if (currentName === from) setCurrentName(to);
    renderDesignsList();
  }
}

function deleteDesign(name) {
  if (!confirm(`Delete saved design “${name}”?`)) return;
  if (app.storage.deletePreset(name)) {
    if (currentName === name) setCurrentName(null);
    renderDesignsList();
    toast(`Deleted “${name}”`);
  }
}

function randomizeAll() {
  app.store.replace(app.randomize(app.store.getDesign()));
  markPristine();
  setCurrentName(null);
}

/** Open a design from a share link, as a new unsaved design. */
export function openShared(design) {
  const open = () => {
    app.store.replace(design);
    markPristine();
    setCurrentName(null);
    toast('Opened shared design');
  };
  // Following a link to the design that's already open changes nothing.
  if (asText(design) === asText(app.store.getDesign())) return;
  saveFirst({ text: 'The shared design replaces everything on the canvas.', saveLabel: 'Save & open' }, open);
}

// What to do once the save-first dialog is answered.
let afterSave = () => {};

/** Run `action`, which replaces the design, first offering to save one that has unsaved changes. */
function saveFirst({ text, saveLabel }, action) {
  if (!hasUnsavedChanges()) { action(); return; }
  afterSave = action;
  const nameEl = $('save-first-name');
  $('save-first-text').textContent = text;
  $('save-first-save').textContent = saveLabel;
  nameEl.value = currentName || placeholder;
  $('save-first-save').disabled = !nameEl.value.trim();
  const dlg = $('save-first-dialog');
  if (!dlg.open) dlg.showModal();
  nameEl.focus();
  nameEl.select();
}

function initSaveFirst() {
  const dlg = $('save-first-dialog');
  const nameEl = $('save-first-name');
  nameEl.addEventListener('input', () => { $('save-first-save').disabled = !nameEl.value.trim(); });
  const save = () => {
    if (!nameEl.value.trim()) return;
    if (!saveAs(nameEl.value.trim())) { nameEl.focus(); return; }
    dlg.close();
    afterSave();
  };
  $('save-first-save').addEventListener('click', save);
  nameEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); save(); }
  });
  $('save-first-discard').addEventListener('click', () => { dlg.close(); afterSave(); });
  $('save-first-cancel').addEventListener('click', () => dlg.close());
}

export function initDesigns(config) {
  app = config;
  let saved = null;
  let suggested = null;
  try {
    saved = localStorage.getItem(`${app.prefix}:current`);
    suggested = localStorage.getItem(`${app.prefix}:placeholder`);
  } catch { /* not critical */ }
  setCurrentName(saved, suggested);

  $('design-save').addEventListener('click', saveDesign);
  $('design-save-as').addEventListener('click', saveAsPrompt);
  $('design-open').addEventListener('click', () => {
    renderDesignsList();
    $('designs-dialog').showModal();
  });
  $('name-cancel').addEventListener('click', () => $('name-dialog').close());
  $('name-form').addEventListener('submit', () => { $('name-dialog').returnValue = 'ok'; });
  initSaveFirst();
  $('randomize-all').addEventListener('click', () => saveFirst({
    text: 'Randomize all replaces everything on the canvas with a new design.',
    saveLabel: 'Save & randomize',
  }, randomizeAll));
}
