/** Every threshold behind the "Rushed trade" flag and the switches. */
export const HABIT = {
  /** A loss older than this can't make the next trade a rushed one. */
  maxMinutesSinceLoss: 60,
  /** "Fast" is a gap under this share of the trader's usual gap. */
  fastGapShare: 0.5,
  /** "Bigger" is a size over this many times the usual size. */
  bigSizeTimes: 1.5,
  /** "Losing streak" starts at this many losses in a row. */
  streakLength: 2,
  points: { fast: 2, bigger: 2, bigLoss: 1, streak: 1 },
  rushedAt: 4,
  /** "Stop after 3 losses". */
  dailyLossLimit: 3,
} as const;

/** Under this many changed trades, the result carries a warning. */
export const SMALL_SAMPLE = 20;

export const STARTING_BALANCE = 10_000;
