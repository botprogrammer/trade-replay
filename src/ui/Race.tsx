import { useEffect, useRef } from "react";
import { dollars } from "../core/format";
import type { GhostRun } from "../core/ghost";
import { useEngine, useFrame, write } from "./useEngine";

/** Two balances over the year, drawn only as far as the current moment. */
export function Race({ run }: { run: GhostRun | null }) {
  const engine = useEngine();
  const canvas = useRef<HTMLCanvasElement>(null);
  const you = useRef<HTMLElement>(null);
  const ghost = useRef<HTMLElement>(null);
  const gap = useRef<HTMLSpanElement>(null);

  useEffect(() => (canvas.current ? engine.attachRace(canvas.current) : undefined), [engine]);
  useFrame((live) => {
    write(you.current, dollars(live.actual));
    write(ghost.current, dollars(live.ghost));
    const apart = Math.round(live.gap);
    write(gap.current, apart === 0 ? "Level" : `${dollars(live.gap)} ${apart > 0 ? "ahead" : "behind"}`);
  });

  return (
    <section aria-label="Your balance against the ghost’s" className={`px-4 pt-1 lg:px-6 lg:pt-2 lg:pb-4 ${run ? "" : "invisible"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] text-muted lg:text-[15px]">
        <p className="flex gap-x-3 lg:gap-x-5">
          <span className="whitespace-nowrap">
            <span className="mr-1.5 inline-block h-0.5 w-4 bg-price align-middle" aria-hidden="true" />
            You <b ref={you} data-testid="balance-you" className="font-semibold text-price" />
          </span>
          <span className="whitespace-nowrap">
            <span className="mr-1.5 inline-block w-4 border-t-2 border-dashed border-ghost align-middle" aria-hidden="true" />
            Ghost <b ref={ghost} data-testid="balance-ghost" className="font-semibold text-ghost" />
          </span>
        </p>
        <p className="font-semibold text-price">
          <span className="max-lg:hidden">Ghost </span>
          <span ref={gap} data-testid="gap" />
        </p>
      </div>
      <canvas ref={canvas} data-testid="race" aria-hidden="true" className="mt-1 block h-[84px] w-full short:h-[60px] lg:h-[clamp(84px,15vh,150px)]" />
    </section>
  );
}
