import { useSyncExternalStore } from "react";

const query = window.matchMedia("(min-width: 64rem)");
const subscribe = (listener: () => void) => {
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** True where the trade list fits beside the chart. Matches Tailwind's `lg`. */
export const useWide = (): boolean => useSyncExternalStore(subscribe, () => query.matches);
