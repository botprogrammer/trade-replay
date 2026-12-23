import { beforeAll, describe, expect, it } from "vitest";
import { MARKET_END, MARKET_START, fromMarket, toMarket } from "../../src/core/calendar";
import { buildPyramid, countUntil } from "../../src/core/pyramid";
import type { Market } from "../../src/core/types";
import { createPlan, generateYear } from "../../src/data/generate";
import { MAX_SPAN, MIN_SPAN, YEAR_CAMERA, closestSpan, flightPath, zoomAt, type Camera } from "../../src/render/camera";
import { buildColumns, createColumns } from "../../src/render/columns";

let market: Market;
const plan = createPlan();
beforeAll(() => {
  market = generateYear(plan).market;
});

describe("columns", () => {
  it("draws a number of points set by the screen, not by the ticks", () => {
    const out = createColumns();
    for (let span = MAX_SPAN; span > MIN_SPAN; span /= 1.7) {
      buildColumns(market, { t0: toMarket(market.time[500_000]) - span / 2, span }, 1440, market.count, out);
      expect(out.size).toBeGreaterThan(0);
      expect(out.size).toBeLessThanOrEqual(1440 * 1.5 + 2);
    }
  });

  it("never loses a spike: the high and low of every view match the raw ticks", () => {
    const out = createColumns();
    const spikes = plan.intervals.filter((i) => i.spike !== 0);
    expect(spikes.length).toBe(7);
    for (const spike of spikes) {
      let peak = spike.start;
      for (let i = spike.start; i < spike.start + spike.count; i++) {
        if (spike.spike > 0 ? market.bid[i] > market.bid[peak] : market.bid[i] < market.bid[peak]) peak = i;
      }
      const at = toMarket(market.time[peak]);
      for (let span = MAX_SPAN; span > MIN_SPAN; span /= 2.3) {
        for (const width of [390, 1440]) {
          const cam = span === MAX_SPAN ? { ...YEAR_CAMERA } : { t0: at - span / 2, span };
          buildColumns(market, cam, width, market.count, out);
          let found = false;
          for (let c = 0; c < out.size; c++) {
            const near = Math.abs(out.t[c] - at) <= (3 * span) / width;
            if (near && (out.max[c] === market.bid[peak] || out.min[c] === market.bid[peak])) found = true;
          }
          expect(found).toBe(true);
        }
      }
    }
  });

  it("reads nothing past the limit: scrambling the future changes no column", () => {
    const now = toMarket(market.time[612_345]);
    const limit = countUntil(market.time, fromMarket(now));
    expect(limit).toBe(612_346);
    const bid = market.bid.slice();
    for (let i = limit; i < bid.length; i++) bid[i] = 100 + ((i * 7919) % 900_000);
    const scrambled: Market = { ...market, bid, pyramid: buildPyramid(bid) };
    for (let span = MAX_SPAN; span > MIN_SPAN; span /= 1.9) {
      const cam = { t0: now - span * 0.7, span };
      const a = createColumns();
      const b = createColumns();
      buildColumns(market, cam, 1000, limit, a);
      buildColumns(scrambled, cam, 1000, limit, b);
      expect(b).toEqual(a);
      for (let c = 0; c < a.size; c++) expect(a.t[c]).toBeLessThanOrEqual(now);
    }
  });
});

describe("camera", () => {
  it("zooms from the year to a few ticks around the pointer without moving it", () => {
    const cam: Camera = { ...YEAR_CAMERA };
    const at = 0.4;
    const anchor = cam.t0 + at * cam.span;
    const out = createColumns();
    for (let i = 0; i < 80; i++) zoomAt(cam, at, 0.7, closestSpan(market, anchor, market.count));
    expect(Math.abs(cam.t0 + at * cam.span - anchor)).toBeLessThan(1);
    buildColumns(market, cam, 1440, market.count, out);
    expect(out.visible).toBeGreaterThanOrEqual(1);
    expect(out.visible).toBeLessThanOrEqual(10);
  });

  it("flies from one view to another, ending exactly on target", () => {
    const from = { t0: MARKET_START, span: 5e9 };
    const to = { t0: MARKET_END - 9e9, span: 120_000 };
    const path = flightPath(from, to);
    const cam = { t0: 0, span: 0 };
    path(0, cam);
    expect(cam.span / from.span).toBeCloseTo(1, 6);
    expect(Math.abs(cam.t0 - from.t0)).toBeLessThan(5);
    path(1, cam);
    expect(cam).toEqual(to);
    path(0.999999, cam);
    expect(cam.span / to.span).toBeCloseTo(1, 3);
  });
});
