# pipeline — render and self-check

## Renderer availability (checked on the author's Windows machine, 2026-09-03)

| Tool | Status | Role |
|---|---|---|
| `rsvg-convert` | **not installed** | — |
| `resvg` (standalone binary) | **not installed** | optional fallback |
| Node.js | **v24** present | base of the pipeline |
| `npx @resvg/resvg-js-cli` | **works without installing** (npx downloads it; `--help` tested) | **primary renderer** |
| ImageMagick 7 (`magick`) | present; renders SVG but prints `WARNING: Invalid UTF-8 … pango` | fallback (shapes OK, text fragile) |
| Python 3.14 | present, **without** cairosvg | — |

Result: neither rsvg-convert nor resvg was on the machine; the practical answer is `resvg-js`
through `npx` (no permanent install, Node already exists) with `magick` as a safety net.

## Run

```bash
node .agents/skills/diagrama-hardware/scripts/render-diagram.mjs  my-diagram.svg
# → runs the self-check and, if there is no FAIL, generates my-diagram.png (1600px)

node .../render-diagram.mjs my-diagram.svg output.png --width 2200
node .../render-diagram.mjs my-diagram.svg --no-render     # check only
node .../render-diagram.mjs my-diagram.svg --force         # generate the PNG even with a FAIL (inspection)
node .../render-diagram.mjs my-diagram.svg --json          # check as JSON
```

Exit codes: `0` clean or only WARN · `2` has a FAIL · `3` file/parse error · `4` no renderer ·
`5` a renderer ran but rejected the SVG.

**Expected flow:** run → read the report → if FAIL, fix the SVG (not the script) → run again →
deliver only with exit 0 (or exit 2 with a justified WARN, never with a geometric FAIL).

## What the self-check covers

It follows the rules in `references/layout-engine.md`. Summary of what the script checks:

**FAIL** (fix before delivering):
- Any element leaves the viewBox (`x2 > W`, `y2 > H`, or negative): content cut off.
- A `class="box"` overlaps another `class="box"`.
- A `class="wire"` (line / polyline / M-L-H-V path) goes through the *inside* of a `class="box"`
  (a rectangle inset by 2px, so a pin on the edge does not count): it has to detour with an
  L-shaped route.
- A meaningful element (box, component, detail, panel title) leaks out of its own panel.

**WARN** (check the PNG, can pass with a justification):
- viewBox slack > 48px on one axis: height/width guessed too large (the script states the right
  value).
- A gap between boxes ≥ 0 and < 16px.
- A `class="label"` falls on a `class="box"` that is not its `data-owner` (text estimate).
- Two labels overlap.
- A `class="wire"` end does not hit any `class="pin"` nor a box edge (6px tolerance).
- An arrowhead (`marker-end`) less than 8px from the viewBox edge.
- A `path` with a curve used as a wire (convention: connectors are M/L/H/V only).

## Checker limits (know them so you do not trust it blindly)

- **Translate-only.** It only understands `transform="translate(x,y)"` on `<g>`. `scale()` /
  `rotate()` on a group with a checked element inside → the bbox comes out wrong. Draw zooms in
  larger coordinates, not with `scale()`.
- **Text width is estimated** (`chars × font-size × 0.60` mono / `× 0.52` sans). It is off for a
  proportional font with many `i`/`m`. That is why label→box is a WARN, not a FAIL.
- **Content of `<defs>`/`<symbol>`/`<marker>` is ignored**: what matters is the `<use>` (with
  `data-w`/`data-h`) and the loose elements in the body.
- It does not validate colour, contrast, nor whether the pinout is *correct*: only geometry.

## Fonts in resvg-js

resvg uses system fonts by default. For predictable text, stay with common families
(`monospace`, `DejaVu Sans Mono`, `Consolas`, `Arial`, `DejaVu Sans`). If the text comes out in
the wrong font, force it: `--font-monospace-family "Consolas"` / `--font-sans-serif-family "Arial"`
on the command (you can edit the `tries` array in the script, or run resvg-js by hand).

## If you need more fidelity

- `npm i -g @resvg/resvg-js-cli` pins the version and avoids the npx download every time.
- Standalone `resvg` binary: releases of `linebender/resvg` (one executable, no dependencies); the
  script already tries `resvg` as the second option.
- `rsvg-convert`: through `scoop install librsvg` or MSYS2
  (`pacman -S mingw-w64-x86_64-librsvg`).
