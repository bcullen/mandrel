![Three crossing bundles of retro lines on the Mandrel canvas: a selected rainbow M with its editing handles, wrapped around three mandrels, over two bundles that narrow in perspective](docs/screenshot.png)

# Mandrel

Customizable bendy retro line SVG generator. 

https://bcullen.github.io/mandrel/


## Features

- Starts from a random design (3–6 lines per bundle, curated retro palettes).
- The screen has four parts:
  - **Top bar**, for the design as a whole: the Designs menu (Save, Save as, Open saved designs), undo and redo, the canvas size (click it to see the canvas's settings), **Randomize all**, the share link button, and **Export**.
  - **Tool rail**, left of the canvas: the **Select** (V), **Pen** (P), **Point** (A), **Mandrel** (M) and **Hand** (H) tools, then flip and rotate for the selected bundle, and **?** for the keyboard shortcuts.
  - **Status bar**, under the canvas: the tool, a short hint for what's selected, and the keys that apply right now.
  - **Sidebar**: **Layers** on top, then the settings for whatever is selected (a bundle, its selected turn, a mandrel, the vanishing point, or, with nothing selected, the canvas). Its groups (Lines, Colors, Perspective, Options) open and close, and remember how you left them.
- Canvas size presets, background color or a transparent background.
- Multiple bundles per design. In **Layers**, **+** adds one, drag a row (or **Alt+↑/↓**) to change what's drawn on top, double-click a name (or **F2**) to rename it, and the eye hides a bundle from the canvas and the export. Duplicate, randomize and delete are in the bundle's settings header. **Knockout** draws a background-colored band under a bundle so it cleanly covers the bundles it crosses; with a transparent background it uses a mask instead.
- For each bundle: line count, stroke width, spacing, line ends, and per-line colors. Each slider has a number box beside it that takes exact values, including ones past the slider's end. Click a palette to apply it; reverse and shuffle the colors, or click a line's swatch to change it. **Save as palette** stores the bundle's colors (and the background) as a named palette in the browser; saved palettes join the grid and can be deleted from there.
- Path editing:
  - With **Select**, click a bundle to select it and drag it to move it. **Double-click** the selected bundle to add a turn.
  - With **Pen**, click to place points and draw a new bundle, previewed as you go. Double-click, click the last point again, or press **Enter** to finish; **Backspace** removes the last point and **Esc** cancels. The new bundle takes its style from the Randomize settings.
  - With **Point**, click a bundle to add a turn there. Drag while clicking to bend it straight away.
  - With **Hand**, drag anywhere on the canvas to move all the bundles as one, along with the mandrels and the vanishing point, so wraps and perspective widths don't change. **Shift** keeps the move horizontal or vertical; **Alt** snaps to the grid. Hold **Space** to use the Hand from any tool, even mid-way through drawing with Pen; let go to go back.
  - Drag a handle to move it. **Shift** snaps to 45° and **Alt/Option** snaps to a 20px grid.
  - Set each turn to **Rounded** (with an inner-radius control) or **Angled**.
  - **Inner radius at line edge** (per bundle) measures the inner radius on the inside edge of the innermost line instead of its center, so the curve inside the bend matches the radius you set rather than collapsing to a sharp corner when the radius is smaller than half the stroke width.
  - The tool rail flips the selected bundle horizontally or vertically, or rotates it by ±15°.
  - Arrow keys nudge the selected point, or the whole bundle (**Shift** ×10). **Delete** removes the point. **Esc** goes back to the Select tool, then deselects.
  - Undo and redo: **Ctrl/Cmd+Z** and **Shift+Ctrl/Cmd+Z**. **Ctrl/Cmd+S** saves.
- **Perspective** (per bundle) lets a bundle's width change along its path, so its lines and gaps narrow toward a vanishing point or fan out from it:
  - Give each point a **Width** (5–400%) in its *Turn* settings, or drag the bars beside the point on the canvas (**Shift** snaps to 5%). New turns take the width at the spot where you add them.
  - **Linear** taper makes straight stripes that converge like real perspective. **Smooth** eases from one width to the next, so stripes curve out like a flare.
  - **Aim at vanishing point** makes the widths follow one vanishing point that the whole design shares, so several bundles can converge on the same spot. Each point's width is proportional to its distance from the vanishing point, and updates live as you drag the crosshair on the canvas (**Alt** snaps to the grid), type its X/Y (click the crosshair, or *Vanishing point* under Layers' *Guides*, to select it), or move the bundle's turns. With a bundle aimed, changing one point's Width resizes the whole bundle and keeps its proportions. Turning aim off keeps the current widths as ordinary per-point widths.
  - **Reset widths** puts every point back to 100%. Turning Perspective off keeps the widths for later.
