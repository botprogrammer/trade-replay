import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dateText, signedDollars, timeText } from "../core/format";
import { replayGhost, type Switches } from "../core/ghost";
import { analyse } from "../core/habits";
import { interestingTrades } from "../core/interesting";
import type { Trade } from "../core/types";
import { loadMarket } from "../data/client";
import { Engine, type Snapshot } from "../render/engine";
import { ChartView } from "./ChartView";
import { Headline } from "./Headline";
import { Race } from "./Race";
import { Readout } from "./Readout";
import { SwitchBar } from "./SwitchBar";
import { TradeList } from "./TradeList";
import { TradePanel } from "./TradePanel";
import { Transport } from "./Transport";
import { EngineContext, useSnapshot } from "./useEngine";
import { useKeyboard } from "./useKeyboard";
import { useWide } from "./useWide";

declare global {
  interface Window {
    /** The running engine, for the browser tests and the benchmark. */
    tradeReplay?: Engine;
  }
}

/** The chart in words. Follows the same rule as the picture: nothing after the current moment. */
function summarise({ mode, stage, trade, opened, flying }: Snapshot): string {
  if (flying) return "The chart is moving to another moment.";
  if (mode === "year" || !trade) return `Simulated gold price over one year, with ${opened} trades marked. Choose a trade from the list to replay it.`;
  if (stage === "before") return "Replay of one trade, just before it opens.";
  const entry = `${trade.side === "buy" ? "Bought" : "Sold"} at ${trade.openPrice.toFixed(2)} on ${dateText(trade.openTime)} at ${timeText(trade.openTime)}, trade size ${trade.lots.toFixed(2)}.`;
  if (stage === "open") return `Replay of one trade, still open. ${entry}`;
  return `Replay of one trade, now closed. ${entry} Closed at ${trade.closePrice.toFixed(2)} for ${signedDollars(trade.netProfit)}.`;
}

function Screen({ engine, trades }: { engine: Engine; trades: Trade[] | null }) {
  const [switches, setSwitches] = useState<Switches>({ skipRushed: true, usualSize: false, stopAfterLosses: false });
  const [listOpen, setListOpen] = useState(false);
  const snapshot = useSnapshot();
  const wide = useWide();
  const sheet = useRef<HTMLDivElement>(null);

  // Flags come from the original history once; only the replay depends on switches.
  const analysis = useMemo(() => (trades ? analyse(trades) : null), [trades]);
  const run = useMemo(() => (trades && analysis ? replayGhost(trades, analysis, switches) : null), [trades, analysis, switches]);
  useEffect(() => {
    if (run && trades) engine.setRun(run, trades);
  }, [engine, run, trades]);

  const closeList = useCallback(() => {
    if (!listOpen) return false;
    setListOpen(false);
    return true;
  }, [listOpen]);
  useKeyboard(engine, closeList);
  useEffect(() => {
    if (listOpen) sheet.current?.focus();
  }, [listOpen]);

  const select = useCallback(
    (index: number) => {
      setListOpen(false);
      engine.select(index);
    },
    [engine],
  );
  const list = trades && analysis && run ? <TradeList trades={trades} analysis={analysis} run={run} onSelect={select} /> : null;

  return (
    <div className="flex h-full min-w-0 flex-col overflow-y-auto lg:grid lg:overflow-hidden lg:grid-cols-[minmax(0,1fr)_336px]">
      <main className="flex min-h-[620px] min-w-0 flex-1 flex-col lg:min-h-0">
        <div className="flex items-baseline justify-between gap-2 px-4 pt-2.5 lg:px-6 lg:pt-4">
          <p className="text-[12px] whitespace-nowrap text-muted min-[380px]:text-[13px]" data-testid="simulated">
            Simulated data
          </p>
          <Readout />
        </div>
        <header className="px-4 pt-2 pb-1 lg:px-6 lg:pt-1">
          <Headline run={run} switches={switches} />
        </header>
        <ChartView summary={summarise(snapshot)}>
          <TradePanel analysis={analysis} run={run} />
          {!snapshot.following && snapshot.mode === "trade" && !snapshot.flying ? (
            <button type="button" data-testid="follow" onClick={() => engine.resumeFollowing()} className="absolute bottom-14 left-1/2 h-11 -translate-x-1/2 bg-price px-4 text-[14px] font-semibold whitespace-nowrap text-ground hover:bg-ghost">
              Back to the trade
            </button>
          ) : null}
        </ChartView>
        <Transport onOpenList={() => setListOpen(true)} />
        <Race run={run} />
        {wide ? null : (
          <div className="pt-1 pb-2">
            <SwitchBar switches={switches} onChange={setSwitches} />
          </div>
        )}
      </main>
      {wide ? (
        <aside className="flex min-h-0 flex-col border-l border-rule">
        <div className="px-3 pt-4 pb-4">
          <h2 className="pb-1 text-[16px] font-semibold">What if you had been stricter?</h2>
          <SwitchBar switches={switches} onChange={setSwitches} />
        </div>
        {list}
      </aside>
      ) : null}
      {listOpen && !wide ? (
        <div className="fixed inset-0 z-10 flex flex-col justify-end bg-ground/70" onClick={(e) => e.target === e.currentTarget && setListOpen(false)}>
          <div ref={sheet} role="dialog" aria-modal="true" aria-label="Trades" tabIndex={-1} className="flex h-[72%] flex-col border-t border-muted/50 bg-ground outline-none">
            <button type="button" data-testid="close-list" onClick={() => setListOpen(false)} className="h-11 self-end px-4 text-[14px] text-price">
              Close
            </button>
            {list}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function App() {
  const [engine] = useState(() => new Engine());
  const [trades, setTrades] = useState<Trade[] | null>(null);

  useEffect(() => {
    window.tradeReplay = engine;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const setCalm = () => engine.setCalm(reduced.matches);
    setCalm();
    reduced.addEventListener("change", setCalm);
    const stop = engine.start();
    const cancel = loadMarket((message) => {
      if (message.kind === "opening") {
        engine.setOpening(message.market, message.trade);
      } else {
        engine.setYear(message.market, message.trades, interestingTrades(message.trades, analyse(message.trades)));
        setTrades(message.trades);
      }
    });
    return () => {
      cancel();
      stop();
      reduced.removeEventListener("change", setCalm);
    };
  }, [engine]);

  return (
    <EngineContext value={engine}>
      <Screen engine={engine} trades={trades} />
    </EngineContext>
  );
}
