# layout-engine — hardware diagram geometry

Concrete placement rules. All of them resolve to numbers, not adjectives: "wide enough" and
"adequate margin" are not rules, they are excuses for overlap.

## What it KEEPS from chat diagram engines

These still apply; the hardware diagram does not reinvent SVG mechanics:

- **Hand-written inline SVG**, native shapes (`rect`, `circle`, `line`, `polyline`, `path`),
  `<text>`. No library, no runtime, no external image.
- **viewBox sized by the content**, not by a preset. Choose W and H for the content.
- **Every arrow/wire labelled.** A wire without a label is "connected somehow". `TX`, `+5V`, `SDA`,
  `GND` is information.
- **Arrowheads are a `<marker>` or a `<polygon>`**, never an image. Internal fragment id.
- **Align to the grid.** A shared baseline and a uniform gap are what make a hand drawing look
  deliberate. An eyeballed offset looks like noise.
- **No `<script>`, `<style>`, `<foreignObject>` inside the SVG.** `<use href="#id">` only for an id
  in the same file.
- **No `--` inside `<!-- comment -->`**, not even as a separator rule
  (`<!-- ---------- 24V supply ---------- -->`). The `--` sequence inside a comment is forbidden by
  the XML spec, and resvg (a strict parser) rejects the whole file. To separate visually use
  `====` or `~~~~`: `<!-- ===== 24V supply ===== -->`.

## What it INVERTS (complexity budget the other way round)

A chat engine cuts detail to fit a reply. Here the file IS the documentation:

| Chat engine | Here |
|---|---|
| "1 diagram = 1 concept", one `<figure>` | **Several panels in the same file** — overview + N detail zooms |
| Max ~4 boxes, ~5-word captions | **No limit** — full pin list, component values, electrical safety note when it applies |
| `currentColor`, semantic colour by category, theme inherited from the page | **Real physical colour** (red=VCC, black=GND); light wiring panel, dark chrome (see `palette.md`) |
| Screen only, scaled by CSS | **Standalone file** — title and legend embedded in each panel; exports `.png` |
| Explanatory text goes in a caption outside the drawing | **It goes inside** — assembly note, polarity warning, soldering order sit in the panel |

## Grid and margin

- **Base grid: 8px.** Every box `x`, `y`, `width`, `height` is a multiple of 4 (ideally 8).
- **Outer margin: a fixed 24px** on every side. No content comes closer than 24px to the viewBox
  edge.
- **Gap between panels: 32px.** Between boxes inside a panel: **≥ 16px**.

## viewBox — computed, never guessed

Let `xR(e)` be the rightmost x of each element `e`, and `yB(e)` its lowest y:

| Element | `xR` | `yB` |
|---|---|---|
| `<rect>` | `x + width` | `y + height` |
| `<line>` | `max(x1, x2)` | `max(y1, y2)` |
| `<polyline>` / `<path>` (M/L/H/V only) | largest x of the points | largest y of the points |
| `<text>` | `x + estimated_width` (formula below) | `y + font-size × 0.25` (descent) |
| `<use>` of a symbol | `x + data-w` | `y + data-h` |

Then:

```
viewBox W = ceil( max over all elements of xR ) + 24
viewBox H = ceil( max over all elements of yB ) + 24
```

The script's self-check flags:
- **FAIL** if any element has `xR > W` or `yB > H` (content cut off).
- **WARN** if `W - maxXR > 48` or `H - maxYB > 48` (slack = height/width guessed too large).

## Box width — comes from the text

Never estimate by eye. For each box with text:

```
charAdv = font-size × 0.60   if the font is monospace   (class="mono" or a mono family on the root)
charAdv = font-size × 0.52   if it is sans-serif
textWidth = (number of characters of the longest line) × charAdv
width  = 12 + textWidth + 12            (12 of padding on each side)
height = 10 + (number of lines × font-size × 1.35) + 10
```

A side pin list counts as text: the longest line is `NN  PIN_NAME  function`.

Use a **monospace font** for pin lists and component values: column alignment comes for free and
the width estimate is more reliable.

## Anti-overlap checklist (the script checks it, but draw with it in mind)

Mark elements with a `class` so the checker knows what is what:
`class="panel"`, `class="box"`, `class="wire"`, `class="pin"`, `class="label"`.
A `<text>` that belongs to a box gets `data-owner="<box id>"`.
Every `<use>` gets `data-w` and `data-h` with the area the symbol occupies.

1. **Box × box** — the bounding boxes of two `class="box"` never cross. Gap ≥ 16px.
   → FAIL if they cross.
2. **Wire × box** — no `class="wire"` segment goes through the *inside* of a `class="box"`.
   Touching the edge at a pin point is OK; crossing (in one side, out the other) is not.
   → FAIL. Fix: an L-shaped route with an orthogonal `<polyline>`/`<path>`, at least 8px from the
   edge.
3. **Label × someone else's box** — the estimated bbox of a `class="label"` does not cross a box
   that does not own it (`data-owner`). → WARN (the estimate is approximate; check the PNG).
4. **Label × label** — two labels do not overlap. → WARN.
5. **Wires start and end only at pins** — every `class="wire"` starts and ends at a
   `class="pin"` (`<circle>`) or at a symbol pin anchor. → WARN if a loose end does not hit a pin.
6. **Arrowhead inside the viewBox** — the tip (marker) cannot be < 8px from the edge.

## Anatomy of a panel

```
<g class="panel" data-w="W" data-h="H" transform="translate(px,py)">
  <rect class="panel-bg" .../>                     <!-- light background of the wiring panel -->
  <rect class="panel-frame" .../>                  <!-- thin frame, dark chrome -->
  <text class="panel-title">ESP-01 adapter — body</text>
  <!-- components, wires, pins -->
  <g class="legend" transform="translate(...)">    <!-- embedded legend, panel corner -->
     <line class="wire" .../><text class="label">VCC 3V3</text>
     ...
  </g>
</g>
```

A detail zoom panel is the same `<g class="panel">`, only smaller and with a larger scale for its
content (draw the numbers bigger; do not use `transform="scale()"`, which thickens strokes in a
strange way; redraw in larger coordinates).
