/**
 * Custom presentation for the equity run report (#7838 Slice 2).
 *
 * Why custom: column order and report labels are presentation, not
 * schema — the door's row schema is currently untyped
 * (`z.looseObject({})` in SupraRes screenerSchemas), so the generated
 * table derives its columns from returned row keys and this spec only
 * orders/labels the keys the report has always shown, in the current
 * online report's column order (ScreenerResultsView). It invents no
 * data: a column renders only when returned rows carry its key, and
 * unlisted keys still render after these, humanized. When CTO's typed
 * row schema lands, schema titles/order take over and this spec
 * shrinks to label overrides only.
 */
import type { PresentationColumn } from "../../../../generated/schemaSections";

export const EQUITY_REPORT_PRESENTATION: ReadonlyArray<PresentationColumn> = [
  { key: "symbol", title: "Symbol" },
  { key: "candidate", title: "Matched candidate" },
  { key: "signal", title: "Signal" },
  { key: "lastPrice", title: "Price" },
  { key: "changePercent", title: "Change" },
  { key: "technicals.gapPercent", title: "Gap" },
  { key: "indicators.dayAction", title: "Day action" },
  { key: "indicators.screenScore", title: "Score" },
  { key: "momentumScore", title: "Momentum" },
  { key: "factorGrades.momentum", title: "Mom grade" },
  { key: "factorGrades.value", title: "Val grade" },
  { key: "factorGrades.quantRating", title: "Quant rating" },
  { key: "indicators.sentiment", title: "Sentiment" },
  { key: "indicators.rangeZone", title: "Range" },
  { key: "indicators.valueZone", title: "Value zone" },
  { key: "rsi14", title: "RSI(14)" },
  { key: "technicals.macdHistogram", title: "MACD" },
  { key: "technicals.atr14", title: "ATR(14)" },
];
