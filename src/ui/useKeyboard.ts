import { useEffect } from "react";
import type { Engine } from "../render/engine";

/** Space plays or pauses, arrows step, plus and minus zoom, Escape returns to the full year. */
export function useKeyboard(engine: Engine, closeList: () => boolean): void {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement;
      const onButton = target.closest("button") !== null;
      switch (e.key) {
        case " ":
          // A button reached with Tab keeps its own Space. Clicked ones have let go of focus.
          if (onButton) return;
          engine.toggle();
          break;
        case "ArrowLeft":
          engine.step(-1);
          break;
        case "ArrowRight":
          engine.step(1);
          break;
        case "+":
        case "=":
          engine.nudgeDepth(0.05);
          break;
        case "-":
          engine.nudgeDepth(-0.05);
          break;
        case "Escape":
          if (!closeList()) engine.showYear();
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    const click = (e: MouseEvent) => {
      // detail is 0 for clicks made with the keyboard; those keep their focus.
      if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("click", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("click", click);
    };
  }, [engine, closeList]);
}
