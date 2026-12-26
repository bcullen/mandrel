// Download / clipboard output and toast notifications.
export function toast(message, kind = 'info') {
  const area = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  area.appendChild(el);
  setTimeout(() => el.classList.add('leaving'), 2200);
  setTimeout(() => el.remove(), 2600);
}

const pad = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

/** Download `svg` as `<name>-<date and time>.svg`. */
export function downloadSVG(svg, name) {
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${stamp()}.svg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('SVG downloaded');
}

/** Copy text, or a promise of it, to the clipboard. Resolves to false when the browser refuses. */
async function copyText(text) {
  try {
    if (typeof text !== 'string' && globalThis.ClipboardItem) {
      // Safari only allows copying straight from a click, so hand it the promise without waiting.
      const blob = text.then((t) => new Blob([t], { type: 'text/plain' }));
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return true;
    }
  } catch { /* try the simpler ways */ }
  const value = await text;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const COPY_BLOCKED = 'Copy failed — your browser blocked clipboard access';

export async function copySVG(svg) {
  if (await copyText(svg)) toast('SVG code copied to clipboard');
  else toast(COPY_BLOCKED, 'error');
}

/** Copy a share link, given as a promise of its URL. */
export async function copyShareLink(url) {
  try {
    if (await copyText(url)) toast('Share link copied to clipboard');
    else toast(COPY_BLOCKED, 'error');
  } catch {
    toast('Couldn’t make a share link for this design', 'error');
  }
}
