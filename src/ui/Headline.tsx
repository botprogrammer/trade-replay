import { useRef } from "react";
import { dollars } from "../core/format";
import type { GhostRun, Switches } from "../core/ghost";
import { useFrame, write } from "./useEngine";
import { SMALL_SAMPLE_TEXT, changedText, headlineText } from "./words";

/** What the year would have come to. The number counts to its value on the engine's clock. */
export function Headline({ run, switches }: { run: GhostRun | null; switches: Switches }) {
  const amount = useRef<HTMLSpanElement>(null);
  const direction = useRef<HTMLSpanElement>(null);
  const same = run !== null && Math.round(run.difference) === 0;

  useFrame((live) => {
    write(amount.current, dollars(live.headline));
    write(direction.current, live.headline < 0 ? "less" : "more");
  });

  return (
    <div className={run ? "" : "invisible"}>
      <h1 className="text-[clamp(28px,8.3vw,44px)] leading-[1.05] font-semibold tracking-[-0.015em] lg:text-[clamp(44px,4.2vw,64px)]">
        <span className="sr-only" role="status" data-testid="headline">
          {run ? headlineText(run) : ""}
        </span>
        <span aria-hidden="true" data-testid="headline-live">
          {same ? (
            "You’d have the same"
          ) : (
            <>
              You’d have <span ref={amount} className="text-ghost" /> <span ref={direction} />
            </>
          )}
        </span>
      </h1>
      <p className="mt-1 text-[13px] leading-snug text-muted min-[380px]:text-[14px] lg:mt-1.5 lg:text-[16px]" data-testid="changed">
        {run ? changedText(run, switches) : "\u00a0"}
        {run?.smallSample ? <span className="text-price"> {SMALL_SAMPLE_TEXT}.</span> : null}
      </p>
    </div>
  );
}
