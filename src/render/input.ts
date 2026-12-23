import type { Engine } from "./engine";

type Point = { x: number; y: number };

const TAP_SLOP = 7;

/** Turns wheel, mouse and touch into camera moves on the engine. */
export function bindInput(canvas: HTMLCanvasElement, engine: Engine): () => void {
  const pointers = new Map<number, Point>();
  let moved = 0;
  let velocity = 0;
  let lastMove = 0;
  let pinch: { mid: number; gap: number } | null = null;

  const local = (e: PointerEvent | WheelEvent): Point => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  const readPinch = () => {
    const [a, b] = [...pointers.values()];
    return { mid: (a.x + b.x) / 2, gap: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, local(e));
    engine.grab();
    velocity = 0;
    if (pointers.size === 1) moved = 0;
    if (pointers.size === 2) {
      pinch = readPinch();
      moved = Infinity;
    }
  };

  const move = (e: PointerEvent) => {
    const before = pointers.get(e.pointerId);
    if (!before) {
      canvas.style.cursor = engine.tradeAt(local(e).x, local(e).y) === null ? "grab" : "pointer";
      return;
    }
    const at = local(e);
    pointers.set(e.pointerId, at);
    if (pointers.size === 1) {
      const dx = at.x - before.x;
      moved += Math.hypot(dx, at.y - before.y);
      if (moved < TAP_SLOP) return;
      engine.pan(dx);
      const elapsed = Math.max(1, e.timeStamp - lastMove);
      if (elapsed < 100) velocity = 0.7 * velocity + 0.3 * (dx / elapsed);
      lastMove = e.timeStamp;
    } else if (pointers.size === 2 && pinch) {
      const next = readPinch();
      engine.pan(next.mid - pinch.mid);
      // A little more than 1:1, so a hand can cross a year in a few pinches.
      engine.zoom(next.mid, Math.pow(pinch.gap / next.gap, 1.8));
      pinch = next;
    }
  };

  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 1) {
      pinch = null;
      return;
    }
    if (pointers.size > 0) return;
    pinch = null;
    if (moved < TAP_SLOP && e.type === "pointerup") {
      const at = local(e);
      engine.tap(at.x, at.y);
    } else if (e.timeStamp - lastMove < 60) {
      engine.fling(velocity);
    }
  };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 24 : 1;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) {
      engine.pan(-e.deltaX * unit);
      return;
    }
    // Browsers report a trackpad pinch as a small ctrl+wheel.
    const strength = e.ctrlKey ? 0.022 : 0.0052;
    const delta = Math.max(-240, Math.min(240, e.deltaY * unit));
    engine.zoomSoon(local(e).x, Math.exp(delta * strength));
  };

  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  return () => {
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", up);
    canvas.removeEventListener("pointercancel", up);
    canvas.removeEventListener("wheel", wheel);
  };
}
