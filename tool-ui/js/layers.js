// The list of layers in the sidebar, topmost first. Click a row to select it, drag it (or Alt+↑/↓) to
// change what's drawn on top, double-click its name (or F2) to rename it, and use the eye to hide it
// from the canvas and the export.
const GRIP = '<svg class="grip" viewBox="0 0 10 16" aria-hidden="true"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></svg>';
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/></svg>';

/**
 * Runs the list in the element `list`. `items(design)` is the design's array of layers, in drawing
 * order; each has an id and colors, and may have a name and be hidden. `noun` is what one is called,
 * `label(design, item)` its name, `meta(item)` a short note, and `select(id)` selects it. Returns
 * `sync(design, onId)`, which redraws the list with the row `onId` marked as selected.
 */
export function createLayerList({ list, store, noun, items, label, meta, select }) {
  let renaming = null;
  let lastSig = '';
  let lastOn = null;

  /** Move item `id` to position `to` in the drawing order (0 = drawn first, at the bottom). */
  function move(id, to) {
    store.update((d) => {
      const from = items(d).findIndex((b) => b.id === id);
      if (from < 0) return;
      const [b] = items(d).splice(from, 1);
      items(d).splice(Math.max(0, Math.min(items(d).length, to)), 0, b);
    });
  }

  function rename(id, name) {
    store.update((d) => {
      const b = items(d).find((x) => x.id === id);
      const v = name.trim().slice(0, 60);
      if (v) b.name = v;
      else delete b.name;
    });
  }

  function startRename(li) {
    const id = li.dataset.id;
    const b = items(store.getDesign()).find((x) => x.id === id);
    if (!b) return;
    renaming = id;
    const nameEl = li.querySelector('.layer-name');
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'layer-rename';
    input.maxLength = 60;
    const original = label(store.getDesign(), b);
    input.value = original;
    input.setAttribute('aria-label', `${noun} name`);
    nameEl.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      renaming = null;
      lastSig = '';
      if (save && input.value.trim() !== original) rename(id, input.value);
      else sync(store.getDesign(), lastOn);
      list.querySelector(`li[data-id="${id}"] .layer-select`)?.focus();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('click', (e) => e.stopPropagation());
  }

  function row(design, b, on) {
    const li = document.createElement('li');
    li.dataset.id = b.id;
    li.draggable = true;
    li.className = `${on ? 'on' : ''}${b.hidden ? ' off' : ''}`;
    const sel = document.createElement('button');
    sel.className = 'layer-select';
    sel.setAttribute('aria-pressed', String(on));
    const name = label(design, b);
    sel.innerHTML = `${GRIP}<span class="swatches">${b.colors.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="layer-name"></span><span class="layer-meta">${meta(b)}</span>`;
    sel.querySelector('.layer-name').textContent = name;
    sel.title = `${name}. Drag to reorder (Alt+↑/↓), double-click the name to rename (F2).`;
    const eye = document.createElement('button');
    eye.className = 'mini eye';
    const action = `${b.hidden ? 'Show' : 'Hide'} ${name}`;
    eye.title = action;
    eye.setAttribute('aria-label', action);
    eye.setAttribute('aria-pressed', String(!!b.hidden));
    eye.innerHTML = b.hidden ? EYE_OFF : EYE;
    li.append(sel, eye);
    return li;
  }

  function sync(design, onId) {
    lastOn = onId;
    if (renaming) return;
    const layers = items(design);
    const sig = JSON.stringify([layers.map((b) => [b.id, b.name, b.colors, meta(b), b.hidden]), onId]);
    if (sig === lastSig) return;
    lastSig = sig;
    const active = document.activeElement;
    const focusId = list.contains(active) ? active.closest('li')?.dataset.id : null;
    const focusEye = active?.classList?.contains('eye');
    list.replaceChildren(...[...layers].reverse().map((b) => row(design, b, b.id === onId)));
    if (focusId) list.querySelector(`li[data-id="${focusId}"] ${focusEye ? '.eye' : '.layer-select'}`)?.focus();
  }

  list.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    if (e.target.closest('.eye')) {
      store.update((d) => {
        const b = items(d).find((x) => x.id === li.dataset.id);
        if (b.hidden) delete b.hidden;
        else b.hidden = true;
      });
      return;
    }
    if (e.target.closest('.layer-select')) select(li.dataset.id);
  });
  list.addEventListener('dblclick', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li && e.target.closest('.layer-name')) startRename(li);
  });
  list.addEventListener('keydown', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || !e.target.classList.contains('layer-select')) return;
    if (e.key === 'F2') {
      e.preventDefault();
      startRename(li);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      // Up in the list = drawn later (on top).
      e.preventDefault();
      const d = store.getDesign();
      const i = items(d).findIndex((b) => b.id === li.dataset.id);
      move(li.dataset.id, i + (e.key === 'ArrowUp' ? 1 : -1));
    }
  });

  // Drag a row to reorder. The list is topmost first, so dropping above a row puts the item over it.
  let dragId = null;
  const clearMarks = () => list.querySelectorAll('.drop-above, .drop-below').forEach((el) => el.classList.remove('drop-above', 'drop-below'));
  list.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || renaming) { e.preventDefault(); return; }
    dragId = li.dataset.id;
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
  });
  list.addEventListener('dragover', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li) return;
    e.preventDefault();
    clearMarks();
    if (li.dataset.id === dragId) return;
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-above' : 'drop-below');
  });
  list.addEventListener('dragleave', (e) => { if (!list.contains(e.relatedTarget)) clearMarks(); });
  list.addEventListener('drop', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li) return;
    e.preventDefault();
    const above = li.classList.contains('drop-above');
    clearMarks();
    if (li.dataset.id === dragId) return;
    const d = store.getDesign();
    const ids = items(d).map((b) => b.id).filter((id) => id !== dragId);
    const t = ids.indexOf(li.dataset.id);
    move(dragId, above ? t + 1 : t);
  });
  list.addEventListener('dragend', () => {
    dragId = null;
    clearMarks();
    list.querySelector('.dragging')?.classList.remove('dragging');
  });

  return sync;
}
