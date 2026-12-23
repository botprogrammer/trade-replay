import { beforeAll, describe, expect, it } from "vitest";
import { DAY, HOUR, YEAR_END, YEAR_START, dayOf, fromMarket, isOpen, toMarket } from "../../src/core/calendar";
import { rangeMinMax } from "../../src/core/pyramid";
import type { Dataset } from "../../src/core/types";
import { createPlan, generateOpening, generateYear, openingTradeIndex } from "../../src/data/generate";
import type { Plan } from "../../src/data/plan";

let plan: Plan;
let data: Dataset;
beforeAll(() => {
  plan = createPlan();
  data = generateYear(plan);
});

const seconds = (ms: number) => ms / 1000;

describe("ticks", () => {
  it("has exactly 1,000,000, strictly in order, covering one year", () => {
    const { time, bid, spread, count } = data.market;
    expect(count).toBe(1_000_000);
    expect([time.length, bid.length, spread.length]).toEqual([1_000_000, 1_000_000, 1_000_000]);
    let outOfOrder = 0;
    for (let i = 1; i < count; i++) if (time[i] <= time[i - 1]) outOfOrder++;
    expect(outOfOrder).toBe(0);
    expect(time[0]).toBeGreaterThanOrEqual(YEAR_START);
    expect(time[0] - YEAR_START).toBeLessThan(HOUR);
    expect(time[count - 1]).toBeLessThan(YEAR_END);
    expect(YEAR_END - time[count - 1]).toBeLessThan(HOUR);
  });

  it("is identical every time for the same seed, and different for another", () => {
    const again = generateYear(createPlan());
    expect(again.trades).toEqual(data.trades);
    for (const key of ["time", "bid", "spread"] as const) {
      expect(Buffer.compare(Buffer.from(again.market[key].buffer), Buffer.from(data.market[key].buffer))).toBe(0);
    }
    const other = generateYear(createPlan(7), 7);
    expect(other.market.bid.slice(0, 100)).not.toEqual(data.market.bid.slice(0, 100));
  });

  it("has no ticks while the market is closed", () => {
    const { time, count } = data.market;
    let closed = 0;
    for (let i = 0; i < count; i++) if (!isOpen(time[i])) closed++;
    expect(closed).toBe(0);
  });

  it("puts about 700,000 ticks in dense windows, several per second", () => {
    const dense = plan.intervals.filter((i) => i.dense);
    const ticks = dense.reduce((sum, i) => sum + i.count, 0);
    const span = dense.reduce((sum, i) => sum + seconds(i.to - i.from), 0);
    expect(ticks).toBe(700_000);
    expect(ticks / span).toBeGreaterThan(3);
    expect(ticks / span).toBeLessThan(10);
  });

  it("has calm and volatile weeks and a small, positive spread", () => {
    const { time, bid, spread, count } = data.market;
    const ranges: number[] = [];
    const out = { min: 0, max: 0 };
    let start = 0;
    for (let i = 1; i <= count; i++) {
      if (i === count || dayOf(time[i]) !== dayOf(time[start])) {
        rangeMinMax(data.market, start, i, out);
        if (i - start > 500) ranges.push(out.max - out.min);
        start = i;
      }
    }
    ranges.sort((a, b) => a - b);
    const at = (q: number) => ranges[Math.floor(q * (ranges.length - 1))];
    expect(at(0.9) / at(0.1)).toBeGreaterThan(2.5);
    let widest = 0;
    let narrowest = 255;
    for (const s of spread) {
      if (s > widest) widest = s;
      if (s < narrowest) narrowest = s;
    }
    expect(narrowest).toBeGreaterThan(0);
    expect(widest).toBeLessThan(100); // under $1 on a price above $2,000
    expect(Math.min(...bid.slice(0, 1000))).toBeGreaterThan(100_000);
  });
});

