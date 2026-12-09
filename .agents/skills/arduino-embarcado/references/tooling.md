# Verification tooling — projects with PlatformIO

Load if the project has a `platformio.ini`. A loose sketch in the Arduino IDE does not have this
tooling; there the gate is the SKILL.md Pre-flight and careful reading of the code.

## `pio check` — static analysis as a gate

Configure it in `platformio.ini`:

```ini
[env:uno]
platform = atmelavr
board = uno
framework = arduino

check_tool = cppcheck, clangtidy
check_flags =
  cppcheck: --enable=warning,style,performance,portability --inline-suppr
  clangtidy: --checks=-*,bugprone-*,cert-*,misc-*,readability-braces-around-statements
check_skip_packages = yes
```

- Run `pio check` before flashing the board. Treat a new warning as blocking until it is
  justified.
- `readability-braces-around-statements` covers the `{}` hard rule (BARR-C 1.3).
- `bugprone-*` and `cert-*` catch part of the overflow, buffer and implicit-conversion cases; they
  do not replace the Pre-flight, they complement it.
- `--inline-suppr` lets you suppress a one-off false positive with a comment in the code,
  auditable in the diff.

## Unit tests of pure logic with Unity

Logic that **does not depend on hardware** (FSM transitions, delta calculation, day-rollover
decisions) can be extracted into a pure function and tested on the host, without a board.

**Extract the FSM:** a function that receives `(current_state, inputs)` and returns `next_state`,
without `#include <Arduino.h>`, without reading a pin, without calling `millis()` inside it.

```
test/
  test_fsm/
    test_fsm.cpp
```

```cpp
#include <unity.h>
#include "fsm.h"

void waiting_to_active_when_time_runs_out(void) {
  Inputs in = { .trigger = false, .now = 2000, .t_mark = 900 };
  TEST_ASSERT_EQUAL(STATE_ACTIVE, next(STATE_WAITING, in));
}

void setup() { UNITY_BEGIN(); RUN_TEST(waiting_to_active_when_time_runs_out); UNITY_END(); }
void loop() {}
```

Run it with `pio test -e native` (an env with `platform = native`).

**Logic that depends on `millis()`:** pass "now" as a parameter instead of calling `millis()`
inside the function. Then the overflow can be tested: pass `now` close to `UINT32_MAX` and
`t_mark` just before the wrap, and confirm that the subtraction `now - t_mark` still gives the
right interval.

## What can NOT be tested on the host

Real timing, ISR behaviour, jitter, peripherals (SD, RTC, sensor), brownout. That is bench testing
with the board and, when possible, a logic analyser. Host testing covers the *decision logic*,
which is exactly where the FSM goes wrong.
