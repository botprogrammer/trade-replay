# Benchmark output

Written by `npm run bench`. A cloud machine, not a phone or a laptop.

Machine: Intel(R) Xeon(R) Processor @ 2.30GHz, 4 cores, 16 GB, Linux 6.18.44-fc-v5705, graphics: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver), Chromium 159.0.8154.112 headless
Date: 2026-12-23. Ticks: 1,000,000. All times in ms.

Desktop 1440 x 900, 60 Hz
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |     16.70 |     16.70 |     0.90 |     2.40 |    726 |
| Pan across a month           |     16.70 |     16.70 |     1.10 |     1.40 |    239 |
| Replay at 20x                |     16.70 |     16.70 |     0.70 |     1.00 |    481 |
| Replay at 60x                |     16.70 |     16.70 |     0.80 |     1.20 |    481 |
| Rewind, eight in a row       |     16.70 |     16.70 |     0.70 |     1.20 |    555 |
| Race the whole year          |     16.70 |     16.80 |     1.00 |     1.70 |    480 |

Phone-sized 390 x 844 at 2x pixels, 60 Hz
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |     16.70 |     16.70 |     0.80 |     1.40 |    721 |
| Pan across a month           |     16.70 |     16.70 |     0.80 |     1.00 |    239 |
| Replay at 20x                |     16.70 |     16.80 |     0.70 |     1.00 |    481 |
| Replay at 60x                |     16.70 |     16.70 |     0.80 |     1.10 |    480 |
| Rewind, eight in a row       |     16.70 |     16.70 |     0.70 |     1.20 |    555 |
| Race the whole year          |     16.70 |     16.70 |     0.80 |     1.30 |    480 |

Desktop 1440 x 900, no frame cap
| Scenario                     | frame p50 | frame p95 | draw p50 | draw p95 | frames |
| ---------------------------- | --------- | --------- | -------- | -------- | ------ |
| Zoom, year to tick and back  |      2.60 |      6.40 |     0.60 |     2.10 |   2385 |
| Pan across a month           |      6.10 |      7.40 |     0.90 |     1.20 |    240 |
| Replay at 20x                |      5.50 |      7.10 |     0.60 |     0.90 |   1427 |
| Replay at 60x                |      6.30 |      9.90 |     0.70 |     1.00 |   1203 |
| Rewind, eight in a row       |      4.60 |      6.90 |     0.60 |     0.90 |   1908 |
| Race the whole year          |      4.60 |      8.20 |     0.70 |     1.50 |   1607 |
