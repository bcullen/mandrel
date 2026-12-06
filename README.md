# Mandrel

Customizable bendy line SVG generator. 

## Features

- Starts from a random design (3–6 lines per bundle, curated retro palettes).
- Canvas size presets, background color or a transparent background.
- Multiple bundles per design, which you can add, duplicate, delete and reorder. **Knockout** draws a background-colored band under a bundle so it cleanly covers the bundles it crosses. If a knockout bundle crosses itself, the later stretch covers the earlier one the same way. With a transparent background it uses masks instead.
- For each bundle: line count, stroke width, spacing, line ends, and per-line colors (with palette, reverse and shuffle). **Save as palette** stores the bundle's colors (and the background) as a named palette in the browser; saved palettes appear under *Saved* in the palette list and can be deleted from there.
- Path editing:
  - Click a bundle to select it.
  - Click the selected bundle to add a turn there. Drag while clicking to bend it straight away.
  - Drag a handle to move it. **Shift** snaps to 45° and **Alt/Option** snaps to a 20px grid.
  - Set each turn to **Rounded** (with an inner-radius control) or **Angled**.
  - **Inner radius at line edge** (per bundle) measures the inner radius on the inside edge of the innermost line instead of its center, so the curve inside the bend matches the radius you set rather than collapsing to a sharp corner when the radius is smaller than half the stroke width.
  - The toolbar beside the canvas's top-right corner flips the selected bundle horizontally or vertically, or rotates it by ±15°.
  - Arrow keys nudge the selected point (**Shift** ×10). **Delete** removes it. **Esc** deselects.
  - Undo and redo: **Ctrl/Cmd+Z** and **Shift+Ctrl/Cmd+Z**.
- Export: download an `.svg` file, or copy the SVG code.
- Your current design is autosaved in the browser, and you can also save named designs.

## Run locally

```sh
npm start          # python3 -m http.server 8000, then open http://localhost:8000
npm test           # geometry/render unit tests (node --test, no dependencies)
```

## How the geometry works

Each bundle is a centerline polyline. Line *i* of *n* sits at offset `(i − (n−1)/2) × (strokeWidth + spacing)`.
Offsetting straight segments gives straight segments, and offsetting circular fillets gives concentric arcs, so every line is an exact `M/L/A` path rather than an approximation.
The rounded-turn radius is measured on the innermost line (its center, or its inside edge with *Inner radius at line edge*), which means inner lines can never fold back on themselves. When fillets would overlap on a short segment, they are clamped, and the panel shows the radius that actually fits.
See [js/geometry.js](js/geometry.js).
