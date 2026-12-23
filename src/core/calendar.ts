/**
 * The market is closed from Friday 22:00 to Sunday 22:00 UTC. "Market time" is
 * real time with those closures cut out, so weekends take no room on the chart
 * and a replay never has to wait through one.
 */
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const OPEN_WEEK = 5 * DAY;

/** A Sunday 22:00 UTC: the market's first opening bell before the year starts. */
const EPOCH = Date.UTC(2024, 11, 29, 22);

export const YEAR_START = Date.UTC(2025, 0, 1);
export const YEAR_END = Date.UTC(2026, 0, 1);

export function toMarket(real: number): number {
  const since = real - EPOCH;
  const week = Math.floor(since / WEEK);
  return week * OPEN_WEEK + Math.min(since - week * WEEK, OPEN_WEEK);
}

export function fromMarket(market: number): number {
  const week = Math.floor(market / OPEN_WEEK);
  return EPOCH + week * WEEK + (market - week * OPEN_WEEK);
}

export function isOpen(real: number): boolean {
  const since = real - EPOCH;
  return since - Math.floor(since / WEEK) * WEEK < OPEN_WEEK;
}

/** UTC calendar day number. "The same day" always means the same value here. */
export function dayOf(real: number): number {
  return Math.floor(real / DAY);
}

export const MARKET_START = toMarket(YEAR_START);
export const MARKET_END = toMarket(YEAR_END);
