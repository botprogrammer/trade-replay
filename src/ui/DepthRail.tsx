import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { DAY, HOUR, MINUTE } from "../core/calendar";
import { spanText } from "../core/format";
import { MAX_SPAN, MIN_SPAN } from "../render/camera";
import { useEngine, useFrame } from "./useEngine";

const depthOf = (span: number) => Math.log(MAX_SPAN / span) / Math.log(MAX_SPAN / MIN_SPAN);
const MARKS: [string, number][] = [
  ["Year", 0],
  ["Month", depthOf(21.7 * DAY)],
  ["Day", depthOf(DAY)],
  ["Hour", depthOf(HOUR)],
  ["Minute", depthOf(MINUTE)],
  ["Tick", 1],
];

/** One drag from top to bottom goes from the whole year to a single price change. */
export function DepthRail() {
  const engine = useEngine();
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const depth = useRef(0);

  useFrame((live) => {
    depth.current = live.depth;
    if (thumb.current) thumb.current.style.top = `${(live.depth * 100).toFixed(2)}%`;
    const now = String(Math.round(live.depth * 100));
    if (rail.current && rail.current.getAttribute("aria-valuenow") !== now) {
      rail.current.setAttribute("aria-valuenow", now);
      rail.current.setAttribute("aria-valuetext", `${spanText(live.span)} in view`);
    }
  });

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.getBoundingClientRect();
    engine.setDepth((e.clientY - box.top) / box.height);
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowDown: 0.05, ArrowUp: -0.05, PageDown: 0.2, PageUp: -0.2 }[e.key];
    if (e.key === "Home") engine.setDepth(0);
    else if (e.key === "End") engine.setDepth(1);
    else if (step) engine.setDepth(depth.current + step);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={rail}
      data-testid="depth"
      role="slider"
      tabIndex={0}
      aria-label="Zoom"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      className="group @container-size absolute top-[126px] short:top-[104px] right-0 bottom-[64px] w-[68px] cursor-ns-resize touch-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={drag}
      onKeyDown={key}
    >
      <div className="absolute inset-y-0 right-4 w-px bg-muted/40" />
      {MARKS.map(([name, at]) => (
        <div key={name} className={`absolute right-3 -translate-y-1/2 items-center gap-1.5 ${at > 0 && at < 1 ? "rail-between" : "flex"}`} style={{ top: `${at * 100}%` }}>
          <span className="text-[12px] leading-none text-muted [text-shadow:0_0_4px_var(--color-ground),0_0_4px_var(--color-ground)]">{name}</span>
          <span className="h-px w-[9px] bg-muted/70" />
        </div>
      ))}
      <div ref={thumb} className="absolute right-[9px] h-[5px] w-[15px] -translate-y-1/2 bg-price group-hover:h-[7px]" />
    </div>
  );
}
