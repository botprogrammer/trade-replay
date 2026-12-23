import type { Analysis } from "./habits";
import type { Trade } from "./types";

/** Trades worth stopping at: every rushed one, and the biggest tenth of all results. */
export function interestingTrades(trades: readonly Trade[], analysis: Analysis): number[] {
  const sizes = trades.map((t) => Math.abs(t.netProfit)).sort((a, b) => b - a);
  const big = sizes[Math.floor(sizes.length * 0.1)] ?? Infinity;
  return trades.flatMap((t, i) => (analysis.scores[i].rushed || Math.abs(t.netProfit) >= big ? [i] : []));
}

/** The next one after `current`, starting over at the end of the year. */
export function nextInteresting(list: readonly number[], current: number): number | null {
  if (list.length === 0) return null;
  return list.find((i) => i > current) ?? list[0];
}
