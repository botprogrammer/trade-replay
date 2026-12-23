import { MARKET_END, MARKET_START } from "../core/calendar";
import { lowerBound } from "../core/pyramid";
import { fromMarket, toMarket } from "../core/calendar";
import type { Market } from "../core/types";
import { clamp } from "./theme";

/** What the chart shows: `span` ms of market time starting at `t0`. */
export type Camera = { t0: number; span: number };

const YEAR = MARKET_END - MARKET_START;
export const MAX_SPAN = YEAR * 1.03;
export const MIN_SPAN = 1500;
export const YEAR_CAMERA: Readonly<Camera> = { t0: MARKET_START - YEAR * 0.01, span: MAX_SPAN };

export function clampCamera(cam: Camera): void {
  cam.span = clamp(cam.span, MIN_SPAN, MAX_SPAN);
  cam.t0 = clamp(cam.t0, YEAR_CAMERA.t0, YEAR_CAMERA.t0 + MAX_SPAN - cam.span);
}

/**
 * The closest zoom that still has a price change in view around `t`. In a dense
 * window that is 1.5 seconds. In a quiet hour ticks are a minute apart, and
 * going closer would only show an empty flat line.
 */
export function closestSpan(market: Market, t: number, limit: number): number {
  if (limit < 4) return MIN_SPAN;
  const i = clamp(lowerBound(market.time, fromMarket(t), 0, limit), 2, limit - 2);
  return Math.max(MIN_SPAN, toMarket(market.time[i + 1]) - toMarket(market.time[i - 2]));
}

/** Zoom by `factor` (below 1 is closer) keeping the time at screen fraction `at` still. */
export function zoomAt(cam: Camera, at: number, factor: number, minSpan = MIN_SPAN): void {
  const anchor = cam.t0 + cam.span * at;
  const closest = Math.min(minSpan, cam.span);
  cam.span = clamp(cam.span * factor, Math.max(closest, MIN_SPAN), MAX_SPAN);
  cam.t0 = anchor - cam.span * at;
  clampCamera(cam);
}

/**
 * Shortest-feeling path between two views (van Wijk and Nuij, 2003): far jumps
 * pull back, travel and dive in, short ones slide. Returns the view at `p`.
 */
export function flightPath(from: Camera, to: Camera): (p: number, out: Camera) => void {
  const rho = 1.25;
  const c0 = from.t0 + from.span / 2;
  const c1 = to.t0 + to.span / 2;
  const w0 = from.span;
  const w1 = to.span;
  const d = c1 - c0;
  if (Math.abs(d) < 1e-3 * Math.min(w0, w1)) {
    return (p, out) => {
      out.span = w0 * Math.pow(w1 / w0, p);
      out.t0 = c0 + d * p - out.span / 2;
    };
  }
  const r2 = rho * rho;
  const r4 = r2 * r2;
  const b0 = (w1 * w1 - w0 * w0 + r4 * d * d) / (2 * w0 * r2 * Math.abs(d));
  const b1 = (w1 * w1 - w0 * w0 - r4 * d * d) / (2 * w1 * r2 * Math.abs(d));
  const r0 = -Math.asinh(b0);
  const r1 = -Math.asinh(b1);
  const length = (r1 - r0) / rho;
  const cosh0 = Math.cosh(r0);
  const sinh0 = Math.sinh(r0);
  return (p, out) => {
    if (p === 1) {
      out.t0 = to.t0;
      out.span = to.span;
      return;
    }
    const r = rho * p * length + r0;
    const u = (w0 / r2) * (cosh0 * Math.tanh(r) - sinh0);
    out.span = (w0 * cosh0) / Math.cosh(r);
    out.t0 = c0 + Math.sign(d) * u - out.span / 2;
  };
}
