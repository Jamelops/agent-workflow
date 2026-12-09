---
name: arduino-embarcado
description: >-
  Reviews and writes C/C++ for Arduino and embedded microcontrollers (AVR/ATmega328P, ESP8266,
  ESP32), applying good practices that prevent subtle hardware bugs and the mistakes LLMs make most
  in this domain: hallucinated APIs or libraries, accidental recursion, buffer and integer
  overflow. Trigger ALWAYS when the work involves a .ino sketch, Arduino/ESP code, an ISR or
  interrupt, millis()/delay(), a firmware state machine, reading a sensor, PROGMEM/F(), an SD card
  on an embedded board, a DS3231 RTC, an OLED display, SSD1306, U8x8, U8g2, or a watchdog. Also
  trigger when reviewing any microcontroller .ino, .cpp or .h before flashing it to the board.
  Does NOT cover network, cloud, credential or API security: that is the security-review skill.
---

# Arduino and embedded — reviewing and writing firmware

Goal: apply embedded good practices that prevent subtle, hardware-specific bugs, and guard
against the mistakes LLMs make most often in this domain (non-existent APIs or libraries,
accidental recursion, overflow). The domain punishes mistakes hard: a 2 KB stack, no stack trace,
a bug that only appears on the board after hours.

## How to use

- When reviewing or writing: apply the **Hard rules** and the **Preferred patterns** below.
- Before delivering any code: run the **Pre-flight**. It is not optional; it is what keeps this
  skill grounded.
- Load the right `references/` file for the job (list at the end). The body here applies every
  time; the detail per board and per module lives in the references.
- **Network / cloud / credentials / tokens / API keys / whatever carries data → stop and call
  `security-review`.** This skill covers only the non-blocking *mechanics* of connecting, not
  security.
- How much of the persistence pattern to apply → calibrate with `arquitetura-proporcional`. A
  hobby blink does not need a multi-day sync queue.

## Hard rules — rewrite automatically, or flag and explain

1. **No `delay()` outside `setup()`.** Waiting becomes `millis()` + FSM (skeleton below).
   - **Rewrite automatically** when the `delay()` is a blocking wait in steady-state logic.
   - **Only flag it** (do not change it without your confirmation) in 3 named cases: (a) very
     short debounce or settling, ≲10 ms; (b) a bring-up sketch or bench test explicitly labelled
     as such; (c) ESP8266, where a short `delay()` is the very yield mechanism that feeds the
     soft WDT.
2. **No `malloc` / `realloc` / `new` / `String` / `delay()` / `yield()` / `Serial` inside an
   ISR.** An ISR is very short: set a `volatile` flag, enqueue a byte, and leave. The `Serial` ban
   is unconditional: even a short `Serial.print` can block waiting for the TX buffer to drain, and
   `Serial.read` depends on an interrupt that does not run nested. (If a real exception ever shows
   up, it enters here as a named case, like rule 1; it does not go back to a loose adjective such
   as "heavy".)
3. **Every variable shared between an ISR and the loop is `volatile`.** `volatile` guarantees a
   re-read, **not** atomicity — see rule 4.
4. **Reading a multi-byte (16/32-bit) variable shared with an ISR:**
   - **8-bit AVR:** wrap it in `noInterrupts()` / `interrupts()`: copy to a local inside the
     window, leave, use the copy. Without that, the ISR can fire in the middle of reading 2 bytes
     and you read half old, half new.
   - **ESP32:** `portMUX_TYPE` + `portENTER_CRITICAL(&mux)` / `portEXIT_CRITICAL(&mux)` in the
     loop and the `_ISR` variant in the ISR. Dual-core: `volatile` alone is not enough for a
     compound operation nor for 64 bits.
   - **ESP8266:** reading a `uint32_t` is atomic on the bus, so `volatile` is enough for 32 bits or
     less. Larger than that, it is not.
5. **Always `{}`**, even for a one-line block (BARR-C 1.3). `if (x) foo();` becomes
   `if (x) { foo(); }`.
   - **Rewrite automatically** in new code, and in existing code that already mixes both styles.
   - **Only flag it** (no style diff) when the file already applies a one-line guard-clause /
     early-exit pattern consistently (`if (x) return;`, `if (!active) continue;`,
     `for (...) if (cond) n++;`). Point out the rule once and let the user decide; pure-style
     churn in firmware that already runs is not worth the review risk.
6. **Explicit-width types** (`uint8_t`, `int16_t`, `uint32_t`, …) when the range matters. No
   generic `int` "just because": `int` is 16 bits on AVR and 32 bits on ESP; do not count on either.
7. **Zero hardcoded credentials** (WiFi password, token, API key) in versioned code. Found one →
   stop, call `security-review`, do not commit.
8. **Watchdog per board:**
   - **ESP32:** a steady-state `delay()` becomes `vTaskDelay(pdMS_TO_TICKS(ms))` (equivalent to
     `ms / portTICK_PERIOD_MS`); a tight polling loop uses `taskYIELD()` or `vTaskDelay(1)` so it
     does not trip the Task Watchdog.
   - **ESP8266:** there is no FreeRTOS, so `vTaskDelay` does not exist. Use `yield()` (or a short
     `delay()`) in any loop that runs more than a few ms without returning to `loop()`, otherwise
     the soft WDT resets.
   - **AVR:** `<avr/wdt.h>`, `wdt_enable(WDTO_2S)` + `wdt_reset()` in the loop. A silent reset
     teaches nothing — see Preferred patterns, "Watchdog with a cause".