- **Mandrels** let you make precise bends by wrapping a bundle around a circle, like bending wire round a former:
  - Choose the **Mandrel** tool (or press **M**), then click on the canvas to place its center and drag outward to size it. A plain click places one at the last diameter. **Shift** snaps the diameter to 10px steps and **Alt** snaps the center to the grid. Select a mandrel (on the canvas, or under Layers' *Guides*) to type an exact **X**, **Y** and **Diameter**, or drag the square on its rim.
  - To wrap a bundle, drop one of its turns onto a mandrel; or select the bundle, then the mandrel, and use **Wrap** in the mandrel's settings (this bends at the turn nearest the mandrel, or adds one); or use **Wrap round nearest mandrel** in a turn's settings.
  - The inside edge of the innermost line hugs the mandrel exactly, so the curve inside the bend has the mandrel's diameter. Wraps of more than 90° are split over several turns, so a bundle can go most of the way round a mandrel. A bundle can run from one mandrel to the next for S-bends.
  - Wraps stay live. Move or resize the mandrel, move the turns either side, or change the stroke width or line count, and the bend follows. Dragging a wrapped turn moves its mandrel. **Other side** wraps the other way round, **Unwrap** lets go and keeps the shape, and **Delete wrap** removes the bend.
  - Moving, flipping or rotating the whole bundle carries its mandrels with it. If another bundle also uses a mandrel, the mandrel stays put and the moved bundle lets go of it.
  - Mandrels are guides: they are saved with the design but not exported. Deleting one keeps the shapes of the bundles wrapped round it.
- Export: download an `.svg` file, or copy the SVG code. Hidden bundles and mandrels are left out.
- Share: the link button beside **Export** (or **Copy share link** in the Export menu) copies a URL that opens an editable copy of the design, including mandrels, bundle names and hidden bundles. The whole design is compressed into the link itself ([js/shared/link.js](js/shared/link.js)), so nothing is uploaded and links don't expire; later edits need a new link. Opening one offers to save your unsaved work first.
- Your current design is autosaved in the browser. Until you save it, it has a generated placeholder name, shown in italics, which Save suggests. Save named designs from the Designs menu; *Open saved designs* lists them with previews, to open, rename or delete.

## Ribbons

A second generator, at https://bcullen.github.io/mandrel/ribbons/, for wide flowing ribbons cut into many touching bands of color. Each app links to the other in its top bar. They keep separate saved designs, but share your saved palettes and light or dark theme.

- **Randomize all** makes a composition of overlapping ribbons that fan out from a point just off the canvas.
- Click a ribbon to select it, and drag it to move it. A ribbon has 2–8 **stations** along its length, each with a round handle on either edge and a square one that moves both. **Double-click** the ribbon to add a station; **Delete** removes the selected one.
- With the **Hand** tool (H), drag anywhere to move all the ribbons as one. **Shift** keeps the move horizontal or vertical; **Alt** snaps to the grid. Hold **Space** to use it for a moment; **V** goes back to **Select**.
- The rail left of the canvas flips the selected ribbon horizontally or vertically, or rotates it by ±15°.
- For each station: its width (0 pinches the ribbon to a point), and **Twist here**, which turns the ribbon over.
- For each ribbon: the number of bands, how uneven their widths are, how far apart they stop at the end of the ribbon (**Stepped end**), and up to 24 colors that are blended across the bands. **Reshuffle** picks new widths and steps.
- With nothing selected: canvas size, background, and the outline round every band.
- Ribbons often run well past the canvas. **−** shows more of the space around it, to reach their far ends; **0** goes back.

Its code is in [ribbons/js/](ribbons/js/); what the two apps share is in [js/shared/](js/shared/) and [css/base.css](css/base.css).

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
