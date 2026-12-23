import { fromMarket, toMarket } from "../core/calendar";
import { lowerBound, rangeMinMax } from "../core/pyramid";
import type { Market } from "../core/types";
import type { Camera } from "./camera";

/**
 * The price line reduced to at most ~1.5 points per pixel. Each column keeps the
 * true min and max of its ticks, so a one-tick spike is still there from a year
 * away. Where a column holds a single tick, it sits at that tick's exact time,
 * so zooming in turns the band into a line and the line into ticks with no
 * switch between drawing modes.
 */
export type Columns = {
  size: number;
  t: Float64Array; // market ms
  min: Int32Array;
  max: Int32Array;
  last: Int32Array;
  /** Ticks with a time inside the view. */
  visible: number;
  /** Ticks first..end (exclusive) are drawn, including one neighbour each side. */
  first: number;
  end: number;
  /** True when every column is exactly one tick. */
  exact: boolean;
};

export const MAX_COLUMNS = 8192;

export function createColumns(): Columns {
  return {
    size: 0,
    t: new Float64Array(MAX_COLUMNS),
    min: new Int32Array(MAX_COLUMNS),
    max: new Int32Array(MAX_COLUMNS),
    last: new Int32Array(MAX_COLUMNS),
    visible: 0,
    first: 0,
    end: 0,
    exact: false,
  };
}

const range = { min: 0, max: 0 };

/** `limit` is the number of ticks the viewer may know about. Nothing at or past it is read. */
export function buildColumns(market: Market, cam: Camera, width: number, limit: number, out: Columns): void {
  const { time, bid } = market;
  const from = lowerBound(time, fromMarket(cam.t0), 0, limit);
  const to = lowerBound(time, fromMarket(cam.t0 + cam.span), from, limit);
  const first = Math.max(0, from - 1);
  const end = Math.min(limit, to + 1);
  out.visible = to - from;
  out.first = first;
  out.end = end;
  out.size = 0;
  out.exact = end - first <= Math.min(width * 1.5, MAX_COLUMNS);
  if (end <= first) return;

  let n = 0;
  if (out.exact) {
    for (let i = first; i < end; i++, n++) {
      out.t[n] = toMarket(time[i]);
      out.min[n] = out.max[n] = out.last[n] = bid[i];
    }
    out.size = n;
    return;
  }

  // Buckets are a power of two wide and aligned to absolute time, so panning
  // moves the same shapes across the screen instead of re-cutting them.
  const step = Math.pow(2, Math.ceil(Math.log2(cam.span / width) - 0.35));
  let bucket = Math.floor(toMarket(time[first]) / step);
  let i = first;
  while (i < end && n < MAX_COLUMNS) {
    const edge = fromMarket((bucket + 1) * step);
    // Gallop, then search: neighbouring buckets are close together in the array.
    let reach = 1;
    while (i + reach < end && time[i + reach] < edge) reach *= 2;
    const next = lowerBound(time, edge, i, Math.min(end, i + reach + 1));
    if (next === i) {
      bucket = Math.max(bucket + 1, Math.floor(toMarket(time[i]) / step));
      continue;
    }
    if (next - i === 1) {
      out.t[n] = toMarket(time[i]);
      out.min[n] = out.max[n] = bid[i];
    } else {
      rangeMinMax(market, i, next, range);
      out.t[n] = (bucket + 0.5) * step;
      out.min[n] = range.min;
      out.max[n] = range.max;
    }
    out.last[n] = bid[next - 1];
    n++;
    i = next;
    bucket++;
  }
  // The final bucket may be cut short by the present; don't draw it ahead of it.
  const lastTick = toMarket(time[end - 1]);
  if (out.t[n - 1] > lastTick) out.t[n - 1] = lastTick;
  out.size = n;
}