describe("trades", () => {
  it("has about 300, each lasting 30 seconds to 10 minutes, never overlapping", () => {
    expect(data.trades.length).toBeGreaterThanOrEqual(280);
    expect(data.trades.length).toBeLessThanOrEqual(320);
    data.trades.forEach((t, i) => {
      const length = seconds(t.closeTime - t.openTime);
      expect(length).toBeGreaterThanOrEqual(30);
      expect(length).toBeLessThanOrEqual(600);
      if (i > 0) expect(t.openTime).toBeGreaterThan(data.trades[i - 1].closeTime);
    });
  });

  it("takes every price from a tick: buys open at ask and close at bid, sells the opposite", () => {
    const { time, bid, spread } = data.market;
    const index = new Map<number, number>();
    time.forEach((t, i) => index.set(t, i));
    for (const t of data.trades) {
      const open = index.get(t.openTime)!;
      const close = index.get(t.closeTime)!;
      const [openCents, closeCents] =
        t.side === "buy" ? [bid[open] + spread[open], bid[close]] : [bid[open], bid[close] + spread[close]];
      expect(t.openPrice).toBe(openCents / 100);
      expect(t.closePrice).toBe(closeCents / 100);
    }
  });

  it("works out profit as move x lots x 100, so $1 at 0.1 lots is $10", () => {
    for (const t of data.trades) {
      const move = t.side === "buy" ? t.closePrice - t.openPrice : t.openPrice - t.closePrice;
      expect(t.netProfit).toBeCloseTo(move * t.lots * 100, 2);
    }
  });

  it("plants at least 30 fast, bigger, same-direction re-entries after a loss, and some win", () => {
    const planted = plan.trades.flatMap((t, i) => (t.planted ? [i] : []));
    expect(planted.length).toBeGreaterThanOrEqual(30);
    for (const i of planted) {
      const previous = data.trades[i - 1];
      const trade = data.trades[i];
      expect(previous.netProfit).toBeLessThan(0);
      expect(trade.side).toBe(previous.side);
      expect(trade.lots).toBeGreaterThan(0.15);
      expect(seconds(trade.openTime - previous.closeTime)).toBeLessThan(120);
    }
    const winners = planted.filter((i) => data.trades[i].netProfit > 0).length;
    expect(winners).toBeGreaterThan(3);
    expect(winners).toBeLessThan(planted.length);
  });
});

describe("opening window", () => {
  it("matches the same stretch of the full year tick for tick", () => {
    const opening = generateOpening(plan);
    expect(opening.trade).toEqual(data.trades[openingTradeIndex(plan)]);
    const base = data.market.time.indexOf(opening.market.time[0]);
    const end = base + opening.market.count;
    expect(opening.market.count).toBeGreaterThan(500);
    expect(opening.market.time).toEqual(data.market.time.slice(base, end));
    expect(opening.market.bid).toEqual(data.market.bid.slice(base, end));
  });
});

describe("min/max pyramid", () => {
  it("agrees with a brute-force scan on awkward ranges", () => {
    const { bid } = data.market;
    const out = { min: 0, max: 0 };
    for (const [from, to] of [[0, 1], [3, 9], [7, 1000], [12_345, 543_210], [999_000, 1_000_000], [0, 1_000_000]]) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = from; i < to; i++) {
        lo = Math.min(lo, bid[i]);
        hi = Math.max(hi, bid[i]);
      }
      rangeMinMax(data.market, from, to, out);
      expect(out).toEqual({ min: lo, max: hi });
    }
  });
});

describe("market calendar", () => {
  it("cuts weekends out and converts back", () => {
    const friday = Date.UTC(2025, 2, 7, 21, 59, 59);
    const sunday = Date.UTC(2025, 2, 9, 22, 0, 1);
    expect(toMarket(sunday) - toMarket(friday)).toBe(2000);
    expect(isOpen(Date.UTC(2025, 2, 8))).toBe(false);
    for (let t = YEAR_START; t < YEAR_END; t += DAY / 3) if (isOpen(t)) expect(fromMarket(toMarket(t))).toBe(t);
  });
});
