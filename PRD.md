# Trade Replay build brief

This is the complete brief for Claude Code. Build the whole demo in one run without asking the owner anything. It replaces any earlier PRD.

## 1. What we are building

A web app that replays a trader’s history like a film and shows what their bad habits cost them.

**Pitch:** See the trader you would have been.

**Audience:** recruiters and engineers who open a link, often on a phone, and decide in five seconds whether to keep looking. Most know nothing about trading.

**The feeling:** a cinematic instrument, not a dashboard.

### The five moments that matter

1. **It opens mid-action.** A trade is already replaying. No landing page, sign-up or upload box.
2. **The infinite zoom.** One smooth gesture goes from a full year of prices to a single price change, across 1,000,000 points, with a real fps counter on screen.
3. **The ghost trader.** The real balance races a ghost that didn’t make the bad trades.
4. **The what-if switches.** Flip one and the ghost line redraws while a headline counts to “You’d have $X more”.
5. **The rewind.** Tap any trade and the chart rewinds to just before entry, then plays.

## 2. How to work

1. Read this whole brief. Save it in the repo as `PRD.md`.
2. Post a short plan and copy the checklist from section 9 into the chat.
3. Build in the order given in section 8. Commit after each step that works, and push if a GitHub repo is connected.
4. Never ask the owner a question. Make a sensible choice and record it in `docs/decisions.md` with the alternatives and the reason.
5. After steps 2, 5 and 7, publish the current build as a private artifact, always to the same link, so the owner can try it on a phone.
6. If something is blocked after three serious attempts, record it under Known problems in the README and move on.
7. Before finishing, go through section 9 and show the evidence for each item in the chat.

**Never** fake a number, hide a failing test, weaken a test to make it pass, or claim something works without running it.

## 3. Scope

**In scope:** simulated data, chart, replay, ghost trader, three switches, trade list, tests, README, artifact preview.

**Out of scope:** MT5 import, login, backend, payments, broker connections, trading signals or advice, AI-written commentary, a separate landing page.

## 4. Simulated data

Generate everything in the browser from a fixed seed, inside a Web Worker. The same seed must always give the same data. Show a small, permanent “Simulated data” label.

**Prices**

- Exactly 1,000,000 ticks covering one year of a gold-like market, with weekends closed.
- **Spread the ticks unevenly.** One million ticks spread evenly over a year is only about one every 20 seconds, which makes a short trade look empty. Put roughly 700,000 in dense windows around the trades, at several per second, and the rest across the other hours.
- Include calm periods, volatile periods and a small bid/ask spread. Avoid a plain random walk that looks like noise.
- Store ticks in typed arrays, not one object per tick.

**Trades**

- About 300 trades, lasting from 30 seconds to 10 minutes.
- Buys open at ask and close at bid. Sells do the opposite. Take every price from the generated ticks.
- Profit in dollars = price move × lots × 100. Usual size is 0.1 lots, so a $1 move is $10.
- Plant one habit: after some losses the trader re-enters fast, in the same direction, with a bigger size. Plant at least 30 of these and let some of them win.

```ts
type Trade = {
  id: string;
  side: "buy" | "sell";
  lots: number;
  openTime: number;   // ms
  closeTime: number;  // ms
  openPrice: number;
  closePrice: number;
  netProfit: number;  // USD
};
```

## 5. Habit and ghost logic

Write this as pure TypeScript with no React or browser code. Keep the thresholds in one config file.

### Rushed trade score

A trade can be scored only if the last trade to close before it opened was a loss, on the same day, that closed no more than 60 minutes earlier.

| Signal | Points |
| --- | --- |
| Gap since that loss is under half the trader’s usual gap | 2 |
| Size is over 1.5 times their usual size | 2 |
| That loss was bigger than their average loss | 1 |
| It was their second or later loss in a row | 1 |

A score of 4 or more is a “Rushed trade”. The usual gap is the median time between one trade closing and the next opening on the same day. The usual size is the median lot size. Always show which signals fired.

### The switches

| Switch | What the ghost does differently |
| --- | --- |
| Skip rushed trades | Leaves out every flagged trade |
| Keep my usual size | Scales any trade over 1.5 times usual size back to usual size, with its profit scaled to match |
| Stop after 3 losses | Leaves out the rest of the day once the ghost has 3 losses in that day |

### Rules

- Work out the flags once, from the original history.
- Then replay the whole history once with every active switch, in the order of the table. Never add the results of separate switches together.
- Headline = ghost final balance minus actual final balance.
- Winning trades that get skipped count too. If the ghost ends up worse, say so plainly: “You’d have $X less”.
- Show how many trades changed, and how many of those were winners.
- If fewer than 20 trades are affected, add “Small sample, treat with care”.
- Say “would have”, never “will”. This describes the past and promises nothing.
- “Skip rushed trades” is on when the app opens.

