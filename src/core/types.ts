export type Side = "buy" | "sell";

export type Trade = {
  id: string;
  side: Side;
  lots: number;
  openTime: number; // ms
  closeTime: number; // ms
  openPrice: number;
  closePrice: number;
  netProfit: number; // USD
};

/** One resolution of the min/max pyramid. Block `i` covers ticks [i*size, (i+1)*size). */
export type PyramidLevel = {
  size: number;
  min: Int32Array;
  max: Int32Array;
};

/**
 * Tick history as a structure of arrays. Prices are integer cents, so a trade's
 * price can be compared with a tick exactly instead of "close enough".
 */
export type Market = {
  count: number;
  /** Real UTC time in ms, strictly increasing. */
  time: Float64Array;
  /** Bid price in cents. */
  bid: Int32Array;
  /** Ask minus bid, in cents. */
  spread: Uint8Array;
  pyramid: PyramidLevel[];
};

export type Dataset = {
  market: Market;
  trades: Trade[];
};
