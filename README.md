# Mandrel

A browser tool for making retro "racetrack" line art as SVG: bundles of parallel colored lines
that run straight and turn through rounded or angled corners, with the spacing kept even through every turn.

Everything runs client-side as static files (vanilla JS modules, no build step), so it can be hosted on GitHub Pages.

## Features

- Starts from a random design (3–6 lines per bundle, curated retro palettes).
- Canvas size presets, background color or a transparent background.
- Multiple bundles per design, which you can add, duplicate, delete and reorder. **Knockout** draws a background-colored band under a bundle so it cleanly covers the bundles it crosses; with a transparent background it uses a mask instead.
- For each bundle: line count, stroke width, spacing, line ends, and per-line colors (with palette, reverse and shuffle).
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
The rounded-turn radius is measured on the innermost line (its center, or its inside edge with *Inner radius at line edge*). When fillets would overlap on a short segment, they are clamped, and the panel shows the radius that actually fits.
Clamping gives up each fillet's excess radius first, so a large turn can't squeeze its neighbour below the size where the inner lines would collapse.

A bundle *folds* when a turn is too tight for its width: the segment between two turns is shorter than the turns need at the innermost line, a rounded turn can't keep its innermost line's radius at 0 or more, or an angled turn is sharper than 160°. The inside lines then run backwards and draw loops and crossed stripes. Edits that would make a bundle fold are refused: a dragged point stops at the last position that doesn't fold, and slider, nudge and delete changes are undone, with a short notice each time. Designs that already fold, such as older saved ones, can still be edited.
See [js/geometry.js](js/geometry.js).
