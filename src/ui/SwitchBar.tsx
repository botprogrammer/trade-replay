import type { SwitchName, Switches } from "../core/ghost";

const SWITCHES: { name: SwitchName; label: string; what: string }[] = [
  { name: "skipRushed", label: "Skip rushed trades", what: "Leaves out every trade rushed into after a loss" },
  { name: "usualSize", label: "Keep my usual size", what: "Scales oversized trades back to the usual size" },
  { name: "stopAfterLosses", label: "Stop after 3 losses", what: "Leaves out the rest of a day with 3 losses" },
];

export function SwitchBar({ switches, onChange }: { switches: Switches; onChange: (next: Switches) => void }) {
  return (
    <div role="group" aria-label="What if the ghost had followed these rules?" className="grid grid-cols-3 gap-x-2 px-4 lg:grid-cols-1 lg:px-0">
      {SWITCHES.map(({ name, label, what }) => (
        <button
          key={name}
          type="button"
          role="switch"
          aria-checked={switches[name]}
          data-testid={`switch-${name}`}
          onClick={() => onChange({ ...switches, [name]: !switches[name] })}
          className="group flex min-h-14 flex-col items-start justify-center gap-1.5 py-1.5 text-left lg:flex-row-reverse lg:items-start lg:justify-end lg:gap-3 lg:py-2.5"
        >
          <span className="text-[13px] leading-[1.2] text-muted group-aria-checked:text-price lg:text-[16px]">
            {label}
            <span className="mt-0.5 block text-[14px] text-muted max-lg:hidden">{what}</span>
          </span>
          <span aria-hidden="true" className="relative h-5 w-9 shrink-0 rounded-full border border-muted bg-ground group-hover:border-price group-aria-checked:border-ghost group-aria-checked:bg-ghost max-lg:order-first">
            <span className="absolute top-[3px] left-[3px] size-3 rounded-full bg-muted transition-transform duration-200 group-aria-checked:translate-x-4 group-aria-checked:bg-ground motion-reduce:transition-none" />
          </span>
        </button>
      ))}
    </div>
  );
}