## Preferred patterns — apply by default, do not block

- **`switch/case` FSM + `millis()`** for any time-dependent or multi-state logic.
- **Time window by subtraction:** `(millis() - t_mark) >= INTERVAL`, never `==`. It protects
  against the `millis()` overflow (~49.7 days). Store timestamps as `uint32_t`.
- **`F()` / `PROGMEM`** for fixed strings (Serial, LCD), so they do not sit in SRAM. On AVR it is
  mandatory in practice; on ESP it helps less, but still counts.
- **Static `char[]`** instead of `String`. To build text, `snprintf(buf, sizeof(buf), ...)`.
- **Non-blocking WiFi:** never `while (WiFi.status() != WL_CONNECTED) { delay(500); }`. Connect
  and reconnect through an FSM: check `WiFi.status()` every N seconds, call `WiFi.begin()` /
  `WiFi.reconnect()` spaced in time, with backoff. Everything beyond the connection mechanics
  (what is transmitted, credentials, TLS) → `security-review`.
- **Watchdog with a cause:** enable the WDT and, at boot, read the cause of the last reset
  (`MCUSR` on AVR, `ESP.getResetReason()` on ESP8266, `esp_reset_reason()` on ESP32) and show it as
  a blink code or a diagnostic flag. Without it you do not know whether it reset because of the
  watchdog, a brownout or a panic.

### FSM + millis() skeleton — the pattern that replaces delay()

```cpp
enum class State : uint8_t { IDLE, WAITING, ACTIVE };
static State state = State::IDLE;
static uint32_t t_mark = 0;
const uint32_t WAIT_MS = 1000;

void loop() {
  const uint32_t now = millis();
  switch (state) {
    case State::IDLE: {
      if (trigger()) {
        t_mark = now;
        state = State::WAITING;
      }
      break;
    }
    case State::WAITING: {
      if (now - t_mark >= WAIT_MS) {   // subtraction, never ==
        state = State::ACTIVE;
      }
      break;
    }
    case State::ACTIVE: {
      // action
      state = State::IDLE;
      break;
    }
  }
}
```

## Pre-flight — MANDATORY before delivering code

Go item by item, **in the summary to the user, not "in your head"**. Documented rules are not
followed reliably while writing; re-reading is what enforces them.

**A. Re-read the Hard rules against the code you wrote.** One by one. Do not trust that you
remembered.

**B. Anti-hallucination checklist — LLMs get this domain wrong in a specific way:**

1. **Does every function / library / constant exist in the official docs of THIS board, THIS
   library, THIS version?** The ESP32 `WiFi.h` ≠ the ESP8266 one ≠ WiFiNINA. `SD` ≠ `SdFat`.
   `RTClib` has `DateTime`, not `DateTime::fromUnix`. If unsure, say *"I did not confirm that `X`
   exists in `lib@version`, send me the header or the link"*: **never fill the gap by analogy with
   another library.**
2. **Does any new function call itself, directly or indirectly, unintentionally?** Accidental
   recursion blows the AVR stack (2 KB) without warning. Check every new function: does it appear
   in its own body? Does it call something that calls it back?
3. **Does every buffer / array have a size check before writing?** `strcpy` → `strlcpy` /
   `snprintf`; index validated against the size; `Serial.readBytes` with a limit. An overflow on
   AVR corrupts the neighbouring variable, it does not segfault: the bug shows up far from its
   cause.
4. **Does every arithmetic that can grow have a wide enough type?** A `uint8_t` that goes past
   255; `millis() * something`; a sum of several 10-bit ADC readings in an `int8_t`; `a * b`
   computed in 16 bits before becoming `uint32_t`. Promote the type, or cast before the operation:
   `(uint32_t)a * b`.

**C. Say which `references/` you consulted** (or why none was needed).

If an item does not pass: fix it before delivering, or mark it explicitly
`PENDING: could not confirm item N`.

## References — load according to the job

- **`references/board-specifics.md`** — load **when you know the target board, or when touching
  an ISR, timing or memory.** AVR × ESP8266 × ESP32 differences: execution model, `IRAM_ATTR`,
  atomic reads, `delay`/`yield`/watchdog, memory map, cause of the last reset.
- **`references/modules.md`** — load **when the code touches an SD card or an RTC.** The
  open→write→`close()` pattern on SD, the SPI CS map, `rtc.lostPower()`, "day" reset by comparing
  the RTC day.
- **`references/display.md`** — load **when the code touches an OLED/LCD display.** Choosing a
  library by RAM budget, the redraw-only-on-transition pattern, the confirmed U8x8 API.
- **`references/persistence-sync.md`** — load **when designing periodic local persistence +
  synchronization with a server.** The delta-based pattern validated on a real counting device:
  RAM counter on the fast path, periodic checkpoint, multi-day pending queue, idempotency on
  `date + period + device_id`.
- **`references/tooling.md`** — load **if the project has a `platformio.ini`.** `pio check`
  (cppcheck + clang-tidy) as a gate, and unit tests of pure logic (an extracted FSM) with Unity.

## Documenting wiring or pinout in a diagram

Closed a hardware decision here (pin map, which bus, how to mount a module, a soldering detail)
and want to record it as a standalone SVG diagram? Invoke the **`diagrama-hardware`** skill:
*"document the pinout of module X we just decided"*. It reads the specs from the current context
and from this skill's `references/` (modules.md, board-specifics.md, persistence-sync.md), without
asking for them again. It is not for flowcharts or software architecture diagrams.
