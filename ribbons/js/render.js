// A design as SVG, for both the preview and the export.
import { bandStops, bandPath } from './geometry.js';
import { blendColors } from './color.js';

/** The bands of a ribbon in drawing order: [{ d, color }]. */
export function ribbonBands(r, { overlap = false } = {}) {
  const stops = bandStops(r);
  const colors = blendColors(r.reverse ? r.colors.slice().reverse() : r.colors, r.bands);
  return colors.map((color, i) => {
    // With no outline to hide it, a hairline of background shows where two bands meet. So each band
    // runs on under half of the next one, which is drawn over it.
    const to = overlap && i < r.bands - 1 ? (stops[i + 1] + stops[i + 2]) / 2 : stops[i + 1];
    return { d: bandPath(r.stations, stops[i], to), color };
  });
}

/** The ribbons' markup, without the <svg> around it. Expects a sanitized design. */
export function renderRibbons({ outline, ribbons }) {
  const groups = ribbons.filter((r) => !r.hidden).map((r) => {
    const bands = ribbonBands(r, { overlap: !outline.on });
    return `<g id="ribbon-${r.id}">\n${bands.map((b) => `<path fill="${b.color}" d="${b.d}"/>`).join('\n')}\n</g>`;
  });
  const stroke = outline.on ? ` stroke="${outline.color}" stroke-width="${outline.width}" stroke-linejoin="round"` : '';
  return `<g${stroke}>\n${groups.join('\n')}\n</g>`;
}

export function renderSVG(design) {
  const { width, height, background } = design.canvas;
  const box = `width="${width}" height="${height}"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" ${box} viewBox="0 0 ${width} ${height}">`,
    `<clipPath id="ribbons-canvas"><rect ${box}/></clipPath>`,
    '<g clip-path="url(#ribbons-canvas)">',
    ...(background === 'transparent' ? [] : [`<rect ${box} fill="${background}"/>`]),
    renderRibbons(design),
    '</g>',
    '</svg>',
    '',
  ].join('\n');
}
