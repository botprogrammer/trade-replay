import { describe, expect, it } from "vitest";
import { HABIT } from "../../src/core/config";
import { replayGhost, type Switches } from "../../src/core/ghost";
import { analyse, median, type Analysis } from "../../src/core/habits";
import { interestingTrades, nextInteresting } from "../../src/core/interesting";
import type { Trade } from "../../src/core/types";
import { createPlan, generateYear } from "../../src/data/generate";

const MIN = 60_000;
const at = (day: number, hour: number, minute = 0, second = 0) => Date.UTC(2025, 2, day, hour, minute, second);

/** A one-minute trade. Price doesn't matter to this logic; profit, size and time do. */
let nextId = 0;
const trade = (openTime: number, netProfit: number, lots = 0.1, minutes = 1): Trade => ({
  id: `t${nextId++}`, side: "buy", lots, openTime, closeTime: openTime + minutes * MIN, openPrice: 2000, closePrice: 2001, netProfit,
});

/**
 * Quiet background: four days of three trades an hour apart, so the usual gap
 * is 59 minutes, the usual size 0.1 and the average loss $20 or near it.
 */
const background = (): Trade[] =>
  [10, 11, 12, 13].flatMap((day) => [trade(at(day, 8), 30), trade(at(day, 9), -20), trade(at(day, 11), 30)]);

/** Scores the last trade of `extra` against the background. */
const scoreLast = (extra: Trade[]) => {
  const all = [...background(), ...extra];
  const { scores, usual } = analyse(all);
  return { ...scores[all.length - 1], usual };
};

const only = (on: Partial<Switches>): Switches => ({ skipRushed: false, usualSize: false, stopAfterLosses: false, ...on });

describe("usual values", () => {
  it("uses the median gap on the same day, the median size and the average loss", () => {
    const { usual } = analyse(background());
    // Gaps are 59 and 119 minutes, four of each.
    expect(usual).toEqual({ gap: 89 * MIN, size: 0.1, loss: 20 });
    expect(median([3, 1, 2])).toBe(2);
    expect(median([])).toBe(0);
  });
});

describe("scoring signals, one at a time", () => {
  const day = 14;
  it("fast: 2 points when the gap is under half the usual gap", () => {
    const score = scoreLast([trade(at(day, 9), -5), trade(at(day, 9, 11), 10)]);
    expect(score.signals).toEqual(["fast"]);
    expect(score.points).toBe(2);
    expect(score.rushed).toBe(false);
  });

  it("fast: not at exactly half", () => {
    const trades = [trade(at(day, 9), -5), trade(at(day, 9, 41), 10)];
    const { scores, usual } = analyse(trades);
    // The only gap is its own usual gap, so half of it is well below it.
    expect(usual.gap).toBe(40 * MIN);
    expect(scores[1].signals).toEqual([]);
    const four = [trade(at(day, 9), -5), trade(at(day, 9, 21), 5), trade(at(day, 10, 2), 5), trade(at(day, 10, 43), 5)];
    const second = analyse(four);
    expect(second.usual.gap).toBe(40 * MIN); // gaps: 20, 40, 40
    expect(second.scores[1].after?.gap).toBe(20 * MIN); // exactly half
    expect(second.scores[1].signals).toEqual([]);
  });

  it("bigger: 2 points when the size is over 1.5 times usual, not at exactly 1.5", () => {
    const over = scoreLast([trade(at(day, 9), -5), trade(at(day, 9, 56), 10, 0.16)]);
    expect(over.signals).toEqual(["bigger"]);
    expect(over.points).toBe(2);
    const exactly = scoreLast([trade(at(day, 9), -5), trade(at(day, 9, 56), 10, 0.15)]);
    expect(exactly.signals).toEqual([]);
  });

  it("bigLoss: 1 point when the loss before it was bigger than average", () => {
    const score = scoreLast([trade(at(day, 9), -90), trade(at(day, 9, 56), 10)]);
    expect(score.signals).toEqual(["bigLoss"]);
    expect(score.points).toBe(1);
  });

  it("streak: 1 point after two or more losses in a row", () => {
    const score = scoreLast([trade(at(day, 7), -5), trade(at(day, 9), -5), trade(at(day, 9, 56), 10)]);
    expect(score.signals).toEqual(["streak"]);
    expect(score.points).toBe(1);
    const broken = scoreLast([trade(at(day, 6), -5), trade(at(day, 7), 5), trade(at(day, 9), -5), trade(at(day, 9, 56), 10)]);
    expect(broken.signals).toEqual([]);
  });

  it("flags at 4 points and not at 3", () => {
    const four = scoreLast([trade(at(day, 9), -5), trade(at(day, 9, 2), 10, 0.3)]);
    expect(four.signals).toEqual(["fast", "bigger"]);
    expect(four.points).toBe(4);
    expect(four.rushed).toBe(true);
    const three = scoreLast([trade(at(day, 9), -90), trade(at(day, 9, 2), 10)]);
    expect(three.points).toBe(3);
    expect(three.rushed).toBe(false);
    const six = scoreLast([trade(at(day, 7), -5), trade(at(day, 9), -90), trade(at(day, 9, 2), 10, 0.3)]);
    expect(six.points).toBe(6);
  });
});

