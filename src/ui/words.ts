import { dollars } from "../core/format";
import type { GhostRun, Switches } from "../core/ghost";
import type { Score, Signal, Usual } from "../core/habits";
import type { Trade } from "../core/types";

export const times = (trade: Trade, usual: Usual) => `${(trade.lots / usual.size).toFixed(1).replace(/\.0$/, "")}×`;

function gapText(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} seconds` : `${Math.round(s / 60)} minutes`;
}

/** Each signal that fired, said with the number that fired it. */
export function signalText(signal: Signal, trade: Trade, score: Score, usual: Usual): string {
  const after = score.after!;
  switch (signal) {
    case "fast":
      return `back in ${gapText(after.gap)}`;
    case "bigger":
      return `${times(trade, usual)} usual size`;
    case "bigLoss":
      return "after a big loss";
    case "streak":
      return `${after.streak} losses in a row`;
  }
}

export const noneOn = (on: Switches) => !on.skipRushed && !on.usualSize && !on.stopAfterLosses;

/** The headline as one sentence, for screen readers and tests. */
export function headlineText(run: GhostRun): string {
  if (Math.round(run.difference) === 0) return "You’d have the same balance";
  return `You’d have ${dollars(run.difference)} ${run.difference > 0 ? "more" : "less"}`;
}

export function changedText(run: GhostRun, on: Switches): string {
  if (noneOn(on)) return "Turn on a switch to change what the ghost would have done.";
  if (run.changed === 0) return "No trades would have changed.";
  const n = `${run.changed}`;
  const s = run.changed === 1 ? "" : "s";
  const winners = run.changedWinners === 0 ? "none of them winners" : `${run.changedWinners} of them winner${run.changedWinners === 1 ? "" : "s"}`;
  const active = Object.values(on).filter(Boolean).length;
  // Finishes the sentence that the headline starts.
  if (active > 1) return `under these rules. ${n} trade${s} changed, ${winners}.`;
  if (on.skipRushed) return `if you had skipped ${n} rushed trade${s}, ${winners}.`;
  if (on.usualSize) return `if you had kept ${n} trade${s} to your usual size, ${winners}.`;
  return `if you had stopped after 3 losses. ${n} trade${s} left out, ${winners}.`;
}

export const SMALL_SAMPLE_TEXT = "Small sample, treat with care";
