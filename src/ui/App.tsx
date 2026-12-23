import { useEffect, useState } from "react";
import { analyse } from "../core/habits";
import { interestingTrades } from "../core/interesting";
import { loadMarket } from "../data/client";
import { Engine } from "../render/engine";
import { ChartView } from "./ChartView";
import { Readout } from "./Readout";
import { EngineContext } from "./useEngine";

declare global {
  interface Window {
    /** The running engine, for the browser tests and the benchmark. */
    tradeReplay?: Engine;
  }
}

export function App() {
  const [engine] = useState(() => new Engine());
  useEffect(() => {
    window.tradeReplay = engine;
    const stop = engine.start();
    const cancel = loadMarket((message) => {
      if (message.kind === "opening") engine.setOpening(message.market, message.trade);
      else {
        engine.setYear(message.market, message.trades, interestingTrades(message.trades, analyse(message.trades)));
        engine.showYear();
      }
    });
    return () => {
      cancel();
      stop();
    };
  }, [engine]);

  return (
    <EngineContext value={engine}>
      <main className="flex h-full flex-col">
        <header className="flex flex-wrap items-baseline justify-between gap-x-6 px-4 pt-3">
          <p className="text-[13px] text-muted">Trade Replay. Simulated data</p>
          <Readout />
        </header>
        <ChartView summary="A year of simulated prices." />
      </main>
    </EngineContext>
  );
}
