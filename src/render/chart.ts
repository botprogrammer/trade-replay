import { toMarket } from "../core/calendar";
import type { Market, Trade } from "../core/types";
import { priceLabels, timeLabels } from "./axes";
import type { Camera } from "./camera";
import type { Columns } from "./columns";
import { COLOR, FONT, clamp, resultRgb, rgba, smoothstep } from "./theme";

export type Ctx = CanvasRenderingContext2D;

/** A trade as far as the viewer may know it. `exit` is absent until it has closed. */
export type VisibleTrade = {
  index: number;
  side: Trade["side"];
  open: number; // market ms
  openCents: number;
  exit?: { close: number; closeCents: number; profit: number };
};

export type Scene = {
  market: Market;
  cam: Camera;
  columns: Columns;
  /** Visible price range in cents. */
  lo: number;
  hi: number;
  /** The current moment in market ms. Nothing is known to its right. */
  now: number;
  /** Bid at the current moment, in cents. */
  nowCents: number;
  /** Whether `now` is the end of the year, with nothing left to hide. */
  complete: boolean;
  trades: VisibleTrade[];
  active: VisibleTrade | null;
  /** -1 (flying back) to 1 (flying forward), 0 when still. */
  rush: number;
};

export const LANE = 20;
export const AXIS = 24;

export class ChartPainter {
  width = 0;
  height = 0;
  /** Space kept clear for the text over the top of the chart. */
  top = 56;

  /** Bottom of the price area. */
  get floor(): number {
    return this.height - LANE - AXIS;
  }

