// One renderer shared by the editor preview and the exported SVG.
import {
  bundleGeometry, offsetPathD, foldingCorners, fmt, offsetPrims, slicePathD, selfOverlapPieces,
  edgePrims, bandPathD, add, sub, mul, normal,
} from './geometry.js';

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

/** A point's width scale (perspective); 1 = the bundle's set stroke width and spacing. */
export const pointScale = (p) => (Number.isFinite(p?.scale) ? p.scale : 1);

/** True when the bundle's width changes along it: perspective is on and some point isn't at 100%. */
export const isTapered = (b) => !!b.perspective && b.points.some((p) => pointScale(p) !== 1);

export const geometryFor = (b) => bundleGeometry(b.points, maxOffset(b), radiusBase(b), { scaled: isTapered(b) });

/** Largest width scale along the bundle (1 when it isn't tapered). */
const maxScale = (b) => (isTapered(b) ? Math.max(...b.points.map(pointScale)) : 1);

/**
 * Filled outline of a tapered bundle out to `half` on each side of the centerline (base units,
 * scaled along the bundle), cut to centerline distances [a, b].
 */
export function taperedOutlineD(b, geom, half, { a, b: end, cap = 'butt' } = {}) {
  return bandPathD(edgePrims(geom, -half, b.taper), edgePrims(geom, half, b.taper), {
    a, b: end, capStart: cap, capEnd: cap, uStart: geom.dirs[0], uEnd: geom.dirs[geom.dirs.length - 1],
  });
}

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

/**
 * Validator for store.update when a change can affect every bundle (moving the vanishing point):
 * no bundle may start folding. Bundles that already fold are left alone.
 */
export function noNewFoldAll(design) {
  const before = new Map(design.bundles.map((b) => [b.id, bundleFolds(b)]));
  return (d) => d.bundles.every((b) => before.get(b.id) !== false || !bundleFolds(b));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : '#000000');

const knockoutWidth = (b) => bundleWidth(b) + 2 * b.spacing;

function knockoutPath(b, geom, stroke) {
  const w = knockoutWidth(b);
  if (isTapered(b)) return `<path d="${taperedOutlineD(b, geom, w / 2, { cap: b.cap })}" fill="${stroke}"/>`;
  return `<path d="${offsetPathD(geom, 0)}" fill="none" stroke="${stroke}" stroke-width="${fmt(w)}" stroke-linecap="${b.cap}" stroke-linejoin="miter" stroke-miterlimit="10"/>`;
}

const pt = (p) => `${fmt(p.x)} ${fmt(p.y)}`;

/** Filled shape of a round or square line cap of half-width `hw` sticking out from `p` against direction `u`. */
function capShape(p, u, hw, cap, fill) {
  if (cap === 'butt') return '';
  const n = mul(normal(u), hw);
  const back = mul(u, -hw);
  const d = cap === 'round'
    ? `M${pt(add(p, n))}A${fmt(hw)} ${fmt(hw)} 0 0 1 ${pt(add(p, back))}A${fmt(hw)} ${fmt(hw)} 0 0 1 ${pt(sub(p, n))}Z`
    : `M${pt(add(p, n))}L${pt(add(add(p, n), back))}L${pt(add(sub(p, n), back))}L${pt(sub(p, n))}Z`;
  return `<path d="${d}" fill="${fill}"/>`;
}

/**
 * Knockout band for one stretch [a, b] of a bundle: butt ends inside the bundle, so it covers
 * only that stretch, plus the bundle's own cap where the stretch reaches an end.
 */
function knockoutSlice(b, geom, centerPrims, total, piece, fill) {
  const w = knockoutWidth(b);
  let out = `<path d="${slicePathD(centerPrims, piece.a, piece.b)}" fill="none" stroke="${fill}" stroke-width="${fmt(w)}" stroke-linecap="butt" stroke-linejoin="miter" stroke-miterlimit="10"/>`;
  const { pts, dirs } = geom;
  if (piece.a <= 0) out += capShape(pts[0], dirs[0], w / 2, b.cap, fill);
  if (piece.b >= total) out += capShape(pts[pts.length - 1], mul(dirs[dirs.length - 1], -1), w / 2, b.cap, fill);
  return out;
}

const maskOf = (id, W, H, content) =>
  `<mask id="${id}" maskUnits="userSpaceOnUse" x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}">` +
  `<rect x="${-W}" y="${-H}" width="${3 * W}" height="${3 * H}" fill="#fff"/>${content}</mask>`;

