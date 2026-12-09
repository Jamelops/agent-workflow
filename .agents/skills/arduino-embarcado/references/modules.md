# Modules — SD card and RTC

Load when the code touches an SD card or an RTC.

## SD card (`SD.h` or `SdFat`)

**Always the same pattern: open → write → `close()`.**

```cpp
File f = SD.open("/data.csv", FILE_WRITE);
if (f) {
  f.println(line);
  f.close();            // close() is what actually flushes to the card
} else {
  // card missing / bad contact → blink code, do NOT hang the loop
}
```

- **Never leave a handle open between events.** Open it when writing, close it right after.
- **One open file at a time.** `SD.h` only supports one anyway; `SdFat` supports more, but it is
  not worth the risk of a corrupted FAT.
- Writing without `close()` + a reset or power loss = a truncated file or a corrupted allocation
  table. If you need durability for every line, `f.flush()` after writing, **and still** close it
  at the end of the operation.
- `SD.begin(cs)` can fail (card out, bad contact). Always check the return value and have a
  degradation path: the main firmware must not stop because the SD card disappeared.

**SPI and the CS pin:**
- Each SPI device has its **own dedicated CS pin**. Before suggesting a new CS pin, **confirm the
  project's current SPI map**: which pins are already the CS of what, and which are the board's
  MISO/MOSI/SCK.
- On the ATmega328P, hardware SPI is 11 (MOSI) / 12 (MISO) / 13 (SCK); the "default" CS of an SD
  shield is 10, but it varies by shield, so do not assume.
- Every SPI device CS pin: `pinMode(cs, OUTPUT); digitalWrite(cs, HIGH);` in `setup()` **before**
  `SD.begin()`. A floating CS makes the device hold the bus and break the others.

## RTC (DS3231 / DS1307 through `RTClib`)

- **Always check before trusting the time:**
  ```cpp
  if (rtc.lostPower()) {        // DS1307: use !rtc.isrunning()
    // invalid time: do not persist timestamped data, flag it,
    // optionally rtc.adjust(DateTime(F(__DATE__), F(__TIME__)))
  }
  ```
- `rtc.now()` returns a `DateTime`. Store the day as a `uint8_t` to compare.
- **"Day" reset:**
  ```cpp
  if (now.day() != last_saved_day) {
    day_rollover();
    last_saved_day = now.day();
  }
  ```
  **Never** `if (now.hour() == 0 && now.minute() == 1)`. Loop jitter, a reset at the wrong minute,
  or a stopped RTC make the exact window get lost or repeated. Comparing the day is idempotent: if
  it missed the rollover at 00:00, it catches it at 00:37 just the same, and runs it **only once**.
- `last_saved_day` has to persist (EEPROM or SD), otherwise every reboot re-triggers the rollover.
- The DS3231 is temperature-compensated (drift ~minutes/year); the DS1307 drifts much more. In
  either case, **do not use `millis()` as a wall clock**: it drifts minutes per day and resets to
  zero on reset.
- `RTClib` has `DateTime`, `now()`, `.unixtime()`, `.day()`, `.hour()`, etc. Do not invent methods
  (`fromUnix`, a `toString` with an arbitrary format): check the header of the installed version.

## WiFi / network / cloud / credentials

Out of scope for this skill. The **non-blocking** connection mechanics are in the SKILL.md
Preferred patterns. Anything that transmits data, authenticates, uses a token or key, or talks to
an API or MQTT broker → **`security-review`**.
