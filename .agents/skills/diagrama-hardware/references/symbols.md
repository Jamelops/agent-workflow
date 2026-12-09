# symbols — reusable symbol library

Source: `assets/symbols.svg`. **Copy the `<symbol>` elements you use into the `<defs>` of your
diagram**: the final SVG is standalone and cannot reference the external file.

Usage rule: `<use href="#sym-X" x="PX" y="PY" width="INTRINSIC_W" height="INTRINSIC_H"
class="..." data-w="INTRINSIC_W" data-h="INTRINSIC_H"/>`. Use it at its intrinsic size so the pin
anchors line up by simple addition: `global_pin = (PX + ax, PY + ay)`.

## Primitives in `assets/symbols.svg`

| id | Size | Anchors (intrinsic) | Polarity | Notes |
|---|---|---|---|---|
| `sym-resistor` | 60×16 | A `(0,8)` · B `(60,8)` | — | IEC box; inherits `currentColor` |
| `sym-cap-ceramic` | 30×36 | L `(10,36)` · R `(20,36)` | — | no polarity |
| `sym-cap-electrolytic` | 40×52 | POS `(14,52)` · NEG `(26,44)` | **long + leg (x=14), short − leg (x=26), stripe marks −** | POS already red, NEG black |
| `sym-led` | 40×52 | ANODE `(14,52)` · CATHODE `(26,44)` | **long anode + (x=14)**, bar on the cathode | triangle points A→K |
| `sym-diode` | 60×16 | ANODE `(0,8)` · CATHODE `(60,8)` | **stripe = cathode (right)** | filled with `currentColor` |
| `sym-pin` | 12×12 | centre `(6,6)` | — | generic round pin |
| `sym-pin1` | 12×12 | centre `(6,6)` | — | **pin 1** (square) — header/module orientation |
| `sym-solder-good` | 44×44 | top leg `(22,6)` · pad `(22,34)` | — | detail zoom: smooth fillet |
| `sym-solder-cold` | 44×44 | top leg `(22,6)` · pad `(22,34)` | — | detail zoom: tall blob, bad contact |

Surround every `<use>` of a polarized component with a `class="label"` `+` / `−` close to the
right pin, on top of what the symbol already shows: deliberate redundancy.

## Pattern: module box with a side pin list (the ESP-01 adapter pattern)

Not a `<symbol>`: it is a composed group. Base snippet (adjust `W`/`H`/lines):

```xml
<g class="module" transform="translate(PX,PY)">
  <!-- body -->
  <rect class="box" x="0" y="0" width="W" height="H" rx="6"
        fill="#eef1f7" stroke="#3a4152" stroke-width="2"/>
  <rect x="0" y="0" width="W" height="22" rx="6" fill="#3a4152"/>
  <text class="label" data-owner="mod-esp01" x="10" y="15" font-size="12"
        font-family="monospace" fill="#e8ecf4">ESP-01 (ESP8266)</text>
  <!-- chamfer / antenna side, so it is not mounted backwards -->
  <path d="M W-14 0 L W 0 L W 14 Z" fill="#c9a24a"/>

  <!-- row of pins on the left: pin 1 square, the rest round -->
  <use href="#sym-pin1" x="-6" y="34"  width="12" height="12" class="pin" data-w="12" data-h="12"/>
  <use href="#sym-pin"  x="-6" y="54"  width="12" height="12" class="pin" data-w="12" data-h="12"/>
  <use href="#sym-pin"  x="-6" y="74"  width="12" height="12" class="pin" data-w="12" data-h="12"/>
  <use href="#sym-pin"  x="-6" y="94"  width="12" height="12" class="pin" data-w="12" data-h="12"/>

  <!-- pin list: the longest line sets the box width (layout-engine.md) -->
  <text class="label" data-owner="mod-esp01" x="14" y="44" font-size="11" font-family="monospace" fill="#1a1d24">1  GND    ground</text>
  <text class="label" data-owner="mod-esp01" x="14" y="64" font-size="11" font-family="monospace" fill="#1a1d24">2  GPIO2  free / boot HIGH</text>
  <text class="label" data-owner="mod-esp01" x="14" y="84" font-size="11" font-family="monospace" fill="#1a1d24">3  GPIO0  LOW = flash mode</text>
  <text class="label" data-owner="mod-esp01" x="14" y="104" font-size="11" font-family="monospace" fill="#1a1d24">4  RX     3V3! 5V level burns it</text>
</g>
```

Rules of the pattern:
- Pin 1 is always `sym-pin1` (square). Number them all.
- The **longest line of the list** sets the width: `W = 14 + (chars × font-size × 0.60) + 12`
  (monospace font). Add the row of pins on the left to the bounding box (`data-w` of the group).
- Module header with the name + the chip variant.
- Mark the physical orientation (chamfer, antenna side, pin 1 dot) to avoid mounting it mirrored.
- A voltage note on the pin's own line when it is a risk (`RX 3V3! 5V level burns it`).

## Pattern: power rails (breadboard)

```xml
<g class="rails" transform="translate(PX,PY)">
  <line class="wire" x1="0" y1="0"  x2="L" y2="0"  stroke="#cc0000" stroke-width="3"/>
  <line class="wire" x1="0" y1="10" x2="L" y2="10" stroke="#1a1a1a" stroke-width="3"/>
  <text class="label" x="-4" y="4"  font-size="11" font-family="monospace" fill="#cc0000" text-anchor="end">+</text>
  <text class="label" x="-4" y="14" font-size="11" font-family="monospace" fill="#1a1a1a" text-anchor="end">–</text>
</g>
```

## Arrowhead (marker) — paste it into `<defs>`

```xml
<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7"
        orient="auto-start-reverse">
  <path d="M 0 0 L 10 5 L 0 10 z" fill="#3a4152"/>
</marker>
```
Use it with `marker-end="url(#arrow)"`. Power wires normally do **not** get an arrowhead (they
have no direction); keep the arrow to show current direction, assembly order, or "look here"
pointing at the zoom.
