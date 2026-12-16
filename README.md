# Mandrel

Customizable bendy retro line SVG generator. 

https://bcullen.github.io/mandrel/

## Features

- Starts from a random design (3–6 lines per bundle, curated retro palettes).
- Canvas size presets, background color or a transparent background.
- Multiple bundles per design, which you can add, duplicate, delete and reorder. **Knockout** draws a background-colored band under a bundle so it cleanly covers the bundles it crosses; with a transparent background it uses a mask instead.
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
- **Perspective** (per bundle) lets a bundle's width change along its path, so its lines and gaps narrow toward a vanishing point or fan out from it:
  - Give each point a **Width** (5–400%) in the *Selected point* panel, or drag the bars beside the point on the canvas (**Shift** snaps to 5%). New turns take the width at the spot where you add them.
  - **Linear** taper makes straight stripes that converge like real perspective. **Smooth** eases from one width to the next, so stripes curve out like a flare.
  - **Aim at vanishing point** makes the widths follow one vanishing point that the whole design shares, so several bundles can converge on the same spot. Each point's width is proportional to its distance from the vanishing point, and updates live as you drag the crosshair on the canvas (**Alt** snaps to the grid), type its X/Y, or move the bundle's turns. With a bundle aimed, changing one point's Width resizes the whole bundle and keeps its proportions. Turning aim off keeps the current widths as ordinary per-point widths.
  - **Reset widths** puts every point back to 100%. Turning Perspective off keeps the widths for later.
- **Mandrels** let you make precise bends by wrapping a bundle around a circle, like bending wire round a former:
  - Click **Draw mandrel** (or press **M**, or use the toolbar button), then click on the canvas to place its center and drag outward to size it. A plain click places one at the last diameter. **Shift** snaps the diameter to 10px steps and **Alt** snaps the center to the grid. You can also type an exact **X**, **Y** and **Diameter** in the *Mandrels* panel, or drag the square on its rim.
  - To wrap a bundle, drop one of its turns onto a mandrel, use **Wrap selected bundle** in the *Mandrels* panel (this bends at the turn nearest the mandrel, or adds one), or use **Wrap round nearest mandrel** under *Selected point*.
  - The inside edge of the innermost line hugs the mandrel exactly, so the curve inside the bend has the mandrel's diameter. Wraps of more than 90° are split over several turns, so a bundle can go most of the way round a mandrel. A bundle can run from one mandrel to the next for S-bends.
  - Wraps stay live. Move or resize the mandrel, move the turns either side, or change the stroke width or line count, and the bend follows. Dragging a wrapped turn moves its mandrel. **Other side** wraps the other way round, **Unwrap** lets go and keeps the shape, and **Delete wrap** removes the bend.
  - Moving, flipping or rotating the whole bundle carries its mandrels with it. If another bundle also uses a mandrel, the mandrel stays put and the moved bundle lets go of it.
  - Mandrels are guides: they are saved with the design but not exported. Deleting one keeps the shapes of the bundles wrapped round it.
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
With **Perspective**, each point has a scale, and a line edge at offset *d* sits at *d* × scale. Fold checks and fillet radii use the scale at each corner. The edges are still exact paths:
- **Smooth:** the scale stays constant through each fillet and eases (3t² − 2t³) along each straight run, so every edge is an exact cubic Bézier. Its ends run parallel to the centerline, so it joins the concentric arcs smoothly.
- **Linear:** edges are straight lines through each corner's scaled miter point, and each edge gets its own circular fillet, tangent to both of its lines.

With a vanishing point, each scale is *k* × the point's distance from it, so a straight segment heading for the vanishing point (Linear taper) converges on it exactly.

Tapered lines are drawn as filled outlines instead of strokes. Bundles without perspective produce exactly the same SVG as before.

A **mandrel** wrap is a run of turns tagged with the mandrel and a side. Whenever the design changes, it is solved again ([js/mandrel.js](js/mandrel.js)). The centerline goes round the mandrel at radius *R* = diameter/2 + (largest offset + stroke width/2) × scale. The segments into and out of the wrap are the exact tangents from the neighbouring points (or the common tangent to a neighbouring mandrel). The arc between them is split into turns of at most 90°, each placed where the tangents at the ends of its piece of arc meet. Every one of those fillets has radius *R* and is centered on the mandrel. An edit that would put a neighbouring point inside that circle is refused. On a bundle aimed at a vanishing point, a wrap's width varies slightly round the arc, so it only approximately hugs the mandrel.

See [js/geometry.js](js/geometry.js).
