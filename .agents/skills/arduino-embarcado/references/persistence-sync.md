# Reference pattern — local persistence + periodic synchronization

Load when designing a device that counts or measures events and needs to persist locally **and**
synchronize with a server periodically.

**Before applying it, calibrate with `arquitetura-proporcional`.** This pattern was validated on a
real field device that counts events, where losing a count has a real cost and the network can be
down for days. If there is no server and no requirement not to lose data, this is
over-engineering: a counter in EEPROM is enough.

## The rules of the pattern

1. **Fast path in RAM only.** The sensor event (ISR or an edge detected in the loop) only
   increments a `volatile` counter in RAM. **Zero I/O — SD, network, EEPROM — inline with the
   event.** I/O on the fast path loses edges and breaks the cycle timing.

2. **Periodic, delta-based checkpoint.** Every N minutes (5 in the reference device), through a
   `millis()` window, write the current value to the SD card. **Only advance `last_saved` if the
   write returned success.** If it failed, the delta (`current - last_saved`) remains and goes into
   the next checkpoint. No count is ever lost because of a failed write.

3. **Daily reset by the RTC day** (see `modules.md`): at the day rollover, the *live counter*
   resets to zero.

4. **Separate two concepts that look like one:**
   - **Live counter:** always running, resets at the day rollover.
   - **Snapshot pending sync:** a frozen picture of the day's closing, put in a queue and kept until
     the server confirms receipt.

5. **Multi-day pending queue.** If the network was down for several days, the queue holds **one
   snapshot per day**, not only the latest. Structure: an array or file with M slots (sized for the
   realistic worst case, e.g. 30 days) of `{ date, period, value, sent }`.

6. **The sync trigger is a real operational event**, not an arbitrary time. In the reference
   device: the end of the operating shift. Tie sending to something that already happens in the
   operation, not to an `if (hour == 22)`.

7. **Retry until confirmed, without blocking.** Resend the unconfirmed slot on the next loop or
   network cycle. A low-frequency event (once a day) does **not** need aggressive backoff; trying on
   every network cycle is fine. The rest of the firmware (the device counting events) never stops
   because of the retry.

8. **Idempotency on the server side.** Key = `date + period + device_id`, with an `upsert`.
   Resending the same slot (because the ACK got lost on the way back) does not duplicate the count.
   The device can resend at will; the server decides what is new.

## Flow in one line

`sensor → increment RAM` … `+5 min → checkpoint to SD (delta, only advances if OK)` …
`day rollover → snapshot enters the queue` … `end of shift → try to send the whole queue` …
`server ACK → mark slot as sent` … `no ACK → slot stays in the queue for the next cycle`.

## What this protects you from

- Power loss between events → you lose at most the last 5 min (the delta), not the day.
- Network down for 3 days → 3 stacked snapshots, sent when it comes back.
- ACK lost on the way back → resend, the server upserts, the count does not double.
- Reset in the middle of the day rollover → the RTC day comparison runs the rollover once when
  power comes back.
