import MarketWorker from "#market-worker";
import type { Dataset } from "../core/types";
import { createPlan, generateOpening, generateYear, type Opening } from "./generate";

export type MarketMessage = ({ kind: "opening" } & Opening & { ms: number }) | ({ kind: "year" } & Dataset & { ms: number });

/** Generates the data in a Worker, or on this thread if the page may not start one. */
export function loadMarket(receive: (message: MarketMessage) => void): () => void {
  let cancelled = false;
  let worker: Worker | undefined;

  const fallback = () => {
    worker?.terminate();
    worker = undefined;
    if (cancelled) return;
    const started = performance.now();
    const plan = createPlan();
    receive({ kind: "opening", ...generateOpening(plan), ms: performance.now() - started });
    // Let the opening trade paint before the long part.
    setTimeout(() => {
      if (!cancelled) receive({ kind: "year", ...generateYear(plan), ms: performance.now() - started });
    }, 60);
  };

  try {
    worker = new MarketWorker();
    worker.onmessage = (event: MessageEvent<MarketMessage>) => {
      if (cancelled) return;
      receive(event.data);
      if (event.data.kind === "year") worker?.terminate();
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fallback();
    };
  } catch {
    fallback();
  }
  return () => {
    cancelled = true;
    worker?.terminate();
  };
}
