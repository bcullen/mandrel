// One renderer shared by the editor preview and the exported SVG.
import { bundleGeometry, offsetPathD, foldingCorners, fmt } from './geometry.js';

export const bundleStep = (b) => b.strokeWidth + b.spacing;
export const bundleWidth = (b) => (b.lineCount - 1) * bundleStep(b) + b.strokeWidth;
export const bundleOffsets = (b) =>
  Array.from({ length: b.lineCount }, (_, i) => (i - (b.lineCount - 1) / 2) * bundleStep(b));
/** Largest |offset| of any line center. */
export const maxOffset = (b) => ((b.lineCount - 1) / 2) * bundleStep(b);
/**
 * Centerline fillet radius = innerRadius + this. By default the inner radius is measured on the
 * innermost line's center; with `radiusAtEdge` it is measured on that line's inside edge, so the
 * curve you see inside the bend has exactly the set radius.
 */
export const radiusBase = (b) => maxOffset(b) + (b.radiusAtEdge ? b.strokeWidth / 2 : 0);

export const geometryFor = (b) => bundleGeometry(b.points, maxOffset(b), radiusBase(b));

/** True when the bundle's lines would fold back over themselves at some turn. */
export const bundleFolds = (b) => foldingCorners(geometryFor(b)).length > 0;

/**
 * Validator for store.update: rejects a change that makes bundle `id` fold when it didn't before.
 * A bundle that already folds (an old saved design, say) can still be edited freely.
 */
export function noNewFold(design, id) {
  const b = design.bundles.find((x) => x.id === id);
  if (!b || bundleFolds(b)) return () => true;
  return (d) => {
    const nb = d.bundles.find((x) => x.id === id);
    return !nb || !bundleFolds(nb);
  };
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#000000');

function knockoutPath(b, geom, stroke) {
  const w = bundleWidth(b) + 2 * b.spacing;
  return `<path d="${offsetPathD(geom, 0)}" fill="none" stroke="${stroke}" stroke-width="${fmt(w)}" stroke-linecap="${b.cap}" stroke-linejoin="miter" stroke-miterlimit="10"/>`;
}

/**
 * Render the drawable parts of a design.
 * Returns { defs, body } so the editor can draw the body twice (ghost + clipped) with one set of defs.
 */
export function renderArt(design, { idPrefix = 'mandrel' } = {}) {
  const { width: W, height: H, background } = design.canvas;
  const transparent = background === 'transparent';
  const geoms = design.bundles.map(geometryFor);
  let defs = '';
  let body = transparent ? '' : `<rect width="${W}" height="${H}" fill="${color(background)}"/>`;

  design.bundles.forEach((b, j) => {
    const geom = geoms[j];
    let mask = '';
    if (transparent) {
      // Knockouts of bundles above this one cut it away, so crossings stay transparent.
      const above = design.bundles
        .map((k, idx) => ({ k, idx }))
        .filter(({ k, idx }) => idx > j && k.knockout);
      if (above.length) {
        const id = `${idPrefix}-ko-${j}`;
        defs +=
          `<mask id="${id}" maskUnits="userSpaceOnUse" x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}">` +
          `<rect x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}" fill="#fff"/>` +
          above.map(({ k, idx }) => knockoutPath(k, geoms[idx], '#000')).join('') +
          `</mask>`;
        mask = ` mask="url(#${id})"`;
      }
    }
    let g = `<g id="${esc(idPrefix)}-bundle-${j + 1}"${mask}>`;
    if (b.knockout && !transparent) g += knockoutPath(b, geom, color(background));
    g += `<g fill="none" stroke-width="${fmt(b.strokeWidth)}" stroke-linecap="${b.cap}" stroke-linejoin="miter" stroke-miterlimit="10">`;
    bundleOffsets(b).forEach((d, i) => {
      g += `<path d="${offsetPathD(geom, d)}" stroke="${color(b.colors[i])}"/>`;
    });
    g += `</g></g>`;
    body += g;
  });

  return { defs: defs ? `<defs>${defs}</defs>` : '', body };
}

/** Full standalone SVG document string for export. */
export function renderSVG(design) {
  const { width: W, height: H } = design.canvas;
  const { defs, body } = renderArt(design);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">\n` +
    (defs ? `${defs}\n` : '') +
    body.replace(/<g id=/g, '\n<g id=') +
    `\n</svg>\n`
  );
}
