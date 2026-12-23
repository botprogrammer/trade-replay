import { MARKET_END, MARKET_START } from "../core/calendar";
import type { GhostRun } from "../core/ghost";
import type { Ctx } from "./chart";
import { COLOR, FONT, lerp, rgba } from "./theme";

export type RaceData = {
  /** Market time of each closed trade; entry 0 is the start of the year. */
  times: Float64Array;
  actual: readonly number[];
  run: GhostRun;
};

/** Balances known at `now`: the number of entries, always at least 1. */
export function knownCount(times: Float64Array, now: number): number {
  let lo = 1;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= now) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The two balance lines. Only ever scaled to and drawn from what has happened by `now`. */
export class RacePainter {
  width = 0;
  height = 0;
  private lo = NaN;
  private hi = NaN;

  /** Returns true while the vertical scale is still settling. */
  draw(ctx: Ctx, data: RaceData | null, ghost: Float64Array, now: number, ease: number): boolean {
    const { width: w, height: h } = this;
    ctx.clearRect(0, 0, w, h);
    if (!data) return false;
    const { times, actual, run } = data;
    const n = knownCount(times, now);

    let lo = actual[0];
    let hi = lo;
    for (let i = 0; i < n; i++) {
      lo = Math.min(lo, actual[i], ghost[i]);
      hi = Math.max(hi, actual[i], ghost[i]);
    }
    const room = Math.max(60, (hi - lo) * 0.12);
    lo -= room;
    hi += room;
    if (Number.isNaN(this.lo)) {
      this.lo = lo;
      this.hi = hi;
    }
    this.lo = lerp(this.lo, lo, ease);
    this.hi = lerp(this.hi, hi, ease);
    const settling = Math.abs(this.lo - lo) + Math.abs(this.hi - hi) > (hi - lo) * 0.002;
    // Land exactly, so that the picture depends on the moment and nothing else.
    if (!settling) [this.lo, this.hi] = [lo, hi];

    const right = w - 8;
    const X = (t: number) => ((t - MARKET_START) / (MARKET_END - MARKET_START)) * right;
    const Y = (v: number) => h - 3 - ((v - this.lo) / (this.hi - this.lo)) * (h - 6);
    const end = Math.min(X(now), right);

    // Where both of them started.
    ctx.fillStyle = rgba(COLOR.mutedRgb, 0.16);
    ctx.fillRect(0, Math.round(Y(actual[0])), right, 1);

    const trace = (values: ArrayLike<number>) => {
      ctx.moveTo(X(times[0]), Y(values[0]));
      for (let i = 1; i < n; i++) ctx.lineTo(X(times[i]), Y(values[i]));
      ctx.lineTo(end, Y(values[n - 1]));
    };

    // The gap itself.
    ctx.beginPath();
    trace(ghost);
    ctx.lineTo(end, Y(actual[n - 1]));
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(X(times[i]), Y(actual[i]));
    ctx.closePath();
    ctx.fillStyle = rgba(COLOR.ghostRgb, 0.1);
    ctx.fill();

    ctx.lineJoin = "round";
    ctx.beginPath();
    trace(actual);
    ctx.strokeStyle = COLOR.price;
    ctx.lineWidth = 2;
    ctx.stroke();

    // The ghost: wide and faint for the glow, then dashed.
    ctx.beginPath();
    trace(ghost);
    ctx.strokeStyle = rgba(COLOR.ghostRgb, 0.14);
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = rgba(COLOR.ghostRgb, 1);
    ctx.lineWidth = 1.75;
    ctx.stroke();
    ctx.setLineDash([]);

    if (run.split > 0 && run.split < n) {
      const x = X(times[run.split]);
      const y = Y(actual[run.split - 1]);
      ctx.fillStyle = rgba(COLOR.ghostRgb, 0.5);
      ctx.fillRect(Math.round(x), y, 1, h - y);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = COLOR.ground;
      ctx.fill();
      ctx.strokeStyle = rgba(COLOR.ghostRgb, 1);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `12px ${FONT}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = rgba(COLOR.mutedRgb, 1);
      if (end - x > 90) ctx.fillText("They split here", x + 6, h - 4);
    }

    // The runners, joined by the gap between them.
    const ya = Y(actual[n - 1]);
    const yg = Y(ghost[n - 1]);
    ctx.fillStyle = rgba(COLOR.ghostRgb, 0.6);
    ctx.fillRect(end - 0.5, Math.min(ya, yg), 1, Math.abs(ya - yg));
    for (const [y, rgb] of [[ya, COLOR.priceRgb], [yg, COLOR.ghostRgb]] as const) {
      ctx.beginPath();
      ctx.arc(end, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = rgba(rgb, 1);
      ctx.fill();
    }
    return settling;
  }
}
