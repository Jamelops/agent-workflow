# palette — colour, theme and polarity

## Theme: light wiring panel, dark chrome

The goal is real physical wire colours **and** a dark theme. A black wire (GND) on a black
background disappears. Resolution: **the panel where the wiring is drawn has a light, paper-like
background; the chrome (title, legend, frame, file background) is dark.** A black wire reads
directly on the light panel, and the file still has a dark look.

| Element | Colour | Note |
|---|---|---|
| File background (outside the panels) | `#12151d` | dark chrome |
| `panel-bg` (inside the wiring panel) | `#f4f1e8` | paper/breadboard, matte |
| `panel-frame` (panel frame) | `#3a4152` stroke 1.5 | |
| `panel-title` | `#e8ecf4` on the chrome, or `#1a1d24` if the title sits inside the light panel | contrast ≥ 7:1 |
| Legend text (on the chrome) | `#c9d1e0` | |
| Text inside the light panel (pin label, value) | `#1a1d24` | |
| Light grid/guide inside the panel | `#e0dccb` stroke 1 | optional |

Minimum contrast: normal text ≥ 4.5:1, title ≥ 7:1. `#1a1d24` on `#f4f1e8` gives ~13:1, plenty of
margin to read without zooming.

## Wire colour (physical, on the light panel)

Bench convention. The user may ask to change it to match the wires they have.

| Net | Colour | Hex | Stroke |
|---|---|---|---|
| VCC / generic +V | red | `#cc0000` | 3 |
| +5V | red | `#cc0000` | 3 |
| +3V3 | orange | `#e06600` | 3 |
| GND / 0V | black | `#1a1a1a` | 3 |
| Generic digital signal | green | `#1a7a3c` | 2.5 |
| I2C SDA | blue | `#1560bc` | 2.5 |
| I2C SCL | dark yellow | `#b58900` | 2.5 |
| SPI MOSI | green | `#1a7a3c` | 2.5 |
| SPI MISO | purple | `#7b3fa0` | 2.5 |
| SPI SCK | blue | `#1560bc` | 2.5 |
| SPI CS / SS | orange | `#e06600` | 2.5 |
| UART TX | green | `#1a7a3c` | 2.5 |
| UART RX | grey | `#6b6b6b` | 2.5 |
| Analog | brown | `#8a5a2b` | 2.5 |

Every wire gets a `class="label"` with the net name near one of its ends. Colour does not replace
the label: the file has to be readable by a colour-blind person too.

## Polarity — always mark it when the component has it

### Electrolytic / tantalum capacitor
- **Long leg = + (anode).** Short leg = − (cathode).
- **The stripe on the body marks −** (on an aluminium electrolytic). On a tantalum, the mark on
  the body is the **+**.
- Draw the two legs with really different lengths (the long one ~1.4× the short one), the stripe on
  the − side, and `class="label"` `+` and `−` at the right points.
- Symbol: `cap-electrolytic` in `symbols.md`.

### LED
- **Long leg = anode (+).** Short leg + the flat side of the package = cathode (−).
- `led` symbol: the triangle points from + to −, bar on the cathode.

### Diode
- **Stripe on the body = cathode (−).** Conventional current enters through the anode and leaves
  through the cathode (the stripe side).

### Regulator / TO-220 / TO-92
- Number the pins and state the function of each (e.g. 7805 TO-220 = 1 IN, 2 GND, 3 OUT, but
  confirm the package, it varies). Never "by analogy".

### Pin header / module
- **Pin 1 with a square pad**, the rest round. Visible numbering.
- An ESP-01-type module: show the orientation (chamfer / antenna side) so it is not mounted
  backwards.

## Electrical safety note — include it when it applies

A hardware diagram can carry a warning that a chat diagram would not:
- "ESP-01 is 3V3: a 5V logic level on RX burns the pin."
- "A reversed electrolytic capacitor bulges or bursts: check the stripe before powering up."
- "Do not power the servo from the module's 3V3 output: the inrush current brings the regulator
  down."
- Soldering order when it matters (e.g. solder the header before the heat-sensitive IC).

Put it as a `class="label"` in a corner of the panel, or in a highlighted `class="box"` note box
(background `#fff3d6`, border `#e0a800`).