describe("when a trade can be scored at all", () => {
  const day = 14;
  it("not after a win", () => {
    expect(scoreLast([trade(at(day, 9), 5), trade(at(day, 9, 2), -10, 0.3)]).points).toBe(0);
  });
  it("not more than 60 minutes after the loss, but at exactly 60", () => {
    const late = scoreLast([trade(at(day, 9), -90), trade(at(day, 10, 1, 1), 10, 0.3)]);
    expect(late.points).toBe(0);
    const justIn = scoreLast([trade(at(day, 9), -90), trade(at(day, 10, 1), 10, 0.3)]);
    expect(justIn.signals).toContain("bigger");
  });
  it("not when the loss was the day before, even minutes earlier", () => {
    expect(scoreLast([trade(at(14, 23, 57), -90), trade(at(15, 0, 1), 10, 0.3)]).points).toBe(0);
  });
  it("looks at the last trade to close, not the last to open", () => {
    // A long loser is still open when a short winner opens and closes.
    const long = trade(at(day, 9), -90, 0.1, 30);
    const short = trade(at(day, 9, 5), 5);
    const after = trade(at(day, 9, 32), 10, 0.3);
    expect(scoreLast([long, short, after]).rushed).toBe(true);
    // Before the loser has closed, the trader doesn't have a loss yet.
    const during = trade(at(day, 9, 10), 10, 0.3);
    expect(scoreLast([long, short, during]).points).toBe(0);
  });
});

/** day 14: loss, rushed loss, rushed winner. Day 15: four spaced losses, then a win. */
const history = (): Trade[] => [
  ...background(),
  trade(at(14, 9), -30),
  trade(at(14, 9, 2), -100, 0.4),
  trade(at(14, 9, 5), 60, 0.3),
  trade(at(17, 8), -10),
  trade(at(17, 10), -10),
  trade(at(17, 12), -10),
  trade(at(17, 14), -10),
  trade(at(17, 16), 25),
];
const FIRST = 12; // index of the first trade after the background
const run = (trades: Trade[], on: Partial<Switches>, analysis: Analysis = analyse(trades)) => replayGhost(trades, analysis, only(on));

describe("switches", () => {
  it("with none on, the ghost is the trader", () => {
    const result = run(history(), {});
    expect(result.ghost).toEqual(result.actual);
    expect(result).toMatchObject({ difference: 0, changed: 0, changedWinners: 0, split: -1, smallSample: false });
  });

  it("Skip rushed trades leaves out every flagged trade, winners included", () => {
    const result = run(history(), { skipRushed: true });
    expect(result.actions.slice(FIRST, FIRST + 3)).toEqual(["same", "skippedRushed", "skippedRushed"]);
    expect(result.difference).toBe(40); // +100 for the loss avoided, -60 for the winner missed
    expect(result.changed).toBe(2);
    expect(result.changedWinners).toBe(1);
    expect(result.smallSample).toBe(true);
    expect(result.actual[result.split]).not.toBe(result.ghost[result.split]);
    expect(result.actual.slice(0, result.split)).toEqual(result.ghost.slice(0, result.split));
  });

  it("Keep my usual size scales size and profit back, only over 1.5 times", () => {
    const trades = [...history(), trade(at(18, 9), 14, 0.14)];
    const result = run(trades, { usualSize: true });
    expect(result.actions.filter((a) => a === "resized").length).toBe(2);
    expect(result.profits[FIRST + 1]).toBe(-25); // -100 at 0.4 is -25 at 0.1
    expect(result.profits[FIRST + 2]).toBe(20); // 60 at 0.3 is 20 at 0.1
    expect(result.profits.at(-1)).toBe(14);
    expect(result.difference).toBe(75 - 40);
  });

  it("Stop after 3 losses leaves out the rest of that day only", () => {
    const trades = [...history(), trade(at(18, 9), 11)];
    const result = run(trades, { stopAfterLosses: true });
    expect(result.actions.slice(FIRST + 3)).toEqual(["same", "same", "same", "skippedStopped", "skippedStopped", "same"]);
    expect(result.difference).toBe(10 - 25);
  });

  it("Stop after 3 losses waits until the third loss has closed", () => {
    const trades = [
      trade(at(3, 9), -10), trade(at(3, 10), -10),
      trade(at(3, 11), -10, 0.1, 10), // still open when the next one starts
      trade(at(3, 11, 5), 40),
      trade(at(3, 12), 70),
    ];
    const result = run(trades, { stopAfterLosses: true });
    expect(result.actions).toEqual(["same", "same", "same", "same", "skippedStopped"]);
  });
});

