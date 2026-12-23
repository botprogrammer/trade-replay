# Benchmark output

Written by `npm run bench`. A cloud machine, not a phone or a laptop.

Machine: Intel(R) Xeon(R) Processor @ 2.30GHz, 4 cores, 16 GB, Linux 6.18.44-fc-v5705, graphics: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver), Chromium 159.0.8154.112 headless
Date: 2026-12-23. Ticks: 1,000,000. All times in ms.

Desktop 1440 x 900, 60 Hz
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |     16.70 |     16.80 |     1.00 |     2.60 |    778 |
| Pan across a month           |     16.70 |     16.70 |     1.10 |     1.50 |    239 |
| Replay at 20x                |     16.70 |     16.70 |     0.80 |     1.10 |    481 |
| Replay at 60x                |     16.70 |     16.70 |     0.90 |     1.20 |    481 |
| Rewind, eight in a row       |     16.70 |     16.70 |     0.80 |     1.20 |    556 |
| Race the whole year          |     16.70 |     16.80 |     1.10 |     1.80 |    480 |

Phone-sized 390 x 844 at 2x pixels, 60 Hz
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |     16.70 |     16.70 |     0.80 |     1.50 |    598 |
| Pan across a month           |     16.70 |     16.70 |     0.80 |     1.10 |    239 |
| Replay at 20x                |     16.70 |     16.80 |     0.70 |     1.10 |    480 |
| Replay at 60x                |     16.70 |     16.70 |     0.80 |     1.20 |    481 |
| Rewind, eight in a row       |     16.70 |     16.70 |     0.70 |     1.10 |    554 |
| Race the whole year          |     16.70 |     16.80 |     0.80 |     1.30 |    481 |

Desktop 1440 x 900, no frame cap
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |      2.40 |      5.80 |     0.60 |     1.50 |   2515 |
| Pan across a month           |      5.50 |      6.70 |     0.80 |     1.10 |    240 |
| Replay at 20x                |      4.90 |      6.20 |     0.50 |     0.80 |   1659 |
| Replay at 60x                |      5.50 |      8.50 |     0.60 |     0.90 |   1429 |
| Rewind, eight in a row       |      4.10 |      6.80 |     0.50 |     0.80 |   2141 |
| Race the whole year          |      4.40 |      7.20 |     0.70 |     1.40 |   1735 |
