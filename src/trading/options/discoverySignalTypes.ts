/**
 * Discovery signal vocabulary (leaf): the signal-type union the
 * discovery alert port records, without importing the signal
 * computation graph.
 */
export type DiscoverySignalType =
  | "IV_EXPENSIVE"
  | "IV_CHEAP"
  | "TREND_UP"
  | "TREND_DOWN"
  | "RANGE_PINNED"
  | "BREAKOUT_WATCH"
  | "EVENT_NEAR"
  | "MOVE_UNDERPRICED"
  | "FLOW_BULLISH"
  | "FLOW_BEARISH"
  | "LIQUIDITY_OK";