describe("switches combined", () => {
  it("replays once: a skipped loss doesn't count towards the ghost's 3 losses", () => {
    const trades = [
      ...background(),
      trade(at(14, 9), -30),
      trade(at(14, 9, 2), -100, 0.4), // rushed
      trade(at(14, 11), -10),
      trade(at(14, 13), 50), // the trader has 3 losses by now, the ghost has 2
      trade(at(14, 15), -10),
      trade(at(14, 17), 80), // now the ghost has 3 as well
    ];
    const stop = run(trades, { stopAfterLosses: true });
    const skip = run(trades, { skipRushed: true });
    const both = run(trades, { skipRushed: true, stopAfterLosses: true });
    expect(both.actions.slice(FIRST)).toEqual(["same", "skippedRushed", "same", "same", "same", "skippedStopped"]);
    expect(stop.difference).toBe(-50 + 10 - 80);
    expect(skip.difference).toBe(100);
    expect(both.difference).toBe(100 - 80);
    // Adding separate results together would have been wrong.
    expect(both.difference).not.toBe(stop.difference + skip.difference);
  });

  it("skips a rushed trade before thinking about its size", () => {
    const result = run(history(), { skipRushed: true, usualSize: true, stopAfterLosses: true });
    expect(result.actions[FIRST + 1]).toBe("skippedRushed");
    expect(result.actions).not.toContain("resized");
    expect(result.difference).toBe(40 + 10 - 25);
  });

  it("keeps the flags from the original history whatever the ghost does", () => {
    const trades = history();
    const analysis = analyse(trades);
    const before = structuredClone(analysis);
    run(trades, { skipRushed: true, usualSize: true, stopAfterLosses: true }, analysis);
    expect(analysis).toEqual(before);
    expect(analysis.scores[FIRST + 2].rushed).toBe(true); // follows a loss the ghost never had
  });
});

describe("a ghost that does worse", () => {
  it("reports a negative difference when the rushed trades were winners", () => {
    const trades = [...background(), trade(at(14, 9), -30), trade(at(14, 9, 2), 200, 0.4)];
    const result = run(trades, { skipRushed: true });
    expect(result.difference).toBe(-200);
    expect(result.changed).toBe(1);
    expect(result.changedWinners).toBe(1);
    expect(result.ghost.at(-1)).toBe(result.actual.at(-1)! - 200);
  });
});

describe("the generated year", () => {
  const plan = createPlan();
  const { trades } = generateYear(plan);
  const analysis = analyse(trades);

  it("finds the planted habit from the trades alone, and little else", () => {
    const planted = plan.trades.flatMap((t, i) => (t.planted ? [i] : []));
    const found = analysis.scores.flatMap((s, i) => (s.rushed ? [i] : []));
    expect(planted.every((i) => found.includes(i))).toBe(true);
    expect(found.length - planted.length).toBeLessThanOrEqual(3);
  });

  it("only flags scorable trades with 4 points or more", () => {
    analysis.scores.forEach((s) => {
      expect(s.rushed).toBe(s.points >= HABIT.rushedAt);
      expect(s.points).toBe(s.signals.reduce((sum, x) => sum + HABIT.points[x], 0));
    });
  });

  it("ends on a difference that matches a sum over the skipped trades", () => {
    const result = replayGhost(trades, analysis, only({ skipRushed: true }));
    const skipped = trades.filter((_, i) => analysis.scores[i].rushed).reduce((sum, t) => sum + t.netProfit, 0);
    expect(result.difference).toBeCloseTo(-skipped, 2);
    expect(result.changedWinners).toBeGreaterThan(0);
  });

  it("steps through interesting trades in order and starts over", () => {
    const list = interestingTrades(trades, analysis);
    expect(list.length).toBeGreaterThan(30);
    expect(nextInteresting(list, list[3])).toBe(list[4]);
    expect(nextInteresting(list, list.at(-1)!)).toBe(list[0]);
    expect(nextInteresting([], 3)).toBeNull();
  });
});
