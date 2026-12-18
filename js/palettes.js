// Curated retro palettes, loosely drawn from the reference styles.
export const PALETTES = [
  { name: 'Sunset', bg: '#f6ecd9', colors: ['#f6c445', '#f39237', '#e4572e', '#c1292e', '#8c1c3c', '#4a1942'] },
  { name: 'Teal & Navy', bg: '#f3ead3', colors: ['#f2c14e', '#f78154', '#5fad8e', '#2a7f7f', '#1e4d6b', '#132a43'] },
  { name: 'Pink', bg: '#fde8ef', colors: ['#ffc2d4', '#ff94b8', '#ff5d9e', '#e0287d', '#a3195b', '#5c0f3a'] },
  { name: 'Primary', bg: '#fbf4e4', colors: ['#f9c80e', '#f86624', '#ea3546', '#662e9b', '#43bccd', '#2a2d34'] },
  { name: 'Seventies', bg: '#efe3c8', colors: ['#e9b44c', '#d9822b', '#a4502a', '#6b3a2a', '#6f8f4e', '#2f3e2e'] },
  { name: 'Rainbow', bg: '#fff8ec', colors: ['#e63946', '#f4a261', '#e9c46a', '#2a9d8f', '#457b9d', '#6d3b8f'] },
  { name: 'Midnight', bg: '#1b1b2f', colors: ['#ffd166', '#ef8354', '#ee4266', '#9b5de5', '#00bbf9', '#00f5d4'] },
];

export function paletteByName(name) {
  return PALETTES.find((p) => p.name === name) || PALETTES[0];
}

/** `count` colors from a palette, starting at `start` and cycling. */
export function paletteColors(palette, count, start = 0) {
  return Array.from({ length: count }, (_, i) => palette.colors[(start + i) % palette.colors.length]);
}

/**
 * `colors` resized to `count`. New lines continue through the palette the colors come from (the first
 * holding them all, else one holding the last color, else the first palette), after the last color
 * and skipping colors already used, so added lines don't repeat existing ones while the palette has
 * others left.
 */
export function extendColors(colors, count, palettes = PALETTES) {
  if (count <= colors.length) return colors.slice(0, count);
  const used = colors.map((c) => c.toLowerCase());
  const last = used[used.length - 1];
  const pal = palettes.find((p) => p.colors.length && used.length && used.every((c) => p.colors.includes(c)))
    || palettes.find((p) => p.colors.includes(last))
    || PALETTES[0];
  const pc = pal.colors;
  const out = colors.slice();
  let idx = pc.indexOf(last);
  while (out.length < count) {
    let pick = (idx + 1) % pc.length;
    for (let k = 1; k <= pc.length; k++) {
      const j = (idx + k) % pc.length;
      if (!used.includes(pc[j])) { pick = j; break; }
    }
    out.push(pc[pick]);
    used.push(pc[pick]);
    idx = pick;
  }
  return out;
}
