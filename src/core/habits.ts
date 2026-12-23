import { dayOf } from "./calendar";
import { HABIT } from "./config";
import type { Trade } from "./types";

export type Signal = keyof typeof HABIT.points;

export type Usual = {
  /** Median ms between one trade closing and the next opening the same day. */
  gap: number;
  /** Median lots. */
  size: number;
  /** Average loss in dollars, as a positive number. */
  loss: number;
};

export type Score = {
  points: number;
  signals: Signal[];
  rushed: boolean;
  /** The loss this trade followed. Absent when the trade can't be scored. */
  after?: { profit: number; gap: number; streak: number };
};

export type Analysis = { usual: Usual; scores: Score[] };

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** For each trade, the index of the last trade to close at or before it opened, or -1. */
function previousClosed(trades: readonly Trade[], byClose: readonly number[]): number[] {
  const previous = new Array<number>(trades.length).fill(-1);
  const byOpen = trades.map((_, i) => i).sort((a, b) => trades[a].openTime - trades[b].openTime);
  let c = 0;
  let last = -1;
  for (const i of byOpen) {
    while (c < byClose.length && trades[byClose[c]].closeTime <= trades[i].openTime) last = byClose[c++];
    // A trade can't follow itself, even with equal open and close times.
    previous[i] = last === i ? -1 : last;
  }
  return previous;
}

/**
 * Scores every trade once, from the original history. A trade's score uses only
 * trades that closed before it opened, plus the trader's year-long averages.
 */
export function analyse(trades: readonly Trade[]): Analysis {
  const byClose = trades.map((_, i) => i).sort((a, b) => trades[a].closeTime - trades[b].closeTime);
  const previous = previousClosed(trades, byClose);

  const gaps: number[] = [];
  trades.forEach((t, i) => {
    const p = previous[i];
    if (p >= 0 && dayOf(trades[p].closeTime) === dayOf(t.openTime)) gaps.push(t.openTime - trades[p].closeTime);
  });
  const losses = trades.filter((t) => t.netProfit < 0);
  const usual: Usual = {
    gap: median(gaps),
    size: median(trades.map((t) => t.lots)),
    loss: losses.length ? -losses.reduce((sum, t) => sum + t.netProfit, 0) / losses.length : 0,
  };

  // Losses in a row up to and including each trade, in the order trades closed.
  const streaks = new Array<number>(trades.length).fill(0);
  let run = 0;
  for (const i of byClose) {
    run = trades[i].netProfit < 0 ? run + 1 : 0;
    streaks[i] = run;
  }

  const scores = trades.map((trade, i): Score => {
    const p = previous[i];
    const none: Score = { points: 0, signals: [], rushed: false };
    if (p < 0) return none;
    const loss = trades[p];
    const gap = trade.openTime - loss.closeTime;
    if (loss.netProfit >= 0) return none;
    if (dayOf(loss.closeTime) !== dayOf(trade.openTime)) return none;
    if (gap > HABIT.maxMinutesSinceLoss * 60_000) return none;

    const signals: Signal[] = [];
    if (gap < usual.gap * HABIT.fastGapShare) signals.push("fast");
    if (isOversized(trade, usual)) signals.push("bigger");
    if (-loss.netProfit > usual.loss) signals.push("bigLoss");
    if (streaks[p] >= HABIT.streakLength) signals.push("streak");
    const points = signals.reduce((sum, s) => sum + HABIT.points[s], 0);
    return { points, signals, rushed: points >= HABIT.rushedAt, after: { profit: loss.netProfit, gap, streak: streaks[p] } };
  });
  return { usual, scores };
}

export function isOversized(trade: Trade, usual: Usual): boolean {
  // Compare in hundredths: 0.15 is not "over" 1.5 x 0.1, whatever floats say.
  return Math.round(trade.lots * 10_000) > Math.round(usual.size * HABIT.bigSizeTimes * 10_000);
}