## 6. The experience

### First five seconds

The app shows a trade already playing: price drawing itself, profit ticking, entry marked. The headline and ghost gap are visible without scrolling on a 390 × 844 phone and on a laptop. If data generation takes longer than half a second, start with the first trade’s window and load the rest behind it.

### Chart and zoom

- Build a custom canvas renderer. No chart library.
- Precompute min/max levels so drawing cost depends on screen width, not on the number of ticks. Spikes must never vanish when zoomed out.
- Wheel and pinch zoom around the pointer or fingers. Drag to pan, with light momentum.
- Move smoothly from a year-long band, to candles or a line, to individual ticks. No popping or blank frames.
- Show the visible span, visible points, total points and a real fps counter measured from frame times.
- Start with Canvas 2D. Use WebGL only if measurements show it’s needed.
- Use OffscreenCanvas in a Worker where it helps, with a main-thread fallback.

### Replay

- Play, pause, scrub, and speeds of 1x, 5x, 20x and 60x.
- Start shortly before entry. Never show what happens after the current moment, including in the scrubber or trade details.
- When a trade ends, show the result briefly, then move on to the next interesting trade.
- Keyboard: Space plays or pauses, arrow keys step, Escape returns to the full year.

### Rewind

Tapping a trade makes the chart travel back through time to just before entry. The movement should feel physical and take about one second. This is a signature moment, so spend time on it.

### Ghost race

Two balance lines move together. The real one is solid. The ghost is lighter, slightly glowing and dashed, so colour isn’t the only difference. Mark where they split and show the gap growing.

### Look

- Dark, cinematic and quiet. The chart fills most of the screen and controls stay out of the way.
- One accent colour for the ghost. Profit and loss colours must work for colour-blind viewers, with + and − signs as well.
- Large, confident numbers that don’t jump in width as they change.
- No card grids, purple gradients, glass panels, emoji or stock dashboard layouts.
- Motion must explain something. Respect reduced-motion settings.
- Plain words: “trade size”, not “lots”. “Rushed trade”, not “revenge trade”.

## 7. Technical requirements

- React, strict TypeScript, Vite and Tailwind. Vitest for logic and Playwright for browser tests.
- No server and no network calls for data.
- Keep per-frame drawing out of React state.
- **Two outputs:** a normal production build, and one self-contained HTML file for the artifact preview. Inline the script, styles and Worker (as a blob URL) in that file, and keep it well under 16 MB. The ticks are generated from the seed, so they don’t go in the file.
- Initial JavaScript under 200 KB gzipped.
- Works from 360 px wide up to a large desktop, by touch, mouse and keyboard.
- The canvas has a text summary for screen readers.
- Clear structure: `src/core` for logic, `src/data` for the generator, `src/render` for the chart, `src/ui` for React.
- A GitHub Actions workflow runs type check, lint, tests and build.

**Performance target:** p95 frame time under 16.7 ms during zoom and replay with 1,000,000 ticks. The cloud machine may have no graphics card, so record the machine beside every number and don’t present a cloud result as a phone or laptop result.

## 8. Build order

1. Project setup, seeded data and tests for the data.
2. Chart with the full zoom. **Don’t continue until this feels smooth. It is the foundation.** Publish a preview.
3. Replay with autoplay, scrub and speeds.
4. Trade list and rewind.
5. Habit logic with tests, then the ghost race. Publish a preview.
6. The three switches and animated headline.
7. Phone layout, accessibility and visual polish. Take screenshots, criticise them honestly, and improve them at least twice. Publish a preview.
8. Benchmark, README, decisions log and final checks.

If time or usage is running out, finish the current step properly rather than starting the next one.

## 9. Definition of done

Show evidence in the chat for every item.

- [ ] Type check, lint, unit tests and production build all pass, with their output shown
- [ ] Unit tests cover each scoring signal, each switch, switches combined, skipped winners and a ghost that does worse
- [ ] The data test confirms 1,000,000 ticks, repeatable output and trade prices that match the ticks
- [ ] Playwright passes for autoplay, zoom from year to tick, rewind, each switch and keyboard control
- [ ] A test confirms that nothing after the current replay moment is visible
- [ ] Phone (390 × 844) and desktop (1440 × 900) screenshots were taken, looked at and improved
- [ ] No console errors in a full run through the app
- [ ] The benchmark prints real p50 and p95 frame times with the machine noted. If the target is missed after three serious attempts, the true number is reported
- [ ] The README has the pitch, run steps, architecture, measured results, trade-offs and known problems
- [ ] `docs/decisions.md` explains at least the canvas choice, zoom levels, Worker split and ghost calculation
- [ ] The final private artifact link is posted, and everything is committed

## 10. Final message to the owner

Keep it short: the preview link, what works, what doesn’t, the real performance numbers, and the three things most worth improving next.
