import { fromMarket } from "../core/calendar";
import { buildPyramid, lowerBound } from "../core/pyramid";
import type { Dataset, Market, Trade } from "../core/types";
import { createPlan, LEAD_IN, LEAD_OUT, SEED, TICK_COUNT, type Interval, type Plan, type PlannedTrade } from "./plan";
import { createRng } from "./rng";

type Columns = Pick<Market, "time" | "bid" | "spread">;

const PERSISTENCE = 0.35;
const SHOCK = Math.sqrt(1 - PERSISTENCE * PERSISTENCE);
/** Persistent steps wander further than independent ones; divide that back out. */
const WANDER = Math.sqrt((1 + PERSISTENCE) / (1 - PERSISTENCE));

/** Fill one interval's ticks. Depends only on the seed, the plan and the interval. */
function fillInterval(seed: number, index: number, interval: Interval, out: Columns, at: number): void {
  const { count: n, from, to } = interval;
  if (n === 0) return;
  const rng = createRng(seed, 1000 + index);
  const { time, bid, spread } = out;

  // Irregular arrival times: mostly quick, sometimes a pause.
  let total = 0;
  for (let j = 0; j < n; j++) {
    const u = rng.next();
    time[at + j] = total;
    total += 0.25 + 2.8 * u * u * u;
  }

  // A walk with momentum and bursts of volatility...
  const step = (interval.vol * Math.sqrt((to - from) / 3_600_000 / n)) / WANDER;
  const path = new Float64Array(n + 1);
  let velocity = 0;
  let burst = 1;
  for (let j = 1; j <= n; j++) {
    velocity = PERSISTENCE * velocity + SHOCK * rng.gauss();
    burst += 0.04 * (1 - burst) + 0.16 * burst * (rng.next() - 0.5);
    if (burst < 0.3) burst = 0.3;
    path[j] = path[j - 1] + step * burst * velocity;
  }

  // ...bent so that it starts and ends exactly on the skeleton.
  const early = rng.range(-0.8, 0.8);
  const drift = interval.priceTo - interval.priceFrom;
  const overshoot = path[n];
  const spikeAt = interval.spike === 0 ? -1 : Math.floor(n * rng.range(0.3, 0.7));
  let last = -Infinity;
  for (let j = 0; j < n; j++) {
    const u = time[at + j] / total;
    const bent = u + early * u * (1 - u);
    let price = interval.priceFrom + path[j] - overshoot * u + drift * bent;
    if (j === spikeAt) price += interval.spike;
    else if (j === spikeAt - 1 || j === spikeAt + 1) price += interval.spike * 0.4;

    const t = Math.max(last + 1, Math.round(fromMarket(from + (to - from) * u)));
    time[at + j] = t;
    last = t;
    bid[at + j] = Math.round(price * 100);
    const wide = rng.next();
    spread[at + j] = Math.round(12 + 5 * interval.vol * 0.4 + 6 * wide * wide * wide);
  }
}

function readTrade(plan: PlannedTrade, id: number, m: Columns): Trade {
  const open = lowerBound(m.time, fromMarket(plan.open));
  const close = lowerBound(m.time, fromMarket(plan.close));
  const ask = (i: number) => m.bid[i] + m.spread[i];
  const buy = plan.side === "buy";
  const openCents = buy ? ask(open) : m.bid[open];
  const closeCents = buy ? m.bid[close] : ask(close);
  const moveCents = buy ? closeCents - openCents : openCents - closeCents;
  // (cents / 100) * lots * 100 = cents * lots; lots has two decimals.
  const netProfit = Math.round(moveCents * Math.round(plan.lots * 100)) / 100;
  return {
    id: `T${String(id + 1).padStart(3, "0")}`,
    side: plan.side,
    lots: plan.lots,
    openTime: m.time[open],
    closeTime: m.time[close],
    openPrice: openCents / 100,
    closePrice: closeCents / 100,
    netProfit,
  };
}

function allocate(count: number): Columns {
  return { time: new Float64Array(count), bid: new Int32Array(count), spread: new Uint8Array(count) };
}

/** Index of the trade the app opens on: a rushed loss, far enough in for the ghost to have pulled away. */
export function openingTradeIndex(plan: Plan): number {
  const n = plan.trades.length;
  for (let i = Math.floor(n * 0.7); i < n; i++) {
    const t = plan.trades[i];
    const seconds = (t.close - t.open) / 1000;
    if (t.planted && t.move < -2.5 && seconds > 120 && seconds < 300) return i;
  }
  return Math.floor(n * 0.7);
}

export type Opening = { market: Market; trade: Trade };

/** Only the ticks around the opening trade: identical to the same stretch of the full year. */
export function generateOpening(plan: Plan, seed = SEED): Opening {
  const index = openingTradeIndex(plan);
  const planned = plan.trades[index];
  const inside = (i: Interval) => i.dense && i.to > planned.open - LEAD_IN * 2 && i.from < planned.close + LEAD_OUT;
  const first = plan.intervals.findIndex(inside);
  let end = first;
  while (end < plan.intervals.length && inside(plan.intervals[end])) end++;
  const base = plan.intervals[first].start;
  const lastInterval = plan.intervals[end - 1];
  const count = lastInterval.start + lastInterval.count - base;
  const columns = allocate(count);
  for (let k = first; k < end; k++) fillInterval(seed, k, plan.intervals[k], columns, plan.intervals[k].start - base);
  return {
    market: { count, ...columns, pyramid: buildPyramid(columns.bid) },
    trade: readTrade(planned, index, columns),
  };
}

export function generateYear(plan: Plan, seed = SEED): Dataset {
  const columns = allocate(TICK_COUNT);
  plan.intervals.forEach((interval, k) => fillInterval(seed, k, interval, columns, interval.start));
  return {
    market: { count: TICK_COUNT, ...columns, pyramid: buildPyramid(columns.bid) },
    trades: plan.trades.map((t, i) => readTrade(t, i, columns)),
  };
}

export { createPlan };
