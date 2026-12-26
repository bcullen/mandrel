// Share links: the whole design, compressed, in the URL's fragment (#d=1.<base64url deflate JSON>).
// The fragment is never sent to the server. Links are untrusted input: everything decoded is
// size-limited and goes through sanitizeDesign. Keep old formats readable: links live forever.
import { sanitizeDesign } from './state.js';

const FORMAT = '1.';
const MAX_BYTES = 256 * 1024; // of JSON, so a tiny link can't expand without limit
const MAX_BUNDLES = 100;
const MAX_MANDRELS = 200;
const MAX_POINTS = 2000; // in all bundles together

/** Pipe `bytes` through a (de)compression stream, giving up once the output passes `limit`. */
async function pipe(bytes, stream, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw new Error('Design is too large to share');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function toBase64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const fromBase64url = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Throw when a design is bigger than a link may hold (it would be slow to draw). */
function checkLimits(d) {
  const count = (list) => (Array.isArray(list) ? list.length : 0);
  const bundles = Array.isArray(d?.bundles) ? d.bundles : [];
  const points = bundles.reduce((n, b) => n + count(b?.points), 0);
  if (bundles.length > MAX_BUNDLES || count(d?.mandrels) > MAX_MANDRELS || points > MAX_POINTS) {
    throw new Error('Design is too large to share');
  }
}

export async function encodeDesign(design) {
  checkLimits(design);
  const json = new TextEncoder().encode(JSON.stringify(design));
  if (json.length > MAX_BYTES) throw new Error('Design is too large to share');
  return FORMAT + toBase64url(await pipe(json, new CompressionStream('deflate-raw')));
}

/** The design in `text`. Throws when it is damaged, too large, empty or in an unknown format. */
export async function decodeDesign(text) {
  if (!text.startsWith(FORMAT)) throw new Error('Unknown share link format');
  const bytes = await pipe(fromBase64url(text.slice(FORMAT.length)), new DecompressionStream('deflate-raw'), MAX_BYTES);
  const raw = JSON.parse(new TextDecoder().decode(bytes));
  checkLimits(raw);
  const design = sanitizeDesign(raw);
  if (!design.bundles.length) throw new Error('Share link has no design');
  return design;
}

/** A link to `design` at the page `base` (any query or fragment on `base` is dropped). */
export async function shareURL(design, base) {
  const url = new URL(base);
  url.search = '';
  url.hash = `d=${await encodeDesign(design)}`;
  return url.href;
}

/** The encoded design in a URL fragment, or null when it isn't a share link. */
export const sharedFromHash = (hash) => (hash.startsWith('#d=') ? hash.slice(3) : null);
