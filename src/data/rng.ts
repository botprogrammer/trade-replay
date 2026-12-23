/**
 * Seeded random numbers using only integer maths, + - * / and sqrt. IEEE 754
 * fixes the result of those exactly, whereas Math.log, sin or exp may differ in
 * the last bit between browsers and would break "same seed, same data".
 */
export type Rng = {
  /** Uniform in [0, 1). */
  next(): number;
  /** Uniform in [lo, hi). */
  range(lo: number, hi: number): number;
  /** Roughly normal, mean 0 and variance 1, never beyond ±3.5. */
  gauss(): number;
  chance(p: number): boolean;
};

const GAUSS_SCALE = Math.sqrt(3);

export function createRng(seed: number, stream = 0): Rng {
  // Mix the stream in, so interval 5 can be generated without intervals 0-4.
  let a = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(stream + 1, 0xc2b2ae35);
  a ^= a >>> 15;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    gauss: () => (next() + next() + next() + next() - 2) * GAUSS_SCALE,
    chance: (p) => next() < p,
  };
}
