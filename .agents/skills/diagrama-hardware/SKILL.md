---
name: diagrama-hardware
description: >-
  Generates detailed SVG diagrams of hardware wiring, pinout and assembly (modules such as ESP-01,
  adapters, sensors, connectors, solder detail, component polarity) as standalone, self-explaining
  documentation files, not chat diagrams. Trigger when the user says "document the pinout", "make
  a wiring diagram", "draw the assembly", "diagram of adapter X", "how do I mount capacitor Y",
  "wiring scheme", "module pinout", "/diagrama-hardware", or right after a hardware decision is
  closed in the arduino-embarcado skill ("now document this in a diagram"). Covers typical
  microcontroller builds (SD card, DS3231 RTC, SSD1306 OLED, ESP-01). NOT for software
  architecture diagrams, flowcharts or diagrams shown inline in a chat: it is for physical wiring
  that has to live in an .svg/.png file.
---

# Hardware diagram — wiring, pinout and assembly

Generates `.svg` (+ `.png`) hardware documentation files. The file has to explain itself: no
supporting text next to it, no external legend. That is the opposite of a chat diagram: here the
detail budget is **inverted**.

## What this skill produces

An `.svg` with **one or more panels** in the same file:
- **Overview panel** — the whole module/board with the pin list on the side and the wiring.
- **Detail zoom panel(s)** — "what the VCC solder joint on the ESP-01 adapter looks like", "which
  capacitor leg goes to GND", a specific connector. As many as needed.

Then a rendered `.png` to paste into documents that cannot open SVG.

The example that motivated the skill: an ESP-01 adapter showing the module body plus a zoom of the
VCC/GND solder joint with the leg polarity marked.

## Flow

1. **Pull the hardware specs that already exist**: do not retype them. See "Where the specs come
   from" below.
2. **Decide the panels**: 1 overview + N zooms. Each panel is a `<g class="panel">` with an
   embedded title and legend.
3. **Build the geometry** following `references/layout-engine.md`: widths computed from the text,
   not estimated by eye; fixed margin; anti-overlap checklist.
4. **Apply the palette** from `references/palette.md`: wiring panel with a light (paper)
   background, chrome (title/legend/frame) in a dark theme; wires in their real physical colour
   (red = VCC, black = GND).
5. **Use the symbols** from `references/symbols.md` / `assets/symbols.svg`: resistor, polarized
   capacitor, LED, numbered header, module box with a side pin list, solder joint. Inline the
   `<symbol>` elements you use into the file itself (the SVG has to be standalone).
6. **Render + validate** with `scripts/render-diagram.mjs`: the script runs the **geometric
   self-check** (viewBox, overlap, an arrow crossing a box, height vs. lowest point) BEFORE
   generating the PNG. If the check fails, fix the SVG and run it again: do not deliver with a
   FAIL.
7. **Deliver** the `.svg` and the `.png`.

## Where the specs come from (do not retype hardware already decided)

If the pinout / the module / the mounting decision **is already in context**, because it came from
work in the `arduino-embarcado` skill or from one of its references, read it from there instead of
asking again:

| Source | What it has |
|---|---|
| current conversation (decision just closed) | pins, voltage, which bus |
| `arduino-embarcado/references/modules.md` | SD over SPI (11/12/13 + dedicated CS), DS3231 RTC over I2C |
| `arduino-embarcado/references/board-specifics.md` | real pins of ESP8266 / ESP32 / ATmega328P |
| `arduino-embarcado/references/persistence-sync.md` | device topology (sensor → RAM → SD → network module) |
| the project's own sketch and docs | the real firmware and the pin map in use |

Only ask for what cannot be found in those places (e.g. the exact value of a capacitor the user
has on the bench, the wire colour they want to use).

When `arduino-embarcado` closes a hardware decision, it can call this skill directly: *"document
the pinout of module X we just decided"*, and this skill builds the diagram from what is already
in context, without a new round of questions.

## References — load on demand

| File | When |
|---|---|
| `references/layout-engine.md` | **Always** — concrete geometry rules (what it keeps from chat diagram engines and what it inverts), anti-overlap checklist, box width formula |
| `references/palette.md` | **Always** — light panel background + dark chrome, wire colour table, polarity conventions (long/short leg, stripe, pin 1) |
| `references/symbols.md` | When drawing any component — what each `<symbol>` in `assets/symbols.svg` draws, pin anchors, how to parameterize |
| `references/pipeline.md` | When rendering — resvg-js first, magick as fallback, what the self-check covers, how to install the renderer |

## Rules that are not broken

- **The file explains itself.** Each panel has an embedded title and legend. Nobody should need
  text next to it to understand the diagram.
- **Box width comes from the text, not the eye.** Formula in `layout-engine.md`. Estimating leads
  to overlap.
- **viewBox height = lowest point + fixed margin.** Never guess the height. The script flags too
  much and too little slack.
- **No arrow crosses the inside of a box.** If the geometry forces it, detour with an L-shaped path
  at least 8px from the edge.
- **Pin/leg polarity when applicable**: electrolytic capacitor (long leg +, short leg −, stripe
  on the body marks −), LED, diode, regulator. See `palette.md`.
- **Wire colour is physical, not semantic**: red = VCC, black = GND, etc. (`palette.md`).
- **Standalone SVG**: no `<script>`, no external `<style>`, no `<foreignObject>`, no `<image>`.
  `<symbol>`/`<use>` only referencing ids in the same file.
- **Do not deliver with a FAIL in the self-check.** A WARN can pass with a justification; a FAIL
  gets fixed.
