import { useEffect, useRef, type ReactNode } from "react";
import { bindInput } from "../render/input";
import { DepthRail } from "./DepthRail";
import { useEngine } from "./useEngine";

/** The price chart. React only mounts the canvas; the engine paints it. */
export function ChartView({ summary, children }: { summary: string; children?: ReactNode }) {
  const engine = useEngine();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const detach = engine.attachChart(node);
    const unbind = bindInput(node, engine);
    return () => {
      unbind();
      detach();
    };
  }, [engine]);

  return (
    <div className="relative min-h-0 min-w-0 flex-1 select-none">
      <canvas
        ref={canvas}
        data-testid="chart"
        role="img"
        aria-label="Price chart"
        aria-describedby="chart-summary"
        className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing"
      />
      <p id="chart-summary" data-testid="chart-summary" className="sr-only">
        {summary}
      </p>
      <DepthRail />
      {children}
    </div>
  );
}
