import { useRef } from "react";
import { dateText, timeText } from "../core/format";
import { SPEEDS } from "../render/engine";
import { useEngine, useFrame, useSnapshot } from "./useEngine";

const PLAY = "M7 4.5v15l12-7.5z";
const PAUSE = "M6.5 5h4v14h-4zM13.5 5h4v14h-4z";
const NEXT = "M5 5v14l9-7zM15.5 5h3.5v14h-3.5z";

const textButton = "h-11 shrink-0 px-2.5 text-[14px] text-price hover:text-ghost disabled:text-muted/60";

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-6 fill-current" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export function Transport({ onOpenList }: { onOpenList: () => void }) {
  const engine = useEngine();
  const { playing, speed, mode, data, flying } = useSnapshot();
  const range = useRef<HTMLInputElement>(null);
  const held = useRef(false);

  useFrame((live) => {
    const node = range.current;
    if (!node) return;
    const value = live.scrub.toFixed(4);
    if (node.value !== value) {
      node.value = value;
      node.style.setProperty("--at", `${live.scrub * 100}%`);
    }
    const said = `${dateText(live.now)}, ${timeText(live.now, true)}`;
    if (!playing && node.getAttribute("aria-valuetext") !== said) node.setAttribute("aria-valuetext", said);
  });

  const release = () => {
    held.current = false;
    if (range.current) engine.scrub(Number(range.current.value), false);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-1 px-2 lg:flex-nowrap lg:gap-x-2 lg:px-4">
      <div className="flex min-w-0 grow basis-full items-center lg:basis-0">
        <button type="button" data-testid="play" className="grid size-11 shrink-0 place-items-center hover:text-ghost" aria-label={playing ? "Pause" : "Play"} onClick={() => engine.toggle()}>
          <Icon path={playing ? PAUSE : PLAY} />
        </button>
        <input
          ref={range}
          type="range"
          id="scrub"
          data-testid="scrub"
          className="scrub mx-2 h-11 min-w-0 flex-1"
          min={0}
          max={1}
          step={0.0001}
          defaultValue={0}
          aria-label={mode === "year" ? "Moment in the year" : "Moment in the replay"}
          onInput={(e) => engine.scrub(Number(e.currentTarget.value), held.current)}
          onPointerDown={() => (held.current = true)}
          onPointerUp={release}
          onPointerCancel={release}
        />
        <button type="button" data-testid="next" className="grid size-11 shrink-0 place-items-center hover:text-ghost disabled:text-muted/60" aria-label="Next interesting trade" disabled={data !== "year"} onClick={() => engine.next()}>
          <Icon path={NEXT} />
        </button>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-between lg:flex-none lg:gap-x-2">
        {mode === "trade" ? (
          <div role="group" aria-label="Replay speed" className="flex">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={s === speed}
                data-testid={`speed-${s}`}
                onClick={() => engine.setSpeed(s)}
                className="h-11 min-w-10 border-b-2 border-transparent text-[14px] text-muted hover:text-price aria-pressed:border-price aria-pressed:font-semibold aria-pressed:text-price lg:min-w-11"
              >
                {s}x
              </button>
            ))}
          </div>
        ) : (
          <p className="px-2 text-[14px] text-muted">{playing ? "A year in 14 seconds" : "Press play to race the year"}</p>
        )}
        <div className="flex">
          <button type="button" data-testid="year" className={textButton} disabled={data !== "year" || flying !== 0} onClick={() => engine.showYear()}>
            Full year
          </button>
          <button type="button" data-testid="open-list" className={`${textButton} lg:hidden`} disabled={data !== "year"} onClick={onOpenList}>
            Trades
          </button>
        </div>
      </div>
    </div>
  );
}
