import { useRef } from "react";
import { dateText, signedDollars, timeText } from "../core/format";
import type { GhostRun } from "../core/ghost";
import type { Analysis } from "../core/habits";
import { useFrame, useSnapshot, write } from "./useEngine";
import { signalText } from "./words";

const GHOST_SAYS = {
  same: "The ghost took this one too.",
  resized: "The ghost took it at the usual size.",
  skippedRushed: "The ghost skipped this one.",
  skippedStopped: "The ghost had stopped for the day.",
} as const;

/** The trade on screen. Says only what was known at the current moment. */
export function TradePanel({ analysis, run }: { analysis: Analysis | null; run: GhostRun | null }) {
  const { mode, stage, trade, index, flying, complete } = useSnapshot();
  const profit = useRef<HTMLParagraphElement>(null);
  const clock = useRef<HTMLParagraphElement>(null);
  const showProfit = mode === "trade" && !flying && stage !== "before";

  useFrame((live) => {
    const whole = mode === "year" && complete && !flying;
    write(clock.current, whole ? "1 Jan to 31 Dec" : `${dateText(live.now)}, ${timeText(live.now, mode === "trade" && !flying)}`);
    if (!profit.current || live.profit === null) return;
    write(profit.current, signedDollars(live.profit));
    profit.current.style.color = live.profit >= 0 ? "var(--color-gain)" : "var(--color-loss)";
  });

  const score = analysis && index !== null ? analysis.scores[index] : null;
  let detail = "";
  let title = "";
  if (flying) title = flying < 0 ? "Rewinding" : "On to the next";
  else if (mode === "year") title = complete ? "The full year" : "The year so far";
  else if (stage === "before") title = "Just before entry";

  if (trade && showProfit) {
    detail = `${trade.side === "buy" ? "Buy" : "Sell"}, trade size ${trade.lots.toFixed(2)}.`;
    if (stage === "closed" && run && index !== null) detail = `Closed. ${GHOST_SAYS[run.actions[index]]}`;
  } else if (mode === "year" && !flying) {
    detail = complete ? "Tap a mark or a trade to rewind to it." : "";
  }

  return (
    <div className="pointer-events-none absolute top-2 right-4 left-4 lg:top-3 lg:right-6 lg:left-6" data-testid="trade-panel" data-stage={flying ? "flying" : mode === "year" ? "year" : stage}>
      <div className="flex items-baseline justify-between gap-4">
        {showProfit ? (
          <p key="profit" ref={profit} data-testid="profit" className="text-[36px] leading-none font-semibold tracking-[-0.01em] lg:text-[48px]" />
        ) : (
          <p key="title" className="text-[24px] leading-[36px] font-semibold lg:text-[32px] lg:leading-[48px]">{title}</p>
        )}
        <p ref={clock} data-testid="clock" className={`text-right whitespace-nowrap ${flying || (mode === "year" && !complete) ? "text-[20px] font-semibold lg:text-[28px]" : "text-[14px] text-muted"}`} />
      </div>
      <p className="mt-1 text-[14px] leading-snug lg:text-[15px]">{detail}</p>
      {trade && score && showProfit && score.signals.length > 0 ? (
        <p className="text-[14px] leading-snug text-muted lg:text-[15px]" data-testid="signals">
          <span className={score.rushed ? "font-semibold text-price" : ""}>{score.rushed ? "Rushed trade" : "Not rushed"}</span>
          {score.rushed ? ": " : ", but "}
          {score.signals.map((s) => signalText(s, trade, score, analysis!.usual)).join(", ")}
        </p>
      ) : null}
    </div>
  );
}
