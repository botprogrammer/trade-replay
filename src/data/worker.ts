import { createPlan, generateOpening, generateYear } from "./generate";
import type { MarketMessage } from "./client";
import type { Market } from "../core/types";

const buffers = (m: Market) => [m.time.buffer, m.bid.buffer, m.spread.buffer, ...m.pyramid.flatMap((l) => [l.min.buffer, l.max.buffer])] as ArrayBuffer[];

const send = (message: MarketMessage, transfer: ArrayBuffer[]) => {
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(message, transfer);
};

// The opening window takes a few ms, so the app can start on it while the
// other 999,000 ticks are still being made.
const started = performance.now();
const plan = createPlan();
const opening = generateOpening(plan);
send({ kind: "opening", ...opening, ms: performance.now() - started }, buffers(opening.market));
const year = generateYear(plan);
send({ kind: "year", ...year, ms: performance.now() - started }, buffers(year.market));
