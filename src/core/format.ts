const MINUS = "\u2212";

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1234.5 -> "$1,235" */
export const dollars = (value: number) => `$${whole.format(Math.abs(value))}`;

/** Always carries its sign, so profit and loss never rest on colour alone. */
export function signedDollars(value: number, digits: 0 | 2 = 2): string {
  const text = (digits === 2 ? exact : whole).format(Math.abs(value));
  if (Number(text.replace(/,/g, "")) === 0) return `$${text}`;
  return `${value > 0 ? "+" : MINUS}$${text}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

export function dateText(real: number): string {
  const d = new Date(real);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function timeText(real: number, seconds = false): string {
  const d = new Date(real);
  const hm = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
  return seconds ? `${hm}:${two(d.getUTCSeconds())}` : hm;
}

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

const SHORT: Record<string, string> = { second: "sec", minute: "min", hour: "h", day: "days", month: "mo" };

/** A span of time in one unit a person would pick: "8 months", "3.2 hours", "1.5 seconds". */
export function spanText(ms: number, short = false): string {
  const s = ms / 1000;
  const pick = (value: number, unit: string) => {
    const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
    return short ? `${rounded} ${SHORT[unit]}` : plural(rounded, unit);
  };
  if (s < 60) return pick(s, "second");
  if (s < 3600) return pick(s / 60, "minute");
  if (s < 86_400) return pick(s / 3600, "hour");
  if (s < 86_400 * 45) return pick(s / 86_400, "day");
  if (s < 86_400 * 360) return pick(s / (86_400 * 30.44), "month");
  return "1 year";
}

export const countText = (n: number) => whole.format(n);
