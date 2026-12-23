import type { Market, PyramidLevel } from "./types";

const BASE = 8;
const FACTOR = 4;

/** Min/max of every block of 8, 32, 128, ... ticks. About 8% on top of the raw ticks. */
export function buildPyramid(bid: Int32Array): PyramidLevel[] {
  const levels: PyramidLevel[] = [];
  let size = BASE;
  let min = new Int32Array(Math.ceil(bid.length / BASE));
  let max = new Int32Array(min.length);
  for (let b = 0; b < min.length; b++) {
    const start = b * BASE;
    const end = Math.min(start + BASE, bid.length);
    let lo = bid[start];
    let hi = lo;
    for (let i = start + 1; i < end; i++) {
      const v = bid[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    min[b] = lo;
    max[b] = hi;
  }
  levels.push({ size, min, max });
  while (min.length > FACTOR) {
    const n = Math.ceil(min.length / FACTOR);
    const nextMin = new Int32Array(n);
    const nextMax = new Int32Array(n);
    for (let b = 0; b < n; b++) {
      const start = b * FACTOR;
      const end = Math.min(start + FACTOR, min.length);
      let lo = min[start];
      let hi = max[start];
      for (let i = start + 1; i < end; i++) {
        if (min[i] < lo) lo = min[i];
        if (max[i] > hi) hi = max[i];
      }
      nextMin[b] = lo;
      nextMax[b] = hi;
    }
    min = nextMin;
    max = nextMax;
    size *= FACTOR;
    levels.push({ size, min, max });
  }
  return levels;
}

/**
 * Exact min and max bid over ticks [from, to), written to `out` to avoid
 * allocating in the frame loop. Reads O(log n) blocks and never touches a tick
 * at or past `to`, which is what keeps the future out of a replay.
 */
export function rangeMinMax(market: Market, from: number, to: number, out: { min: number; max: number }): void {
  const { bid, pyramid } = market;
  let lo = Infinity;
  let hi = -Infinity;
  let i = from;
  while (i < to) {
    let level = -1;
    while (level + 1 < pyramid.length) {
      const size = pyramid[level + 1].size;
      if (i % size !== 0 || i + size > to) break;
      level++;
    }
    if (level < 0) {
      const v = bid[i++];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    } else {
      const { size, min, max } = pyramid[level];
      const b = i / size;
      if (min[b] < lo) lo = min[b];
      if (max[b] > hi) hi = max[b];
      i += size;
    }
  }
  out.min = lo;
  out.max = hi;
}

/** First index in [from, to) whose time is >= t. */
export function lowerBound(time: Float64Array, t: number, from = 0, to = time.length): number {
  let lo = from;
  let hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (time[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Number of ticks with time <= t: everything a viewer at `t` is allowed to know. */
export function countUntil(time: Float64Array, t: number): number {
  let lo = 0;
  let hi = time.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (time[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
