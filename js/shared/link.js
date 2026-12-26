// Share links: the whole design, compressed, in the URL's fragment (#d=1.<base64url deflate JSON>).
// The fragment is never sent to the server. Links are untrusted input: everything decoded is
// size-limited and sanitized. Keep old formats readable: links live forever.
const FORMAT = '1.';
const MAX_BYTES = 256 * 1024; // of JSON, so a tiny link can't expand without limit

const tooLarge = () => new Error('Design is too large to share');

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
      throw tooLarge();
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

/**
 * Share links for one app's designs. `sanitize(raw)` makes a decoded design well-formed, `isEmpty`
 * says there is nothing in it, and `withinLimits(raw)` is false for a design bigger than a link may
 * hold (it would be slow to draw); `raw` there may be anything.
 */
export function createLinks({ sanitize, isEmpty, withinLimits }) {
  async function encodeDesign(design) {
    if (!withinLimits(design)) throw tooLarge();
    const json = new TextEncoder().encode(JSON.stringify(design));
    if (json.length > MAX_BYTES) throw tooLarge();
    return FORMAT + toBase64url(await pipe(json, new CompressionStream('deflate-raw')));
  }

  /** The design in `text`. Throws when it is damaged, too large, empty or in an unknown format. */
  async function decodeDesign(text) {
    if (!text.startsWith(FORMAT)) throw new Error('Unknown share link format');
    const bytes = await pipe(fromBase64url(text.slice(FORMAT.length)), new DecompressionStream('deflate-raw'), MAX_BYTES);
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (!withinLimits(raw)) throw tooLarge();
    const design = sanitize(raw);
    if (isEmpty(design)) throw new Error('Share link has no design');
    return design;
  }

  /** A link to `design` at the page `base` (any query or fragment on `base` is dropped). */
  async function shareURL(design, base) {
    const url = new URL(base);
    url.search = '';
    url.hash = `d=${await encodeDesign(design)}`;
    return url.href;
  }

  return { encodeDesign, decodeDesign, shareURL };
}

/** The encoded design in a URL fragment, or null when it isn't a share link. */
export const sharedFromHash = (hash) => (hash.startsWith('#d=') ? hash.slice(3) : null);

/**
 * The design in the address bar's share link, or null when there is none or `decode` can't read it
 * (then `onBad` is called). Clears the link, so a reload keeps later edits.
 */
export async function takeShared(decode, onBad) {
  const code = sharedFromHash(location.hash);
  if (code === null) return null;
  history.replaceState(history.state, '', location.pathname + location.search);
  try {
    return await decode(code);
  } catch {
    onBad();
    return null;
  }
}
