import { useRef } from "react";
import { useWide } from "./useWide";
import { countText, spanText } from "../core/format";
import { useFrame, write } from "./useEngine";

/** What the chart is doing right now: span, points and measured frames per second. */
export function Readout() {
  const span = useRef<HTMLElement>(null);
  const visible = useRef<HTMLElement>(null);
  const total = useRef<HTMLElement>(null);
  const fps = useRef<HTMLElement>(null);
  const last = useRef(0);
  const wide = useWide();

  useFrame((live) => {
    write(span.current, spanText(live.span, !wide));
    write(visible.current, countText(live.visible));
    write(total.current, countText(live.total));
    const now = performance.now();
    if (now - last.current < 250) return;
    last.current = now;
    write(fps.current, String(Math.round(live.fps)));
  });

  return (
    <p className="flex items-baseline gap-x-2 text-[12px] whitespace-nowrap min-[380px]:text-[13px] text-muted lg:gap-x-5" data-testid="readout">
      <span>
        <b ref={span} data-testid="span" className="font-medium text-price" />
        <span className="max-lg:hidden"> in view</span>
      </span>
      <span>
        <b ref={visible} data-testid="visible" className="font-medium text-price" /> of <span ref={total} data-testid="total" />
        <span className="max-lg:hidden"> points</span>
      </span>
      <span>
        <b ref={fps} data-testid="fps" className="inline-block min-w-[2ch] text-right font-medium text-price" /> fps
      </span>
    </p>
  );
}
