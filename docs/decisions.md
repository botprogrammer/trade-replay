# Decisions

Each entry gives the choice, what else was considered, and why.

## Chart

**Canvas 2D on the main thread.** Alternatives: WebGL, OffscreenCanvas in a Worker, SVG, a chart library (ruled out by the brief). The brief says to start with Canvas 2D and move on only if measurements call for it. They don't: building and issuing a frame takes 0.5 to 1.1 ms at the median and at most 2.6 ms at p95 on a cloud CPU with no graphics card (`docs/benchmark.md`). Moving a 1 ms job to a Worker would save almost nothing, add a message's delay to every touch, and need the ticks in two places, because the profit readout also reads them. `ChartPainter` only needs a 2D context and a size, so it could move later.

**The Worker does the work that is slow.** Generating a million ticks and their min/max levels takes 100 to 150 ms here, which is already seven or more dropped frames, so it runs in a Worker and the arrays are transferred, not copied. The first message holds only the ticks around the opening trade (a few ms of work); the full year follows and is swapped in under the running replay. If a Worker can't start, the same code runs on the main thread, opening trade first.

**Zoom levels: a min/max pyramid with blocks of 8, 32, 128 and so on.** Alternatives: average or sampled levels (they lose spikes), candles per time frame (they need a switch between time frames, which pops), or a cache of drawn tiles. For each pixel column, the exact min and max come from a few blocks, so cost follows screen width. A test checks that seven one-tick news spikes survive at every zoom from a year down.

**One drawing method for every zoom.** There is no "band mode", "line mode" and "tick mode". Columns hold the high, low and last price of their ticks; when a column has one tick it sits at that tick's exact time. The band narrows into a line by itself, and the line's corners gradually square off into the steps prices really move in. Columns are aligned to absolute time in power-of-two widths, so panning slides shapes instead of re-cutting them.

**Weekends are cut out of the time axis.** Otherwise two sevenths of the year would be flat. All camera and replay maths use "market time"; labels convert back to UTC.

**The closest zoom depends on where you are.** In a dense window it is 1.5 seconds. In a quiet hour ticks can be a minute apart, so zoom stops where a few price changes are still in view, instead of on an empty line.

**A zoom rail as well as wheel and pinch.** A year to 1.5 seconds is a factor of 15 million, far more than one pinch. One drag down the rail covers all of it, and it doubles as the scale: it says whether you're looking at a month or a minute.

## Data

**Only `+ - * /`, `sqrt` and integer maths in the generator.** `Math.log`, `sin` and `exp` may round differently between browsers, which would break "same seed, same data". Bell-shaped noise is a sum of four uniforms.

**Plan first, ticks second.** The trades and a skeleton of prices are planned before any tick. Each interval has its own random stream, so the opening window can be made alone and still match the full year tick for tick (tested). A trade's intended direction shapes the price path, but its prices, times and profit are read back from the finished ticks.

**Prices are whole cents.** Trade prices can then be compared with ticks exactly.

**The planted habit isn't stored on the trade.** The generator keeps it in the plan, and only tests read it. The app has to find the habit from the trades, as it would with real ones.

## Habit and ghost

**One pass with every active switch.** Flags are worked out once from the original history. The ghost then walks through the trades in opening order: skip if rushed, else resize if oversized, else skip if its own three losses that day have already closed. Alternatives: run each switch alone and add the differences (wrong, because a skipped loss changes when the daily limit is reached; a test shows the two answers differ), or recompute flags on the ghost's history (the brief rules it out). Balances add up in whole cents.

**Points of interpretation.** "Day" is the UTC calendar day. A losing streak can run across days. "In a day" counts losses that closed that day. Break-even trades aren't losses. "Over 1.5 times" is strict and compared in hundredths, so 0.15 isn't over 1.5 × 0.10.

**"Usual" is measured over the whole year.** The brief defines it that way. It means a flag shown in January uses an average that includes December.

## Replay

**The headline is the one number about the whole year.** The brief wants the final difference visible from the first second and also wants nothing shown after the current moment. The headline and its line of counts describe the full history and say so ("65 rushed trades"). Everything else stops at the current moment: price line, price scale, race lines and their scale, balances, gap, trade marks, list and details.

**The scrubber has a fixed length** (45 seconds before entry to 11 minutes after). If it ended when the trade ends, its scale would reveal how long the trade lasts. A trade ends when the replay gets there.

**The list shows only trades that have opened.** Before entry, not even the side is shown. "Full year" shows them all.

**The future test rewrites the future.** It overwrites every tick after the current moment with nonsense and requires every pixel of both canvases, and all text except the fps, to stay identical at six zoom levels. It then steps forward to show that the check can fail.

**Moving the chart stops the camera, not the replay.** A "Back to the trade" button returns to it. The app won't jump to the next trade while someone is looking elsewhere.

**Rewind follows van Wijk and Nuij's zoom path**, with the current moment pinned to a steady place on screen, so the line is pulled back in as the date runs backwards. It takes 1.05 seconds with a slight overrun at the end.

**Reduced motion** starts the replay paused and turns every camera move and counter into a cut.

## Look

**Blue for profit, orange for loss, pale green for the ghost.** Blue and orange stay apart with the common kinds of colour blindness, and every amount also has a + or − sign. The ghost line is also dashed and glows, so it doesn't rest on colour.

**Archivo, self-hosted, Latin subset (35 KB).** It has fixed-width digits, so counting numbers hold still. Inlined in the single-file build.

**On a phone, the trade list opens over the chart.** Beside or below it, the chart would lose half its height.

## Tooling

**TypeScript 6, not 7.** The current typescript-eslint supports versions below 6.1.

**Playwright 1.63.** It matches the browser available on the machine this was built on.

**`window.tradeReplay` stays in the production build.** The browser tests and the benchmark measure the same file that visitors get.