/** Constant-width bundle: every line is a stroked offset of the centerline. */
function strokeDrawer(b, geom, sliced, total) {
  const offsets = bundleOffsets(b);
  const centerPrims = sliced ? offsetPrims(geom, 0) : null;
  const linePrims = sliced ? offsets.map((d) => offsetPrims(geom, d)) : null;
  const lineAttrs = (cap) =>
    `fill="none" stroke-width="${fmt(b.strokeWidth)}" stroke-linecap="${cap}" stroke-linejoin="miter" stroke-miterlimit="10"`;
  return {
    knockoutSlice: (piece, fill) => knockoutSlice(b, geom, centerPrims, total, piece, fill),
    lines: (mask) => `<g ${lineAttrs(b.cap)}${mask}>${
      offsets.map((d, i) => `<path d="${offsetPathD(geom, d)}" stroke="${color(b.colors[i])}"/>`).join('')}</g>`,
    linesSlice: (a, z, atStart, atEnd, mask) => `<g ${lineAttrs(atStart || atEnd ? b.cap : 'butt')}${mask}>${
      linePrims.map((prims, i) => `<path d="${slicePathD(prims, a, z)}" stroke="${color(b.colors[i])}"/>`).join('')}</g>`,
  };
}

/** Perspective bundle: every line is a filled band whose width follows the points' scales. */
function taperedDrawer(b, geom, _sliced, total) {
  const edges = new Map();
  const edge = (d) => {
    if (!edges.has(d)) edges.set(d, edgePrims(geom, d, b.taper));
    return edges.get(d);
  };
  const hw = b.strokeWidth / 2;
  const kw = knockoutWidth(b) / 2;
  const ends = { uStart: geom.dirs[0], uEnd: geom.dirs[geom.dirs.length - 1] };
  const band = (lo, hi, opts) => bandPathD(edge(lo), edge(hi), { ...ends, ...opts });
  const lines = (opts) => bundleOffsets(b)
    .map((o, i) => `<path d="${band(o - hw, o + hw, opts)}" fill="${color(b.colors[i])}"/>`).join('');
  return {
    knockoutSlice: (p, fill) => `<path d="${band(-kw, kw, {
      a: p.a, b: p.b, capStart: p.a <= 0 ? b.cap : 'butt', capEnd: p.b >= total ? b.cap : 'butt',
    })}" fill="${fill}"/>`,
    lines: (mask) => `<g${mask}>${lines({ capStart: b.cap, capEnd: b.cap })}</g>`,
    linesSlice: (a, z, atStart, atEnd, mask) =>
      `<g${mask}>${lines({ a, b: z, capStart: atStart ? b.cap : 'butt', capEnd: atEnd ? b.cap : 'butt' })}</g>`,
  };
}

/**
 * Render the drawable parts of a design.
 * Returns { defs, body } so the editor can draw the body twice (ghost + clipped) with one set of defs.
 */
export function renderArt(design, { idPrefix = 'mandrel' } = {}) {
  const { width: W, height: H, background } = design.canvas;
  const transparent = background === 'transparent';
  // Hidden bundles (Layers' eye toggle) are neither previewed nor exported.
  const bundles = design.bundles.filter((b) => !b.hidden);
  const geoms = bundles.map(geometryFor);
  let defs = '';
  let body = transparent ? '' : `<rect width="${W}" height="${H}" fill="${color(background)}"/>`;

  bundles.forEach((b, j) => {
    const geom = geoms[j];
    let mask = '';
    if (transparent) {
      // Knockouts of bundles above this one cut it away, so crossings stay transparent.
      const above = bundles
        .map((k, idx) => ({ k, idx }))
        .filter(({ k, idx }) => idx > j && k.knockout);
      if (above.length) {
        const id = `${idPrefix}-ko-${j}`;
        defs += maskOf(id, W, H, above.map(({ k, idx }) => knockoutPath(k, geoms[idx], '#000')).join(''));
        mask = ` mask="url(#${id})"`;
      }
    }

    // A knockout bundle that crosses itself: the later stretch covers the earlier one.
    const self = b.knockout ? selfOverlapPieces(geom, knockoutWidth(b) * maxScale(b)) : { pieces: [] };
    const { pieces, total } = self;
    const draw = (isTapered(b) ? taperedDrawer : strokeDrawer)(b, geom, pieces.length > 0, total);
    // Bands of pieces from index `from` on, as mask content (they hide what lies beneath).
    const bandsFrom = (from) => pieces.slice(from).map((p) => draw.knockoutSlice(p, '#000')).join('');

    let g = `<g id="${esc(idPrefix)}-bundle-${j + 1}"${mask}>`;
    if (b.knockout && !transparent) g += knockoutPath(b, geom, color(background));
    let baseMask = '';
    if (transparent && pieces.length) {
      const id = `${idPrefix}-self-${j}-0`;
      defs += maskOf(id, W, H, bandsFrom(0));
      baseMask = ` mask="url(#${id})"`;
    }
    g += draw.lines(baseMask);

    // Lines run a little past their band so the band's anti-aliased cut never shows as a seam.
    const ext = Math.max(0.5, (self.step || 1) / 2);
    pieces.forEach((p, k) => {
      if (!transparent) g += draw.knockoutSlice(p, color(background));
      let pm = '';
      if (transparent && k < pieces.length - 1) {
        const id = `${idPrefix}-self-${j}-${k + 1}`;
        defs += maskOf(id, W, H, bandsFrom(k + 1));
        pm = ` mask="url(#${id})"`;
      }
      g += draw.linesSlice(p.a - ext, p.b + ext, p.a <= 0, p.b >= total, pm);
    });
    g += `</g>`;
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
