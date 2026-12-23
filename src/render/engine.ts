import { MARKET_END, MARKET_START, MINUTE, SECOND, fromMarket, toMarket } from "../core/calendar";
import type { GhostRun } from "../core/ghost";
import { nextInteresting } from "../core/interesting";
import { buildPyramid, countUntil, lowerBound, rangeMinMax } from "../core/pyramid";
import type { Market, Trade } from "../core/types";
import { MAX_SPAN, MIN_SPAN, YEAR_CAMERA, clampCamera, closestSpan, flightPath, zoomAt, type Camera } from "./camera";
import { ChartPainter, LANE, visibleTrade, type Ctx, type Scene, type VisibleTrade } from "./chart";
import { buildColumns, createColumns } from "./columns";
import { RacePainter, knownCount, type RaceData } from "./race";
import { clamp, lerp, smoothstep } from "./theme";

export type Speed = 1 | 5 | 20 | 60;
export const SPEEDS: readonly Speed[] = [1, 5, 20, 60];

/** The scrubber always spans the same time, so it can't give away when a trade ends. */
export const SCRUB_BEFORE = 45 * SECOND;
export const SCRUB_AFTER = 11 * MINUTE;
const AFTER_CLOSE = 60 * SECOND;
const HOLD_RESULT = 2600;
const FLIGHT = 1050;
const YEAR_SWEEP = 14_000;
const STEP = 5 * SECOND;

/** State React renders from. It changes a few times a second at most. */
export type Snapshot = {
  data: "none" | "opening" | "year";
  mode: "year" | "trade";
  stage: "before" | "open" | "closed";
  /** Position of the trade on screen, or null in the full year. */
  index: number | null;
  trade: Trade | null;
  playing: boolean;
  speed: Speed;
  /** False once the viewer has moved the chart away from the replay. */
  following: boolean;
  flying: -1 | 0 | 1;
  /** True when the current moment is the end of the year. */
  complete: boolean;
  /** Trades that have opened, and closed, by the current moment. */
  opened: number;
  closed: number;
};

/** Values that change every frame. Written straight to the DOM, never into React state. */
export type Live = {
  fps: number;
  span: number;
  visible: number;
  total: number;
  /** Real UTC time of the current moment. */
  now: number;
  /** Running or final profit of the trade on screen; null before entry. */
  profit: number | null;
  /** 0 is the full year, 1 is as close as it gets. */
  depth: number;
  /** 0 to 1 along the scrubber. */
  scrub: number;
  /** Ghost balance minus real balance at the current moment. */
  gap: number;
  actual: number;
  ghost: number;
  /** The headline number, on its way to its final value. */
  headline: number;
};

type Flight = {
  path: (p: number, out: Camera) => void;
  elapsed: number;
  duration: number;
  edgeFrom: number;
  edgeTo: number;
  nowTo: number;
  direction: -1 | 1;
  land: () => void;
};

type Surface = { canvas: HTMLCanvasElement; ctx: Ctx };

const DEPTH = Math.log(MAX_SPAN / MIN_SPAN);

export class Engine {
  private market: Market | null = null;
  private trades: readonly Trade[] = [];
  private interesting: readonly number[] = [];
  private chart: Surface | null = null;
  private raceSurface: Surface | null = null;
  readonly painter = new ChartPainter();
  private readonly race = new RacePainter();
  private raceData: RaceData | null = null;
  private ghostFrom = new Float64Array(0);
  private ghostShown = new Float64Array(0);
  private headlineFrom = 0;
  private morph = 1;

  readonly cam: Camera = { ...YEAR_CAMERA };
  private readonly columns = createColumns();
  private now = MARKET_END;
  private lo = NaN;
  private hi = NaN;
  private flight: Flight | null = null;
  private velocity = 0;
  private zoomLeft = 0;
  private zoomX = 0;
  private hold = 0;
  private scrubbing = false;
  private dirty = true;
  private raceDirty = true;
  private request = 0;
  private lastFrame = 0;
  private lastPublish = 0;

  /** Recent frame intervals and drawing times in ms, for the counter and the benchmark. */
  readonly intervals: number[] = [];
  readonly drawTimes: number[] = [];

  /** Set when the viewer prefers reduced motion: moves become cuts. */
  private calm = false;

  setCalm(calm: boolean): void {
    this.calm = calm;
    if (calm && this.flight) this.finishFlight();
  }

