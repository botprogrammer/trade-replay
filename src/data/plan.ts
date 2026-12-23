import { DAY, HOUR, MARKET_END, MARKET_START, MINUTE, SECOND, YEAR_END, YEAR_START, isOpen, toMarket } from "../core/calendar";
import type { Side } from "../core/types";
import { createRng, type Rng } from "./rng";

/**
 * The plan is everything that must exist before any tick does: when the trader
 * trades, roughly how each trade goes, and a skeleton of prices for the ticks to
 * pass through. It is cheap (well under 10 ms), and because every interval has
 * its own random stream, any stretch of the year can then be generated alone.
 */
export const SEED = 20250117;
export const TICK_COUNT = 1_000_000;
export const DENSE_TICKS = 700_000;

/** Dense ticks start this long before a trade opens and end this long after it closes. */
export const LEAD_IN = 150 * SECOND;
export const LEAD_OUT = 100 * SECOND;

export type PlannedTrade = {
  side: Side;
  lots: number;
  open: number; // market ms
  close: number; // market ms
  /** Target price move in the trader's favour, in dollars, before the spread. */
  move: number;
  /** True for the planted habit. Kept out of Trade so the analysis can't cheat. */
  planted: boolean;
};

export type Interval = {
  from: number; // market ms
  to: number;
  priceFrom: number; // dollars
  priceTo: number;
  /** Dollars per square root of an hour. */
  vol: number;
  dense: boolean;
  /** Index of the first tick and number of ticks. */
  start: number;
  count: number;
  /** Size in dollars of a news spike, or 0. */
  spike: number;
};

export type Plan = {
  trades: PlannedTrade[];
  intervals: Interval[];
};

function planDay(rng: Rng, midnight: number, out: PlannedTrade[]): void {
  let clock = midnight + rng.range(7, 12.5) * HOUR;
  const lastEntry = midnight + 19.5 * HOUR;
  const planned = 1 + Math.floor(rng.next() * rng.next() * 6.5);

  const push = (t: Omit<PlannedTrade, "close">, seconds: number) => {
    const close = t.open + seconds * SECOND;
    out.push({ ...t, close });
    clock = close;
  };

  for (let i = 0; i < planned && clock < lastEntry; i++) {
    const side: Side = rng.chance(0.55) ? "buy" : "sell";
    const usual = rng.chance(0.72) ? 0.1 : [0.08, 0.09, 0.11, 0.12][Math.floor(rng.next() * 4)];
    // Now and then a bigger size after a win, or for no reason: not the habit.
    const lots = rng.chance(0.05) ? 0.18 : usual;
    const won = rng.chance(0.59);
    const size = 1.2 + 4.6 * rng.next() * rng.next() + (rng.chance(0.1) ? 2.5 : 0);
    push({ side, lots, open: clock, move: won ? size : -size * 0.95, planted: false }, rng.range(45, 420) + rng.next() * rng.next() * 170);

    let lost = !won;
    let previousLots = lots;
    let chain = 0;
    while (lost && chain < 3 && clock < lastEntry && rng.chance(chain === 0 ? 0.38 : 0.42)) {
      const rushedWon = rng.chance(0.36);
      const rushedMove = 1.8 + 4.2 * rng.next();
      const rushedLots = Math.min(0.5, Math.round((Math.max(previousLots, 0.1) * rng.range(1.7, 2.6)) * 100) / 100);
      push(
        {
          side,
          lots: rushedLots,
          open: clock + rng.range(14, 85) * SECOND,
          move: rushedWon ? rushedMove : -rushedMove,
          planted: true,
        },
        rng.range(35, 330),
      );
      previousLots = rushedLots;
      lost = !rushedWon;
      chain++;
    }
    // Usually a real break. Occasionally a quick re-entry at the usual size.
    clock += rng.chance(0.06) ? rng.range(2, 6) * MINUTE : rng.range(17, 80) * MINUTE;
  }
}

function planTrades(rng: Rng): PlannedTrade[] {
  const trades: PlannedTrade[] = [];
  for (let day = YEAR_START + 5 * DAY; day < YEAR_END - 2 * DAY; day += DAY) {
    if (!isOpen(day) || !isOpen(day + 21 * HOUR)) continue;
    if (rng.chance(0.4)) planDay(rng, day, trades);
  }
  return trades.map((t) => ({ ...t, open: toMarket(t.open), close: toMarket(t.close) }));
}

/** The year's broad story: rallies, a selloff, a second leg. Position in year, price. */
const STORY: readonly (readonly [number, number])[] = [
  [0, 2380], [0.09, 2465], [0.17, 2405], [0.29, 2560], [0.38, 2715], [0.45, 2590],
  [0.53, 2625], [0.64, 2830], [0.7, 2765], [0.82, 2935], [0.9, 2860], [1, 2905],
];

function storyPrice(at: number): number {
  let k = 1;
  while (k < STORY.length - 1 && STORY[k][0] < at) k++;
  const [x0, y0] = STORY[k - 1];
  const [x1, y1] = STORY[k];
  const u = (at - x0) / (x1 - x0);
  return y0 + (y1 - y0) * u * u * (3 - 2 * u);
}

