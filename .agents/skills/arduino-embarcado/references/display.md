# Display — OLED SSD1306 (and similar)

Load when the code touches an OLED/LCD display over I2C or SPI.

## The RAM budget decides the library, before anything else

- SSD1306 128x64: the controller has its own 1 KB of GDDRAM (video memory). "Full buffer"
  libraries (Adafruit_SSD1306+GFX, U8g2 `_F_` mode) keep a COPY of that 1 KB in the
  microcontroller's RAM. On the ATmega328P (2 KB total) that is HALF of the available SRAM,
  competing directly with the main FSM's cycle structs, counters and debounce buffers.
- If the project only needs TEXT (no custom icon, free-form graphics or animation): use `U8x8`
  (the companion library of U8g2, pure text mode). It writes straight to the controller, **0 bytes
  of buffer in the MCU's RAM**, which removes the budget problem entirely. The skill's default for a
  status panel.
- If free-form graphics are needed in the future: U8g2 has an intermediate "page buffer" mode
  (`_1_`/`_2_`), 128 or 256 bytes instead of 1024, at the cost of drawing in several passes
  (`firstPage()`/`nextPage()`). Only move up to the full buffer (`_F_`) if the board has RAM to
  spare (an ESP32, for example).

## Confirmed API (U8x8, text mode) — do not invent methods by analogy

```cpp
#include <U8x8lib.h>
#include <Wire.h>

U8X8_SSD1306_128X64_NONAME_HW_I2C u8x8(/* reset=*/ U8X8_PIN_NONE);

void setup() {
  u8x8.begin();
  u8x8.setFont(u8x8_font_chroma48medium8_r);
}
```

- `u8x8.begin()` — initializes.
- `u8x8.setFont(font_name)` — u8x8 fonts are monospaced, on an 8x8 px grid.
- `u8x8.drawString(col, row, "text")` — draws a string at a cell position (tile coordinates, not
  pixels).
- `u8x8.clearLine(row)` — clears a single line; prefer it to `u8x8.clear()` (which clears the
  whole screen) when only one line changes, to avoid a visible blank-screen flash on every update.
- `U8X8_SSD1306_128X64_NONAME_HW_I2C` is the real constructor for hardware I2C on AVR. Confirm the
  exact constructor on the u8g2 wiki before using an SPI or software-I2C variant: the names change
  by interface and are not obvious by analogy (e.g. `_SW_I2C` has a different parameter signature
  from `_HW_I2C`).

## Hard rule: redraw only on a state transition, never every loop

Same principle as the hard rules for I/O (SD) and the watchdog in the skill: redrawing the display
on EVERY loop, even with buffer-less U8x8, is still bus I/O on every pass for no reason. Pattern:

```cpp
if (current_state != displayed_state) {
  drawState(current_state);
  displayed_state = current_state;
}
```

## I2C shared with the RTC

An SSD1306 OLED (0x3C, or 0x3D if ADDR is high) and a DS3231 (0x68) share the same I2C bus (A4/A5
on AVR) with no address conflict: no separate bus or mux is needed. See `modules.md` for the RTC
rules.
