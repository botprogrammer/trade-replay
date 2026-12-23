import { DAY, HOUR, MINUTE, SECOND, fromMarket, isOpen, toMarket } from "../core/calendar";
import type { Camera } from "./camera";
import { smoothstep } from "./theme";

export type AxisLabel = { at: number; text: string; alpha: number };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => (n < 10 ? `0${n}` : String(n));

/** Coarse to fine, each a multiple of the next, so labels only ever get joined by others. */
const STEPS = [
  DAY, 12 * HOUR, 6 * HOUR, 3 * HOUR, HOUR, 30 * MINUTE, 10 * MINUTE, 5 * MINUTE, MINUTE,
  30 * SECOND, 10 * SECOND, 5 * SECOND, SECOND, 500, 100,
];

function clockText(real: number, step: number): string {
  const d = new Date(real);
  const hm = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  if (step >= MINUTE) return hm;
  const s = `${hm}:${two(d.getUTCSeconds())}`;
  return step >= SECOND ? s : `${s}.${Math.floor(d.getUTCMilliseconds() / 100)}`;
}

/** Time labels whose opacity depends only on their spacing, so nothing pops while zooming. */
export function timeLabels(cam: Camera, width: number): AxisLabel[] {
  const labels: AxisLabel[] = [];
  const taken: [number, number][] = [];
  const perMs = width / cam.span;
  const start = fromMarket(cam.t0);
  const end = fromMarket(cam.t0 + cam.span);
  const add = (real: number, text: string, alpha: number) => {
    const at = (toMarket(real) - cam.t0) * perMs;
    const half = text.length * 3.6 + 6;
    if (at < -half || at > width + half) return;
    if (taken.some(([a, b]) => at + half > a && at - half < b)) return;
    taken.push([at - half, at + half]);
    // Let labels fade at the edges instead of being cut in half by them.
    const inside = smoothstep(half - 8, half + 14, Math.min(at, width - at));
    if (inside > 0) labels.push({ at, text, alpha: alpha * inside });
  };

  const first = new Date(start);
  for (let m = 0; m < 14; m++) {
    const real = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m, 1);
    if (real > end) break;
    if (real >= start) add(real, MONTHS[new Date(real).getUTCMonth()], 1);
  }
  const weekAlpha = smoothstep(46, 84, 5 * DAY * perMs);
  const dayAlpha = smoothstep(46, 84, DAY * perMs);
  if (weekAlpha > 0) {
    for (let real = Math.ceil(start / DAY) * DAY; real <= end; real += DAY) {
      if (!isOpen(real)) continue;
      const d = new Date(real);
      const date = d.getUTCDate();
      const alpha = date % 7 === 1 && date < 29 ? weekAlpha : dayAlpha;
      if (alpha > 0) add(real, `${date} ${MONTHS[d.getUTCMonth()]}`, alpha);
    }
  }
  for (let k = 1; k < STEPS.length; k++) {
    const step = STEPS[k];
    const alpha = smoothstep(58, 100, step * perMs);
    if (alpha <= 0) break;
    for (let real = Math.ceil(start / step) * step; real <= end; real += step) {
      if (real % STEPS[k - 1] === 0 || !isOpen(real)) continue;
      add(real, clockText(real, step), alpha);
    }
  }
  return labels;
}

const PRICE_STEPS = [50000, 10000, 5000, 1000, 500, 100, 50, 10, 5, 1];

/** Price labels in cents, faded by spacing in the same way. */
export function priceLabels(lo: number, hi: number, height: number): AxisLabel[] {
  const labels: AxisLabel[] = [];
  const perCent = height / (hi - lo);
  PRICE_STEPS.forEach((step, k) => {
    const alpha = smoothstep(26, 52, step * perCent);
    if (alpha <= 0 || (hi - lo) / step > 60) return;
    for (let c = Math.ceil(lo / step) * step; c <= hi; c += step) {
      if (k > 0 && c % PRICE_STEPS[k - 1] === 0) continue;
      const text = (c / 100).toLocaleString("en-US", { minimumFractionDigits: step < 100 ? 2 : 0, maximumFractionDigits: 2 });
      labels.push({ at: c, text, alpha });
    }
  });
  return labels;
}
