import { dayOf } from "./calendar";
import { HABIT, SMALL_SAMPLE, STARTING_BALANCE } from "./config";
import { isOversized, type Analysis } from "./habits";
import type { Trade } from "./types";

export type Switches = {
  skipRushed: boolean;
  usualSize: boolean;
  stopAfterLosses: boolean;
};

export type SwitchName = keyof Switches;

/** What the ghost did with one of the trader's trades. */
export type GhostAction = "same" | "resized" | "skippedRushed" | "skippedStopped";

export type GhostRun = {
  /** Per trade, in the order of the input. */
  actions: GhostAction[];
  /** The ghost's profit per trade; 0 when skipped. */
  profits: number[];
  /** Trades in the order they closed. */
  order: number[];
  /** Balances after 0, 1, 2, ... closed trades. Same length for both. */
  actual: number[];
  ghost: number[];
  /** Ghost final balance minus actual final balance. */
  difference: number;
  changed: number;
  changedWinners: number;
  smallSample: boolean;
  /** Position in the balance arrays where the two first differ, or -1. */
  split: number;
};

const cents = (dollars: number) => Math.round(dollars * 100);

/**
 * One pass over the whole history with every active switch at once. Switches
 * are never run apart and added up: a trade that one of them skips can't be
 * resized by another, and its loss doesn't count towards the daily limit.
 */
export function replayGhost(trades: readonly Trade[], analysis: Analysis, on: Switches): GhostRun {
  const byOpen = trades.map((_, i) => i).sort((a, b) => trades[a].openTime - trades[b].openTime);
  const order = trades.map((_, i) => i).sort((a, b) => trades[a].closeTime - trades[b].closeTime);
  const actions = new Array<GhostAction>(trades.length).fill("same");
  const profits = new Array<number>(trades.length).fill(0);

  /** The ghost's own losses that have not been counted yet, and today's count. */
  let pending: { closeTime: number }[] = [];
  let day = NaN;
  let losses = 0;

  for (const i of byOpen) {
    const trade = trades[i];
    const today = dayOf(trade.openTime);
    if (today !== day) {
      day = today;
      losses = 0;
    }
    // Only losses the ghost already knows about when this trade opens.
    pending = pending.filter((loss) => {
      if (loss.closeTime > trade.openTime) return true;
      if (dayOf(loss.closeTime) === day) losses++;
      return false;
    });

    if (on.skipRushed && analysis.scores[i].rushed) {
      actions[i] = "skippedRushed";
      continue;
    }
    let profit = trade.netProfit;
    if (on.usualSize && isOversized(trade, analysis.usual)) {
      actions[i] = "resized";
      profit = cents((trade.netProfit * analysis.usual.size) / trade.lots) / 100;
    }
    if (on.stopAfterLosses && losses >= HABIT.dailyLossLimit) {
      actions[i] = "skippedStopped";
      continue;
    }
    profits[i] = profit;
    if (profit < 0) pending.push({ closeTime: trade.closeTime });
  }

  // Sum in whole cents so that 300 additions can't drift.
  let real = cents(STARTING_BALANCE);
  let other = real;
  const actual = [real / 100];
  const ghost = [other / 100];
  let split = -1;
  order.forEach((i, k) => {
    real += cents(trades[i].netProfit);
    other += cents(profits[i]);
    actual.push(real / 100);
    ghost.push(other / 100);
    if (split < 0 && real !== other) split = k + 1;
  });

  const changed = actions.flatMap((a, i) => (a === "same" ? [] : [i]));
  return {
    actions,
    profits,
    order,
    actual,
    ghost,
    difference: (other - real) / 100,
    changed: changed.length,
    changedWinners: changed.filter((i) => trades[i].netProfit > 0).length,
    smallSample: changed.length > 0 && changed.length < SMALL_SAMPLE,
    split,
  };
}
