# Trade Replay

**See the trader you would have been.**

Trade Replay plays back a trader's year like a film and shows what their bad habits cost them. It opens on a trade already in progress. A second balance line, the ghost, shows the same year without the trades rushed into after a loss.

![Trade Replay on a desktop: a losing trade mid-replay, with the ghost's balance pulling away below](docs/desktop.png)

<img src="docs/phone.png" width="300" alt="The same moment on a phone">

All data is simulated. It describes a made-up past, not a forecast or advice.

## Try it

- **Zoom.** Wheel, pinch, or drag the rail on the right from Year down to Tick: a million points to a single price change.
- **Rewind.** Tap any trade in the list, or any mark along the foot of the chart.
- **What if.** Flip a switch. The ghost line redraws and the headline counts to its new value.
- **Race the year.** Press Full year, then play.
- **Keyboard.** Space plays or pauses, arrow keys step, + and − zoom, Escape returns to the full year.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run dev              # development server
npm run check            # type check, lint, unit tests, both builds
npx playwright install chromium
npm run test:e2e         # browser tests, desktop and phone sizes
npm run bench            # frame times, after npm run build
```

`npm run build` makes the normal site in `dist/`. `npm run build:artifact` makes `dist-artifact/index.html`, one 339 KB file with script, styles, font and Worker inside.

## How it works

```
src/core     Pure logic: calendar, min/max pyramid, habit scoring, ghost. No browser code (lint enforces it).
src/data     Seeded generator, the Worker that runs it, and the main-thread fallback.
src/render   Camera, columns, chart and race painters, input, and the engine that owns the frame loop.
src/ui       React: layout, controls, trade list.
```

1. A Worker plans about 300 trades and a skeleton of prices from a fixed seed. It sends the ticks around the opening trade at once, then all 1,000,000 as typed arrays with their min/max levels.
2. `analyse` flags rushed trades once, from the original history. `replayGhost` walks through the year once with every active switch.
3. `Engine` runs one `requestAnimationFrame` loop. Each frame it moves the clock and camera, reduces the visible ticks to about one column per pixel, and paints.
4. React renders from a small snapshot that changes a few times a second. Values that change every frame are written straight to the DOM.

The reasons are in [docs/decisions.md](docs/decisions.md). Thresholds are in [src/core/config.ts](src/core/config.ts).

## Measured results

From `npm run bench` on a **cloud machine**: Intel Xeon at 2.30 GHz, 4 cores, **no graphics card** (SwiftShader software rendering), Chromium 159 headless, 1,000,000 ticks. These are not phone or laptop results. Full output: [docs/benchmark.md](docs/benchmark.md).

| Desktop 1440 × 900 | Frame p50, 60 Hz | Frame p95, 60 Hz | Frame p95, no cap | Draw p95, 60 Hz |
| --- | --- | --- | --- | --- |
| Zoom, year to tick and back | 16.7 ms | 16.7 ms | 6.4 ms | 2.4 ms |
| Replay at 20x | 16.7 ms | 16.7 ms | 7.1 ms | 1.0 ms |
| Replay at 60x | 16.7 ms | 16.7 ms | 9.9 ms | 1.2 ms |
| Rewind | 16.7 ms | 16.7 ms | 6.9 ms | 1.2 ms |

The target is a p95 under 16.7 ms. With a 60 Hz cap a frame can't be shorter than 16.7 ms, so those columns show that frames weren't dropped, and p95 sits at 16.7 to 16.8 ms. With the cap off, the slowest p95 is 9.9 ms, about 60% of the budget.

- Initial JavaScript: 88.6 KB gzipped, Worker included (limit 200 KB).
- On the same machine, from a local server, the first trade is ready about 125 ms after navigation and the whole year after about 290 ms (medians of five loads: 124 and 291).

## Trade-offs

- **Drawing stays on the main thread.** It takes about 1 ms, so a Worker would add delay to touches for little gain. A long task elsewhere on the page would be felt.
- **The headline covers the whole year from the first second,** while everything else stops at the current moment. The brief asks for both.
- **"Usual" size and gap are year-long averages,** so flags have some hindsight.
- **The habit is planted and the trades are shaped to include it.** The app finds it from the trades alone, but this shows what the tool does, not what real traders do.
- **Prices are bid prices.** Sells close at the ask, slightly above the line.

## Known problems

- Tested only in Chromium, at phone and desktop sizes. It hasn't been run on a real phone, or in Safari or Firefox.
- No frame times from real phones or laptops yet.
- With the keyboard, every trade in the list is its own Tab stop. The list comes last, so nothing is behind it.
- On a phone held sideways, the page scrolls to reach the race and the switches.
- Pushing from the build session was refused every time (HTTP 403: the Claude GitHub App has no access to this repository), so the CI workflow has not run on GitHub yet. The same checks pass locally. Remove this line after the first push and CI run.
