// Checks for untrusted input (browser storage, saved designs, share links), used by both apps.
export const HEX = /^#[0-9a-f]{6}$/i;

// Ids end up in the editor's markup, so untrusted ones must be plain.
const ID = /^[\w-]{1,40}$/;
export const validId = (id) => typeof id === 'string' && ID.test(id);

export const clampNum = (v, lo, hi, dflt) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** The canvas's size and background, within limits. */
export function sanitizeCanvas(raw, { width = 1600, height = 900 } = {}) {
  const c = raw || {};
  return {
    width: Math.round(clampNum(c.width, 50, 8000, width)),
    height: Math.round(clampNum(c.height, 50, 8000, height)),
    background: c.background === 'transparent' || HEX.test(c.background) ? c.background : '#f6ecd9',
  };
}