  private snap: Snapshot = {
    data: "none", mode: "trade", stage: "before", index: null, trade: null, playing: false,
    speed: 20, following: true, flying: 0, complete: false, opened: 0, closed: 0,
  };
  private readonly live: Live = {
    fps: 0, span: MAX_SPAN, visible: 0, total: 0, now: 0, profit: null, depth: 0, scrub: 0,
    gap: 0, actual: 0, ghost: 0, headline: 0,
  };
  private readonly listeners = new Set<() => void>();
  private readonly frameListeners = new Set<(live: Live) => void>();

  // ---- wiring -----------------------------------------------------------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): Snapshot => this.snap;

  onFrame(listener: (live: Live) => void): () => void {
    this.frameListeners.add(listener);
    listener(this.live);
    return () => this.frameListeners.delete(listener);
  }

  private set(change: Partial<Snapshot>): void {
    const keys = Object.keys(change) as (keyof Snapshot)[];
    if (keys.every((k) => this.snap[k] === change[k])) return;
    this.snap = { ...this.snap, ...change };
    this.dirty = true;
    for (const listener of this.listeners) listener();
  }

  attachChart(canvas: HTMLCanvasElement): () => void {
    return this.attach(canvas, this.painter, (surface) => (this.chart = surface));
  }

  attachRace(canvas: HTMLCanvasElement): () => void {
    return this.attach(canvas, this.race, (surface) => (this.raceSurface = surface));
  }

