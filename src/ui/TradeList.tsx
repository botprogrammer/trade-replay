import { memo, useMemo, useState } from "react";
import { dateText, signedDollars, timeText } from "../core/format";
import type { GhostAction, GhostRun } from "../core/ghost";
import type { Analysis } from "../core/habits";
import type { Trade } from "../core/types";
import { useSnapshot } from "./useEngine";

const GHOST_NOTE: Record<GhostAction, string> = {
  same: "",
  resized: "Ghost: usual size",
  skippedRushed: "Ghost skipped it",
  skippedStopped: "Ghost had stopped",
};

type RowProps = {
  trade: Trade;
  index: number;
  rushed: boolean;
  action: GhostAction;
  closed: boolean;
  current: boolean;
  onSelect: (index: number) => void;
};

const Row = memo(function Row({ trade, index, rushed, action, closed, current, onSelect }: RowProps) {
  return (
    <li className="[contain-intrinsic-size:auto_60px] [content-visibility:auto]">
      <button
        type="button"
        data-testid="trade"
        data-index={index}
        aria-current={current ? "true" : undefined}
        onClick={() => onSelect(index)}
        className="flex h-[60px] w-full items-center justify-between gap-3 border-b border-rule/70 px-4 text-left hover:bg-raised focus-visible:-outline-offset-2 aria-[current]:bg-raised lg:px-3"
      >
        <span className="min-w-0">
          <span className="block text-[15px]">
            {dateText(trade.openTime)}, {timeText(trade.openTime)}
          </span>
          <span className="block truncate text-[13px] text-muted">
            {trade.side === "buy" ? "Buy" : "Sell"}, size {trade.lots.toFixed(2)}
            {rushed ? <span className="font-medium text-price">. Rushed trade</span> : null}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {closed ? (
            <span className={`block text-[16px] font-semibold ${trade.netProfit >= 0 ? "text-gain" : "text-loss"}`}>{signedDollars(trade.netProfit)}</span>
          ) : (
            <span className="block text-[15px] text-muted">Still open</span>
          )}
          <span className="block text-[13px] text-ghost">{closed ? GHOST_NOTE[action] : ""}</span>
        </span>
      </button>
    </li>
  );
});

/** Every trade up to the current moment, latest first. Later ones aren't mentioned. */
export function TradeList({ trades, analysis, run, onSelect }: { trades: Trade[]; analysis: Analysis; run: GhostRun; onSelect: (index: number) => void }) {
  const { opened, closed, index: current, mode } = useSnapshot();
  const [rushedOnly, setRushedOnly] = useState(false);
  const shown = useMemo(() => {
    const list: number[] = [];
    for (let i = opened - 1; i >= 0; i--) if (!rushedOnly || analysis.scores[i].rushed) list.push(i);
    return list;
  }, [opened, rushedOnly, analysis]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-4 pb-1 lg:px-3">
        <h2 className="text-[16px] font-semibold" data-testid="list-title">
          {shown.length} {rushedOnly ? "rushed trades" : "trades"}
          {mode === "trade" ? <span className="font-normal text-muted"> so far</span> : null}
        </h2>
        <button type="button" id="rushed-only" aria-pressed={rushedOnly} onClick={() => setRushedOnly(!rushedOnly)} className="h-11 text-[14px] text-muted underline decoration-muted/50 underline-offset-4 hover:text-price">
          {rushedOnly ? "Show all" : "Only rushed"}
        </button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-rule" data-testid="trade-list">
        {shown.map((i) => (
          <Row
            key={trades[i].id}
            trade={trades[i]}
            index={i}
            rushed={analysis.scores[i].rushed}
            action={run.actions[i]}
            closed={i < closed}
            current={i === current}
            onSelect={onSelect}
          />
        ))}
        {shown.length === 0 ? <li className="px-4 py-4 text-[15px] text-muted lg:px-3">None yet at this point in the year.</li> : null}
      </ul>
    </div>
  );
}
