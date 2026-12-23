import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import type { Engine, Live, Snapshot } from "../render/engine";

export const EngineContext = createContext<Engine | null>(null);

export function useEngine(): Engine {
  const engine = useContext(EngineContext);
  if (!engine) throw new Error("useEngine needs an EngineContext");
  return engine;
}

export function useSnapshot(): Snapshot {
  const engine = useEngine();
  return useSyncExternalStore(engine.subscribe, engine.getSnapshot);
}

/** Runs on every frame with the live values. For writing to the DOM directly. */
export function useFrame(callback: (live: Live) => void): void {
  const engine = useEngine();
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => engine.onFrame((live) => latest.current(live)), [engine]);
}

/** Writes text only when it changed, which keeps layout idle between changes. */
export function write(node: HTMLElement | null, text: string): void {
  if (node && node.textContent !== text) node.textContent = text;
}
