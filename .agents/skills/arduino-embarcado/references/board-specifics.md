# Board specifics — AVR × ESP8266 × ESP32

Load when you know the target board, or when touching an ISR, timing or memory. The SKILL.md hard
rules depend on which of these three is the target.

## Quick table

| | AVR (ATmega328P) | ESP8266 | ESP32 |
|---|---|---|---|
| Execution | 1 loop, no RTOS | 1 cooperative loop, no RTOS | FreeRTOS, 2 cores |
| Typical SRAM | 2 KB | ~80 KB usable | ~320 KB (+ optional PSRAM) |
| `int` | 16 bits | 32 bits | 32 bits |
| `delay()` outside setup | forbidden (busy-wait) | short is OK (it is the yield) | becomes `vTaskDelay` |
| Needs `yield()` in a long loop? | no real yield exists | **yes**, otherwise the soft WDT resets | `taskYIELD()` / `vTaskDelay(1)` |
| ISR needs an attribute? | no | `IRAM_ATTR` | `IRAM_ATTR` |
| Atomic read of an ISR variable | `noInterrupts()`/`interrupts()` | `volatile` is enough up to 32 bits | `portMUX` + critical section |
| Cause of the last reset | `MCUSR` (bit `WDRF`) | `ESP.getResetReason()` | `esp_reset_reason()` |
| Watchdog | `<avr/wdt.h>` manual | soft (~3.2 s) + hard (~8 s) | Task WDT on loopTask |

## ISR per board

**AVR:**
- `attachInterrupt(digitalPinToInterrupt(pin), fn, RISING|FALLING|CHANGE)` or `ISR(VECTOR)`
  directly.
- `fn` is `void fn(void)`. No `Serial`, no `delay`. `millis()` does **not** advance inside the ISR
  (the timer 0 overflow that increments `millis` is itself an ISR and does not run nested): you can
  read it, do not count on it moving.
- Shared multi-byte values: a `noInterrupts()` / copy / `interrupts()` window.

**ESP8266:**
- The handler needs `IRAM_ATTR` (`ICACHE_RAM_ATTR` on old cores), otherwise it crashes when
  serving the interrupt while the flash is busy.
- Very short. Nothing that calls unmarked code in flash.

**ESP32:**
- Handler with `IRAM_ATTR`. It can run on the core opposite to `loop()`.
- `portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;`
  ISR: `portENTER_CRITICAL_ISR(&mux); ...; portEXIT_CRITICAL_ISR(&mux);`
  loop: `portENTER_CRITICAL(&mux); ...; portEXIT_CRITICAL(&mux);`
- `volatile` alone does not protect `counter++` (read-modify-write) nor a `uint64_t`.

## delay / yield / watchdog per board

**AVR:**
- `delay()` is a busy-wait; the internal `yield()` is an empty stub (unless you define one).
  Hence the hard rule: `delay()` outside `setup()` always becomes `millis()` + FSM.
- Watchdog: `#include <avr/wdt.h>`, `wdt_enable(WDTO_2S)` in `setup()`, `wdt_reset()` on every
  pass of the loop. If one iteration can take more than 2 s, the design is wrong: do not raise the
  timeout, break up the iteration.
- Reset cause: read `MCUSR` very early in `setup()`, save it in a variable, clear it
  (`MCUSR = 0;`). Bit `WDRF` set = it came from the watchdog. Optiboot may clear `MCUSR` before
  your code runs; if you need 100% reliability, save it through a variable in a `.noinit` section
  plus a routine in `.init3` (naked). For a "did it fall because of the watchdog?" diagnosis, the
  simple approach is usually enough.

**ESP8266:**
- Soft WDT ~3.2 s (maskable with `ESP.wdtDisable()`; do not do it), hard WDT ~8 s (not maskable,
  guaranteed reset).
- `yield()` and `delay(0)` feed the soft WDT and run the WiFi/TCP stack. Any `for`/`while` that
  processes a lot without returning to `loop()` needs a `yield()` in the middle.
- `ESP.getResetReason()` returns a string ("Software Watchdog", "External System", "Power on", …);
  `ESP.getResetInfoPtr()` gives the struct with more detail.

**ESP32:**
- In Arduino-ESP32, `delay()` already calls `vTaskDelay`, so `delay(100)` in `loop()` does not
  block the scheduler. Still, for a steady-state wait prefer an explicit
  `vTaskDelay(pdMS_TO_TICKS(ms))` and an FSM, so the task is not held for nothing.
- A tight polling loop (waiting for a pin to change): `taskYIELD()` or `vTaskDelay(1)` on each pass,
  otherwise the `loopTask` Task Watchdog fires (`esp_task_wdt` / "Task watchdog got triggered").
- `esp_reset_reason()` → enum: `ESP_RST_POWERON`, `ESP_RST_SW`, `ESP_RST_PANIC`,
  `ESP_RST_INT_WDT`, `ESP_RST_TASK_WDT`, `ESP_RST_BROWNOUT`, `ESP_RST_DEEPSLEEP`.
  **`ESP_RST_BROWNOUT` is a weak power supply or a bad cable, not a code bug**: do not spend hours
  debugging firmware when it is the regulator.

## Memory per board

**AVR ATmega328P:** 2 KB SRAM, 32 KB flash, 1 KB EEPROM.
- `F("text")` and `PROGMEM` for every constant string: each literal in SRAM eats from the 2 KB
  budget.
- The heap is dangerous: the stack grows down, the heap grows up, and when they meet there is
  silent corruption (no immediate crash). Avoid `String`, `malloc`, `new`.
- A static `char buf[N]` sized for the worst case; `snprintf` always with `sizeof(buf)`.

**ESP8266:** ~80 KB usable RAM, a real working heap.
- `String` works but fragments the heap over long use (a device that stays on for months): still
  prefer `char[]`.
- `F()`/`PROGMEM` helps, less critical than on AVR.

**ESP32:** ~320 KB internal RAM, optional PSRAM.
- Comfortable on memory, but the ISR and atomicity rules are **stricter** here (2 cores), not
  looser. Do not relax rule 4 of SKILL.md just because "there is RAM to spare".

## Type width

- `int`: 16 bits on AVR, 32 on ESP. `long`: 32 on all. `long long`: 64 on all.
- Use `<stdint.h>` (`uint8_t`, `int16_t`, `uint32_t`, …) whenever the range matters. It makes the
  code correct regardless of the board and makes the intent explicit.
- `size_t` is 16 bits on AVR: be careful when comparing it with a 32-bit value.