  draw(ctx: Ctx, scene: Scene): void {
    const { width: w, height: h } = this;
    const { cam } = scene;
    const X = (t: number) => ((t - cam.t0) / cam.span) * w;
    const scale = (this.floor - this.top) / (scene.hi - scene.lo);
    const Y = (cents: number) => this.floor - (cents - scene.lo) * scale;

    ctx.fillStyle = COLOR.ground;
    ctx.fillRect(0, 0, w, h);

    const edge = scene.complete ? w : clamp(X(scene.now), 0, w);
    if (edge < w) {
      // The part of the year that hasn't happened yet is simply dark.
      ctx.fillStyle = COLOR.unknown;
      ctx.fillRect(edge, 0, w - edge, h);
    }

    this.grid(ctx, scene, Y);
    if (scene.columns.size > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, edge, h);
      ctx.clip();
      if (scene.active) this.result(ctx, scene, X, Y, edge);
      this.price(ctx, scene, X, Y, edge);
      this.tradeLegs(ctx, scene, X, Y);
      ctx.restore();
      this.prices(ctx, scene, Y);
      this.lane(ctx, scene, X, edge);
      if (scene.active) this.entry(ctx, scene, X, Y, edge);
      if (!scene.complete) this.playhead(ctx, scene, X, Y);
    }
  }

  private grid(ctx: Ctx, scene: Scene, Y: (c: number) => number): void {
    const { width: w, height: h } = this;
    ctx.font = `12px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    // While the chart is flying, streaks along the time axis carry the speed.
    const streak = Math.abs(scene.rush);
    for (const label of timeLabels(scene.cam, w)) {
      ctx.fillStyle = rgba(COLOR.mutedRgb, 0.09 * label.alpha);
      ctx.fillRect(Math.round(label.at), 0, 1, h - AXIS);
      ctx.fillStyle = rgba(COLOR.mutedRgb, 0.85 * label.alpha * (1 - 0.6 * streak));
      ctx.fillText(label.text, label.at, h - AXIS / 2);
    }
    for (const label of priceLabels(scene.lo, scene.hi, this.floor - this.top)) {
      const y = Y(label.at);
      if (y > 0 && y < this.floor + 2) {
        ctx.fillStyle = rgba(COLOR.mutedRgb, 0.07 * label.alpha);
        ctx.fillRect(0, Math.round(y), w, 1);
      }
    }
  }

  /** Drawn over the line, with a dark edge so that both stay readable. */
  private prices(ctx: Ctx, scene: Scene, Y: (c: number) => number): void {
    ctx.font = `12px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    for (const label of priceLabels(scene.lo, scene.hi, this.floor - this.top)) {
      const y = Y(label.at) - 9;
      if (y < this.top + 4 || y > this.floor - 8) continue;
      ctx.globalAlpha = label.alpha * smoothstep(this.top + 4, this.top + 18, y);
      ctx.strokeStyle = COLOR.ground;
      ctx.strokeText(label.text, 16, y);
      ctx.fillStyle = rgba(COLOR.mutedRgb, 0.75);
      ctx.fillText(label.text, 16, y);
    }
    ctx.globalAlpha = 1;
  }

  private price(ctx: Ctx, scene: Scene, X: (t: number) => number, Y: (c: number) => number, edge: number): void {
    const { columns: c, market } = scene;
    const n = c.size;
    const spacing = this.width / Math.max(1, c.visible);

    // 1. The envelope: the true high and low of every column.
    if (!c.exact) {
      ctx.beginPath();
      ctx.moveTo(X(c.t[0]), Y(c.max[0]) - 0.5);
      for (let i = 1; i < n; i++) ctx.lineTo(X(c.t[i]), Y(c.max[i]) - 0.5);
      for (let i = n - 1; i >= 0; i--) ctx.lineTo(X(c.t[i]), Y(c.min[i]) + 0.5);
      ctx.closePath();
      ctx.fillStyle = rgba(COLOR.priceRgb, 0.62);
      ctx.fill();
    }

    // 2. The line. As ticks spread apart its corners square off into the steps
    //    that prices really move in.
    const square = c.exact ? smoothstep(10, 44, spacing) : 0;
    const trace = (value: (i: number) => number) => {
      ctx.beginPath();
      let px = X(c.t[0]);
      let py = Y(value(0));
      ctx.moveTo(px, py);
      for (let i = 1; i < n; i++) {
        const x = X(c.t[i]);
        const y = Y(value(i));
        if (square > 0) ctx.lineTo(px + (x - px) * square, py);
        ctx.lineTo(x, y);
        px = x;
        py = y;
      }
      if (c.end > 0 && !scene.complete) ctx.lineTo(Math.max(px, edge), py);
    };

    const deep = c.exact ? smoothstep(5, 18, spacing) : 0;
    if (deep > 0) {
      // Ask price: the other side of the spread, visible once ticks are.
      trace((i) => c.last[i] + market.spread[c.first + i]);
      ctx.strokeStyle = rgba(COLOR.mutedRgb, 0.5 * deep);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    trace((i) => c.last[i]);
    ctx.lineJoin = "round";
    ctx.strokeStyle = COLOR.price;
    ctx.lineWidth = 1.25 + 0.75 * smoothstep(0.7, 8, spacing);
    ctx.stroke();

    // 3. The ticks themselves, then the size of each change.
    if (deep > 0) {
      ctx.fillStyle = rgba(COLOR.priceRgb, deep);
      ctx.beginPath();
      const r = 1 + 2.4 * square;
      for (let i = 0; i < n; i++) {
        const x = X(c.t[i]);
        const y = Y(c.last[i]);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    const words = c.exact ? smoothstep(52, 96, spacing) : 0;
    if (words > 0) {
      ctx.font = `600 13px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (let i = 1; i < n; i++) {
        const change = c.last[i] - c.last[i - 1];
        const x = X(c.t[i]);
        if (x < 30 || x > this.width - 30) continue;
        const y = Y(c.last[i]);
        ctx.fillStyle = rgba(change >= 0 ? COLOR.gainRgb : COLOR.lossRgb, words);
        const text = change === 0 ? "0.00" : `${change > 0 ? "+" : "\u2212"}${(Math.abs(change) / 100).toFixed(2)}`;
        ctx.fillText(text, x, change >= 0 ? y - 12 : y + 22);
      }
    }
  }

  /** The area between the entry price and the price since: the running result, as a shape. */
  private result(ctx: Ctx, scene: Scene, X: (t: number) => number, Y: (c: number) => number, edge: number): void {
    const trade = scene.active!;
    const { columns: c } = scene;
    const from = X(trade.open);
    const until = trade.exit ? Math.min(edge, X(trade.exit.close)) : edge;
    if (until <= from) return;
    const base = Y(trade.openCents);
    ctx.save();
    ctx.beginPath();
    ctx.rect(from, 0, until - from, this.floor);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(X(c.t[0]), base);
    let y = base;
    for (let i = 0; i < c.size; i++) {
      y = Y(c.last[i]);
      ctx.lineTo(X(c.t[i]), y);
    }
    ctx.lineTo(until, y);
    ctx.lineTo(until, base);
    ctx.closePath();
    for (const above of [true, false]) {
      const good = above === (trade.side === "buy");
      ctx.save();
      ctx.clip();
      // Faint at the entry price and stronger the further the price has gone.
      const rgb = good ? COLOR.gainRgb : COLOR.lossRgb;
      const depth = ctx.createLinearGradient(0, base, 0, above ? this.top : this.floor);
      depth.addColorStop(0, rgba(rgb, 0.1));
      depth.addColorStop(1, rgba(rgb, 0.46));
      ctx.fillStyle = depth;
      if (above) ctx.fillRect(from, 0, until - from, base);
      else ctx.fillRect(from, base, until - from, this.floor - base);
      ctx.restore();
    }
    ctx.restore();
  }

  private entry(ctx: Ctx, scene: Scene, X: (t: number) => number, Y: (c: number) => number, edge: number): void {
    const trade = scene.active!;
    const x = X(trade.open);
    const y = Y(trade.openCents);
    if (x > edge) return;
    const until = trade.exit ? Math.min(edge, X(trade.exit.close)) : edge;
    // Seen from far away the trade is a hair's width, so its labels step aside.
    const near = smoothstep(16, 70, until - x + (trade.exit ? 0 : 60));
    if (near <= 0) return;
    ctx.globalAlpha = near;
    ctx.strokeStyle = rgba(COLOR.priceRgb, 0.55);
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(Math.max(0, x), y);
    ctx.lineTo(until, y);
    ctx.stroke();
    ctx.setLineDash([]);
    this.ring(ctx, x, y, COLOR.priceRgb, 5);
    ctx.font = `600 13px ${FONT}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const side = trade.side === "buy" ? "Bought" : "Sold";
    const text = `${side} at ${(trade.openCents / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
    // Put the words on the losing side of the line, away from where a win would go.
    const below = y + 20 < this.floor - 6 && scene.nowCents >= trade.openCents;
    const tx = clamp(x - 4, 12, Math.max(12, this.width - 150));
    const ty = below ? y + 20 : y - 18;
    ctx.lineWidth = 4;
    ctx.strokeStyle = COLOR.ground;
    ctx.strokeText(text, tx, ty);
    ctx.fillStyle = COLOR.price;
    ctx.fillText(text, tx, ty);
    if (trade.exit) this.ring(ctx, X(trade.exit.close), Y(trade.exit.closeCents), resultRgb(trade.exit.profit), 5);
    ctx.globalAlpha = 1;
  }

  private ring(ctx: Ctx, x: number, y: number, rgb: string, r: number): void {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = COLOR.ground;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(rgb, 1);
    ctx.stroke();
  }

  /** Other trades in view, drawn from entry to exit once they are wide enough to read. */
  private tradeLegs(ctx: Ctx, scene: Scene, X: (t: number) => number, Y: (c: number) => number): void {
    const perMs = this.width / scene.cam.span;
    if (perMs * 240_000 < 6) return;
    for (const t of scene.trades) {
      if (!t.exit || t.index === scene.active?.index) continue;
      const x0 = X(t.open);
      const x1 = X(t.exit.close);
      if (x1 < 0 || x0 > this.width) continue;
      const alpha = 0.8 * smoothstep(6, 30, x1 - x0);
      if (alpha <= 0) continue;
      ctx.strokeStyle = rgba(resultRgb(t.exit.profit), alpha);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, Y(t.openCents));
      ctx.lineTo(x1, Y(t.exit.closeCents));
      ctx.stroke();
    }
  }

  /** One mark per trade along the foot of the chart: up for a win, down for a loss. */
  private lane(ctx: Ctx, scene: Scene, X: (t: number) => number, edge: number): void {
    const mid = this.floor + LANE / 2;
    ctx.fillStyle = rgba(COLOR.mutedRgb, 0.18);
    ctx.fillRect(0, Math.round(mid), edge, 1);
    for (const t of scene.trades) {
      const x0 = X(t.open);
      const x1 = t.exit ? X(t.exit.close) : edge;
      if (x1 < 0 || x0 > edge) continue;
      const active = t.index === scene.active?.index;
      const w = Math.max(this.width > 700 ? 2 : 1, Math.min(edge, x1) - x0);
      if (!t.exit) {
        ctx.fillStyle = rgba(COLOR.priceRgb, 0.9);
        ctx.fillRect(x0, mid - 2, w, 4);
      } else {
        const win = t.exit.profit >= 0;
        ctx.fillStyle = rgba(resultRgb(t.exit.profit), active ? 1 : 0.72);
        ctx.fillRect(x0, win ? mid - 8 : mid + 1, w, 7);
      }
    }
  }

  private playhead(ctx: Ctx, scene: Scene, X: (t: number) => number, Y: (c: number) => number): void {
    const x = X(scene.now);
    if (x < -20 || x > this.width + 20) return;
    // Keep clear of the text above, except when sweeping past it.
    const top = scene.rush === 0 ? this.top - 12 : 0;
    const bottom = this.height - AXIS;
    const rush = scene.rush;
    if (rush !== 0) {
      // Light smears behind the direction of travel, like film pulled past a gate.
      const reach = 220 * Math.abs(rush);
      const x1 = rush < 0 ? x + reach : x - reach;
      const smear = ctx.createLinearGradient(x, 0, x1, 0);
      smear.addColorStop(0, rgba(COLOR.priceRgb, 0.12 * Math.abs(rush)));
      smear.addColorStop(1, rgba(COLOR.priceRgb, 0));
      ctx.fillStyle = smear;
      ctx.fillRect(Math.min(x, x1), top, reach, bottom - top);
    }
    ctx.fillStyle = rgba(COLOR.priceRgb, 0.28 + 0.6 * Math.abs(rush));
    ctx.fillRect(Math.round(x), top, 1, bottom - top);
    const y = Y(scene.nowCents);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = rgba(COLOR.priceRgb, 0.16);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = COLOR.price;
    ctx.fill();
  }
}

export function visibleTrade(trade: Trade, index: number, now: number): VisibleTrade | null {
  const open = toMarket(trade.openTime);
  if (open > now) return null;
  const close = toMarket(trade.closeTime);
  return {
    index,
    side: trade.side,
    open,
    openCents: Math.round(trade.openPrice * 100),
    ...(close <= now
      ? { exit: { close, closeCents: Math.round(trade.closePrice * 100), profit: trade.netProfit } }
      : {}),
  };
}