  private attach(canvas: HTMLCanvasElement, size: { width: number; height: number }, assign: (s: Surface | null) => void): () => void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return () => undefined;
    assign({ canvas, ctx });
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      size.width = box.width;
      this.painter.top = window.innerWidth >= 1024 ? 128 : window.innerHeight <= 700 ? 96 : 118;
      size.height = box.height;
      canvas.width = Math.round(box.width * dpr);
      canvas.height = Math.round(box.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Resizing clears a canvas, so repaint in the same frame.
      this.dirty = this.raceDirty = true;
      this.render(0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => {
      observer.disconnect();
      assign(null);
    };
  }

  start(): () => void {
    const tick = (at: number) => {
      this.request = requestAnimationFrame(tick);
      const elapsed = at - this.lastFrame;
      this.lastFrame = at;
      if (elapsed > 0 && elapsed < 1000) {
        this.intervals.push(elapsed);
        if (this.intervals.length > 4000) this.intervals.splice(0, 2000);
      }
      this.advance(clamp(elapsed, 0, 100));
      this.render(clamp(elapsed, 0, 100));
    };
    this.lastFrame = performance.now();
    this.request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(this.request);
  }

  // ---- data -------------------------------------------------------------

  /** Begin with one trade and the ticks around it, part way through. */
  setOpening(market: Market, trade: Trade): void {
    if (this.snap.data !== "none") return;
    this.market = market;
    this.trades = [trade];
    const open = toMarket(trade.openTime);
    this.now = open + (toMarket(trade.closeTime) - open) * 0.3;
    this.set({ data: "opening", mode: "trade", stage: "open", index: 0, trade, playing: !this.calm, following: true, opened: 1, closed: 0 });
    this.follow();
  }

  /** Swap in the whole year underneath whatever is playing. */
  setYear(market: Market, trades: readonly Trade[], interesting: readonly number[]): void {
    this.market = market;
    this.trades = trades;
    this.interesting = interesting;
    const current = this.snap.trade;
    this.set({ data: "year", index: current ? trades.findIndex((t) => t.id === current.id) : null });
    this.publish(true);
    this.dirty = this.raceDirty = true;
  }

  setRun(run: GhostRun, trades: readonly Trade[]): void {
    const times = new Float64Array(run.actual.length);
    times[0] = MARKET_START;
    run.order.forEach((i, k) => (times[k + 1] = toMarket(trades[i].closeTime)));
    const first = this.raceData === null;
    this.raceData = { times, actual: run.actual, run };
    this.ghostFrom = first ? Float64Array.from(run.actual) : this.ghostShown.slice();
    this.ghostShown = this.ghostFrom.slice();
    this.headlineFrom = first ? 0 : this.live.headline;
    this.morph = 0;
    if (this.calm) this.advanceMorph(Infinity);
    this.raceDirty = true;
  }

  // ---- what the viewer can do -------------------------------------------

  play(): void {
    if (this.snap.data === "none") return;
    if (this.snap.mode === "year" && this.now >= MARKET_END) {
      // Wind the whole year back, then let both balances run it.
      this.set({ following: true });
      this.fly(YEAR_CAMERA, MARKET_START, () => undefined);
    }
    if (this.snap.mode === "trade" && this.now >= this.lastMoment()) {
      this.replayAgain();
      return;
    }
    this.set({ playing: true });
  }

  pause(): void {
    this.set({ playing: false });
  }

  toggle(): void {
    if (this.snap.playing) this.pause();
    else this.play();
  }

  setSpeed(speed: Speed): void {
    this.set({ speed });
  }

  /** Go to a trade: the chart travels to just before its entry, then plays. */
  select(index: number): void {
    const trade = this.trades[index];
    if (!trade || this.snap.data !== "year") return;
    const open = toMarket(trade.openTime);
    const nowTo = open - clamp(this.snap.speed * 2.2 * SECOND, 8 * SECOND, SCRUB_BEFORE);
    this.hold = 0;
    this.set({ mode: "trade", stage: "before", index, trade, following: true, playing: true });
    this.fly(this.viewAt(trade, nowTo), nowTo, () => undefined);
  }

  replayAgain(): void {
    if (this.snap.index !== null) this.select(this.snap.index);
  }

  next(): void {
    const next = nextInteresting(this.interesting, this.snap.index ?? -1);
    if (next !== null) this.select(next);
  }

  showYear(): void {
    if (this.snap.data !== "year") return;
    this.set({ mode: "year", index: null, trade: null, playing: false, following: true });
    this.fly(YEAR_CAMERA, MARKET_END, () => undefined);
  }

  /** Put the camera back on the moment being replayed. */
  resumeFollowing(): void {
    const { trade } = this.snap;
    if (!trade) return this.showYear();
    this.set({ following: true });
    this.fly(this.viewAt(trade, this.now), this.now, () => undefined);
  }

  /** Move the current moment: `at` is 0 to 1 along the scrubber. */
  scrub(at: number, active: boolean): void {
    this.scrubbing = active;
    const [from, to] = this.scrubRange();
    this.moveTo(from + clamp(at, 0, 1) * (to - from));
  }

  step(direction: -1 | 1): void {
    this.set({ playing: false });
    const [from, to] = this.scrubRange();
    this.moveTo(this.now + direction * (this.snap.mode === "trade" ? STEP : (to - from) / 200));
  }

  // ---- camera -----------------------------------------------------------

  grab(): void {
    this.velocity = 0;
    this.zoomLeft = 0;
  }

  private takeOver(): void {
    if (this.flight) this.finishFlight();
    this.set({ following: false });
    this.dirty = true;
  }

  pan(dx: number): void {
    this.takeOver();
    this.cam.t0 -= (dx / this.painter.width) * this.cam.span;
    clampCamera(this.cam);
  }

  fling(pixelsPerMs: number): void {
    if (!this.calm && Math.abs(pixelsPerMs) > 0.05) this.velocity = clamp(pixelsPerMs, -4, 4);
  }

  /** Zoom at once, for fingers on the glass. */
  zoom(x: number, factor: number): void {
    this.takeOver();
    const at = clamp(x / this.painter.width, 0, 1);
    zoomAt(this.cam, at, factor, this.closest(at));
  }

  /** Zoom over the next few frames, for wheels that move in jumps. */
  zoomSoon(x: number, factor: number): void {
    if (this.calm) return this.zoom(x, factor);
    this.takeOver();
    this.zoomLeft = clamp(this.zoomLeft + Math.log(factor), -4, 4);
    this.zoomX = x;
  }

  /** Set how close the view is, from 0 (the year) to 1 (single ticks), around the point of interest. */
  setDepth(depth: number): void {
    this.takeOver();
    const span = MAX_SPAN * Math.exp(-clamp(depth, 0, 1) * DEPTH);
    const at = this.focus();
    zoomAt(this.cam, at, span / this.cam.span, this.closest(at));
  }

  nudgeDepth(by: number): void {
    this.setDepth(this.live.depth + by);
  }

  /** Where button and slider zooms aim: the present if it's in view, else the middle. */
  private focus(): number {
    const { market, cam } = this;
    const present = (this.now - cam.t0) / cam.span;
    if (this.snap.mode === "trade" && present >= 0 && present <= 1) return present;
    if (!market) return 0.5;
    // Aim at a real tick, so that the closest zoom has something in it.
    const i = lowerBound(market.time, fromMarket(cam.t0 + cam.span / 2), 0, this.limit());
    const tick = (toMarket(market.time[Math.min(i, market.count - 1)]) - cam.t0) / cam.span;
    return tick >= 0 && tick <= 1 ? tick : 0.5;
  }

  private closest(at: number): number {
    if (!this.market) return MIN_SPAN;
    return closestSpan(this.market, this.cam.t0 + at * this.cam.span, this.limit());
  }

  /** The view for a trade at a given moment. Uses nothing that lies after that moment. */
  private viewAt(trade: Trade, now: number): Camera {
    const since = Math.max(0, now - toMarket(trade.openTime));
    const span = Math.max(110 * SECOND, (since + 22 * SECOND) / 0.62);
    return { t0: now - span * 0.74, span };
  }

  private follow(): void {
    if (this.snap.mode !== "trade" || !this.snap.trade || !this.snap.following || this.flight) return;
    Object.assign(this.cam, this.viewAt(this.snap.trade, this.now));
    this.dirty = true;
  }

  /**
   * Travel to another view while the present travels too. The present keeps a
   * steady place on screen, so going back looks like the line being pulled in.
   */
  private fly(to: Camera, nowTo: number, land: () => void): void {
    this.velocity = 0;
    this.zoomLeft = 0;
    const from = { ...this.cam };
    const edgeFrom = clamp((this.now - from.t0) / from.span, 0, 1);
    this.flight = {
      path: flightPath(from, to),
      elapsed: 0,
      duration: FLIGHT,
      edgeFrom,
      edgeTo: (nowTo - to.t0) / to.span,
      nowTo,
      direction: nowTo < this.now ? -1 : 1,
      land: () => {
        Object.assign(this.cam, to);
        this.now = nowTo;
        land();
      },
    };
    if (this.calm) this.finishFlight();
    else this.set({ flying: this.flight.direction });
  }

  private finishFlight(): void {
    const flight = this.flight;
    if (!flight) return;
    this.flight = null;
    flight.land();
    this.set({ flying: 0 });
    this.publish(true);
    this.dirty = this.raceDirty = true;
  }

  // ---- time -------------------------------------------------------------

  /** How many ticks have happened by now. */
  private limit(): number {
    const { market } = this;
    if (!market) return 0;
    return this.now >= MARKET_END ? market.count : countUntil(market.time, fromMarket(this.now));
  }

  private lastMoment(): number {
    const { trade } = this.snap;
    return trade ? toMarket(trade.closeTime) + AFTER_CLOSE : MARKET_END;
  }

  private scrubRange(): [number, number] {
    const { trade } = this.snap;
    if (!trade) return [MARKET_START, MARKET_END];
    const open = toMarket(trade.openTime);
    return [open - SCRUB_BEFORE, open + SCRUB_AFTER];
  }

  private moveTo(now: number): void {
    if (this.flight) this.finishFlight();
    const [from] = this.scrubRange();
    this.now = clamp(now, from, this.lastMoment());
    this.hold = 0;
    this.publish(true);
    this.follow();
    this.dirty = this.raceDirty = true;
  }

  private advance(dt: number): void {
    const { snap } = this;
    this.advanceMorph(dt);
    if (this.flight) {
      this.advanceFlight(this.flight, dt);
      return;
    }
    if (this.velocity !== 0) {
      this.cam.t0 -= ((this.velocity * dt) / this.painter.width) * this.cam.span;
      clampCamera(this.cam);
      this.velocity *= Math.exp(-dt / 260);
      if (Math.abs(this.velocity) < 0.01) this.velocity = 0;
      this.dirty = true;
    }
    if (this.zoomLeft !== 0) {
      const part = Math.abs(this.zoomLeft) < 0.002 ? this.zoomLeft : this.zoomLeft * (1 - Math.exp(-dt / 65));
      this.zoomLeft -= part;
      const at = clamp(this.zoomX / this.painter.width, 0, 1);
      zoomAt(this.cam, at, Math.exp(part), this.closest(at));
      this.dirty = true;
    }
    if (!snap.playing || this.scrubbing || snap.data === "none") return;

    const last = this.lastMoment();
    if (snap.mode === "year") {
      this.now = Math.min(last, this.now + (dt / YEAR_SWEEP) * (MARKET_END - MARKET_START));
      if (this.now >= last) this.set({ playing: false });
    } else {
      this.now = Math.min(last, this.now + dt * snap.speed);
      if (snap.stage === "closed") {
        this.hold += dt;
        // Someone who has moved the chart away is looking at something: stay.
        if (!snap.following) {
          if (this.now >= last) this.set({ playing: false });
        } else if (this.hold > HOLD_RESULT && this.snap.data === "year") {
          this.next();
          return;
        }
      }
    }
    this.publish(false);
    this.follow();
    this.dirty = this.raceDirty = true;
  }

  private advanceFlight(flight: Flight, dt: number): void {
    flight.elapsed += dt;
    const t = flight.elapsed / flight.duration;
    if (t >= 1) {
      this.finishFlight();
      return;
    }
    // Heavy to start, fast through the middle, then a slight overrun that it
    // pulls back from, like a reel being stopped by hand.
    const q = smoothstep(0, 1, t);
    const p = q + 1.4 * q * q * (1 - q);
    flight.path(p, this.cam);
    const at = this.cam.t0 + lerp(flight.edgeFrom, flight.edgeTo, clamp(p, 0, 1)) * this.cam.span;
    // Time itself only runs one way during a flight.
    this.now = clamp(flight.direction < 0 ? Math.min(this.now, at) : Math.max(this.now, at), MARKET_START, MARKET_END);
    if (flight.direction > 0) this.now = Math.min(this.now, flight.nowTo);
    this.publish(false);
    this.dirty = this.raceDirty = true;
  }

  private advanceMorph(dt: number): void {
    if (!this.raceData || this.morph >= 1) return;
    this.morph = Math.min(1, this.morph + dt / 900);
    const eased = 1 - Math.pow(1 - this.morph, 3);
    const { ghost, difference } = this.raceData.run;
    for (let i = 0; i < ghost.length; i++) this.ghostShown[i] = lerp(this.ghostFrom[i], ghost[i], eased);
    this.live.headline = this.morph === 1 ? difference : lerp(this.headlineFrom, difference, eased);
    this.raceDirty = true;
  }

  /** Tell React how far along things are, a few times a second at most. */
  private publish(force: boolean): void {
    const { trade, mode } = this.snap;
    if (trade && mode === "trade" && !this.flight) {
      const stage = this.now < toMarket(trade.openTime) ? "before" : this.now < toMarket(trade.closeTime) ? "open" : "closed";
      if (stage !== this.snap.stage) {
        if (stage === "closed") this.hold = 0;
        force = true;
        this.set({ stage });
      }
    }
    if (!force && performance.now() - this.lastPublish < 160) return;
    this.lastPublish = performance.now();
    const real = fromMarket(this.now);
    let opened = 0;
    let closed = 0;
    if (this.now >= MARKET_END) opened = closed = this.trades.length;
    else {
      while (opened < this.trades.length && this.trades[opened].openTime <= real) opened++;
      while (closed < opened && this.trades[closed].closeTime <= real) closed++;
    }
    this.set({ opened, closed, complete: this.now >= MARKET_END });
  }

  // ---- drawing ----------------------------------------------------------

  /** Trades that have opened by now, with exits only for those that have closed. */
  private known(): VisibleTrade[] {
    const out: VisibleTrade[] = [];
    for (let i = 0; i < this.trades.length; i++) {
      const seen = visibleTrade(this.trades[i], i, this.now);
      if (!seen) break;
      out.push(seen);
    }
    return out;
  }

  /** The trade under a point on the chart, or null. */
  tradeAt(x: number, y: number): number | null {
    if (this.snap.data !== "year" || this.flight) return null;
    const { width, floor } = this.painter;
    const X = (t: number) => ((t - this.cam.t0) / this.cam.span) * width;
    const inLane = y > floor - 14 && y < floor + LANE + 14;
    let best: number | null = null;
    let distance = 14;
    for (const t of this.known()) {
      const x0 = X(t.open);
      const x1 = t.exit ? X(t.exit.close) : x0;
      const away = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
      // Up on the price line, only trades wide enough to see can be picked.
      if (!inLane && x1 - x0 < 8) continue;
      if (away < distance) {
        distance = away;
        best = t.index;
      }
    }
    return best;
  }

  tap(x: number, y: number): void {
    const index = this.tradeAt(x, y);
    if (index !== null) this.select(index);
  }

  private render(dt: number): void {
    this.updateLive();
    if (this.chart && this.market && this.dirty) {
      const started = performance.now();
      this.dirty = false;
      this.drawChart(this.chart.ctx, this.market, dt);
      this.drawTimes.push(performance.now() - started);
      if (this.drawTimes.length > 4000) this.drawTimes.splice(0, 2000);
    }
    if (this.raceSurface && this.raceDirty) {
      const ease = this.calm ? 1 : 1 - Math.exp(-dt / 160);
      this.raceDirty = this.race.draw(this.raceSurface.ctx, this.raceData, this.ghostShown, this.now, ease);
    }
    for (const listener of this.frameListeners) listener(this.live);
  }

  private readonly bounds = { min: 0, max: 0 };

  private drawChart(ctx: Ctx, market: Market, dt: number): void {
    const { cam, columns, painter, snap } = this;
    const limit = this.limit();
    buildColumns(market, cam, painter.width, limit, columns);
    this.live.visible = columns.visible;
    this.live.span = fromMarket(cam.t0 + cam.span) - fromMarket(cam.t0);

    const known = this.known();
    const active = this.flight ? null : (known.find((t) => t.index === snap.index) ?? null);
    if (columns.size > 0) {
      rangeMinMax(market, columns.first, columns.end, this.bounds);
      let { min, max } = this.bounds;
      if (active && snap.following) {
        min = Math.min(min, active.openCents);
        max = Math.max(max, active.openCents);
      }
      const middle = (min + max) / 2;
      const half = Math.max(12, ((max - min) / 2) * 1.22);
      const lo = middle - half;
      const hi = middle + half;
      if (this.calm || dt === 0 || Number.isNaN(this.lo)) {
        if (Number.isNaN(this.lo) || this.calm) [this.lo, this.hi] = [lo, hi];
      } else {
        // Open up quickly so nothing leaves the frame; close in gently.
        const quick = this.flight ? 28 : 45;
        const slow = this.flight ? 60 : 130;
        this.lo = lerp(this.lo, lo, 1 - Math.exp(-dt / (lo < this.lo ? quick : slow)));
        this.hi = lerp(this.hi, hi, 1 - Math.exp(-dt / (hi > this.hi ? quick : slow)));
        if (Math.abs(this.lo - lo) + Math.abs(this.hi - hi) > (hi - lo) * 0.0015) this.dirty = true;
        else [this.lo, this.hi] = [lo, hi];
      }
    }
    let rush = 0;
    if (this.flight) {
      const t = this.flight.elapsed / this.flight.duration;
      rush = this.flight.direction * Math.sin(Math.PI * clamp(t, 0, 1));
    }
    const scene: Scene = {
      market, cam, columns, lo: this.lo, hi: this.hi, now: this.now,
      nowCents: market.bid[Math.max(0, limit - 1)],
      complete: this.now >= MARKET_END,
      trades: known, active, rush,
    };
    painter.draw(ctx, scene);
  }

  private updateLive(): void {
    const { live, market, snap } = this;
    const recent = this.intervals.slice(-40);
    const mean = recent.reduce((a, b) => a + b, 0) / Math.max(1, recent.length);
    live.fps = mean > 0 ? 1000 / mean : 0;
    live.total = market?.count ?? 0;
    live.now = fromMarket(this.now);
    live.depth = clamp(Math.log(MAX_SPAN / this.cam.span) / DEPTH, 0, 1);
    const [from, to] = this.scrubRange();
    live.scrub = clamp((this.now - from) / (to - from), 0, 1);

    live.profit = null;
    const { trade } = snap;
    if (trade && market && !this.flight) {
      if (this.now >= toMarket(trade.closeTime)) live.profit = trade.netProfit;
      else if (this.now >= toMarket(trade.openTime)) {
        const i = this.limit() - 1;
        const open = Math.round(trade.openPrice * 100);
        const cents = trade.side === "buy" ? market.bid[i] - open : open - market.bid[i] - market.spread[i];
        live.profit = cents * trade.lots;
      }
    }
    if (this.raceData) {
      const k = knownCount(this.raceData.times, this.now) - 1;
      live.actual = this.raceData.actual[k];
      live.ghost = this.ghostShown[k];
      live.gap = live.ghost - live.actual;
    }
  }

  // ---- for tests and the benchmark --------------------------------------

  /**
   * Overwrites every tick after the current moment with nonsense and repaints.
   * If anything on screen changes, the replay is giving away the future.
   */
  scrambleFuture(): number {
    const { market } = this;
    if (!market) return 0;
    const from = this.limit();
    for (let i = from; i < market.count; i++) market.bid[i] = 100 + ((i * 7919) % 900_000);
    market.pyramid = buildPyramid(market.bid);
    this.dirty = this.raceDirty = true;
    return market.count - from;
  }

  get moment(): number {
    return this.now;
  }
}