/** Calm, normal and wild spells of one to four weeks, blended at the edges. */
function planRegimes(rng: Rng): (t: number) => number {
  const knots: [number, number][] = [];
  let t = MARKET_START;
  let last = 1;
  while (t < MARKET_END + 30 * DAY) {
    const options = [0.5, 0.85, 1.15, 2.1].filter((v) => v !== last);
    last = options[Math.floor(rng.next() * options.length)];
    const length = rng.range(5, 19) * DAY;
    knots.push([t + length * 0.25, last], [t + length * 0.85, last]);
    t += length;
  }
  return (at) => {
    let k = 0;
    while (k < knots.length && knots[k][0] < at) k++;
    if (k === 0) return knots[0][1];
    const [x0, y0] = knots[k - 1];
    const [x1, y1] = knots[k];
    return y0 + ((y1 - y0) * (at - x0)) / (x1 - x0);
  };
}

/** How busy each UTC hour is: quiet Asia, busy London, busiest at the New York overlap. */
const HOURLY = [0.5, 0.6, 0.65, 0.6, 0.55, 0.6, 0.8, 1.1, 1.3, 1.25, 1.1, 1, 1.2, 1.7, 1.9, 1.7, 1.4, 1.1, 0.9, 0.75, 0.65, 0.5, 0.35, 0.4];

function activity(market: number): number {
  // Market days start at 22:00 UTC.
  const hour = Math.floor((market % DAY) / HOUR);
  return HOURLY[(hour + 22) % 24];
}

export function createPlan(seed = SEED): Plan {
  const trades = planTrades(createRng(seed, 1));
  const regime = planRegimes(createRng(seed, 2));
  const rng = createRng(seed, 3);

  // Dense windows: one per trade, merged where they touch.
  const windows: { from: number; to: number; cuts: number[] }[] = [];
  for (const t of trades) {
    const from = t.open - LEAD_IN;
    const to = t.close + LEAD_OUT;
    const last = windows[windows.length - 1];
    if (last && from <= last.to + 30 * SECOND) {
      // Replace the previous window's end with this trade's open and close.
      last.cuts.push(t.open, t.close);
      last.to = to;
    } else {
      windows.push({ from, to, cuts: [t.open, t.close] });
    }
  }

  // Cut the year into intervals: hours outside the windows, trades inside them.
  const cuts: { at: number; dense: boolean }[] = [];
  let w = 0;
  let hour = MARKET_START;
  while (hour < MARKET_END) {
    const next = windows[w];
    if (next && next.from <= hour) {
      cuts.push({ at: next.from, dense: true });
      for (const at of next.cuts) cuts.push({ at, dense: true });
      cuts.push({ at: next.to, dense: false });
      hour = (Math.floor(next.to / HOUR) + 1) * HOUR; // back onto the hour grid
      w++;
    } else {
      cuts.push({ at: hour, dense: false });
      hour += HOUR;
      if (next && next.from < hour) hour = next.from;
    }
  }
  cuts.push({ at: MARKET_END, dense: false });

  const moveByOpen = new Map(trades.map((t) => [t.open, t]));
  const intervals: Interval[] = [];
  let price = storyPrice(0);
  let denseTotal = 0;
  let quietTotal = 0;
  const weights: number[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const from = cuts[k].at;
    const to = cuts[k + 1].at;
    const hours = (to - from) / HOUR;
    const dense = cuts[k].dense;
    const vol = 3.1 * regime(from) * (0.45 + 0.55 * activity(from)) * (dense ? 1.25 : 1);
    const trade = moveByOpen.get(from);
    let next: number;
    if (trade) {
      // The trade pays the spread, so give the move that much extra room.
      next = price + (trade.side === "buy" ? 1 : -1) * (trade.move + 0.18);
    } else {
      const at = (from - MARKET_START) / (MARKET_END - MARKET_START);
      const then = (to - MARKET_START) / (MARKET_END - MARKET_START);
      const pull = Math.min(0.5, hours / 55);
      next = price + storyPrice(then) - storyPrice(at) + pull * (storyPrice(at) - price) + vol * Math.sqrt(hours) * rng.gauss();
    }
    const weight = (to - from) * (dense ? (trade ? 1.25 : 1) : activity(from));
    weights.push(weight);
    if (dense) denseTotal += weight;
    else quietTotal += weight;
    intervals.push({ from, to, priceFrom: price, priceTo: next, vol, dense, start: 0, count: 0, spike: 0 });
    price = next;
  }

  // Hand out exactly 700,000 + 300,000 ticks by rounding running totals.
  let denseRun = 0;
  let quietRun = 0;
  let start = 0;
  intervals.forEach((interval, k) => {
    const [run, total, ticks] = interval.dense ? [denseRun, denseTotal, DENSE_TICKS] : [quietRun, quietTotal, TICK_COUNT - DENSE_TICKS];
    const next = run + weights[k];
    interval.count = Math.round((next / total) * ticks) - Math.round((run / total) * ticks);
    if (interval.dense) denseRun = next;
    else quietRun = next;
    interval.start = start;
    start += interval.count;
  });

  // Seven news spikes: gone within a few ticks, but they must survive any zoom.
  for (let s = 0; s < 7; s++) {
    const target = Math.floor(((s + rng.range(0.2, 0.8)) / 7) * intervals.length);
    let k = target;
    while (k < intervals.length - 1 && (intervals[k].dense || intervals[k].count < 30)) k++;
    intervals[k].spike = (rng.chance(0.5) ? 1 : -1) * rng.range(28, 55);
  }
  return { trades, intervals };
}
