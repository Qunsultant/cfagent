/** @deprecated Archived path-mirrored per gitops §22 (deprecated-archive-all, domain C). Superseded by canonical catalog entries' details.collections[] in src/supra/suprares/assets/options/strategies/*.json. Zero live consumers; frozen record, do not import. */
/**
 * @deprecated (#7543, options catalog slice 2) — DO NOT IMPORT.
 * The setup-catalog options families (defined_risk_spread, pmcc)
 * as they stood in setupCatalog.ts. Their content lives in the
 * canonical catalog entries' details.collections[] (slice 1) —
 * superseded by config/catalog/strategies/*.json collections;
 * retained per gitops §22, census pin proves zero importers.
 */
export const DEPRECATED_SETUP_OPTIONS_FAMILIES = [
  {
    id: "defined_risk_spread",
    label: "Defined-Risk Options Spreads",
    description:
      "Call spreads for bullish setups and put spreads for bearish ones — defined max loss, net credit or small debit.",
    assetClass: "options",
    signature: {
      description: "Liquid options chain, IV rank elevated enough to sell premium, trend-aligned outlook.",
      indicators: ["iv_rank", "option_volume", "bid_ask_spread"],
      guardrails: { ivRankMin: 30 },
    },
    pairedStrategies: [
      "call_debit_spread",
      "put_debit_spread",
      "call_credit_spread",
      "put_credit_spread",
    ],
    riskNotes: [
      "Defined risk is not low risk — the max loss is real and reachable.",
      "Wide bid/ask spreads erase the edge; check liquidity before pricing.",
    ],
  },
  {
    id: "pmcc",
    label: "PMCC (Poor Man's Covered Call)",
    description:
      "A longer-dated call paired with a shorter-dated short call — stock-like exposure for less capital.",
    assetClass: "options",
    signature: {
      description: "Bullish outlook, liquid LEAPS chain plus a liquid near-term chain on the same underlying.",
      indicators: ["iv_rank", "option_volume", "trend"],
    },
    pairedStrategies: ["poor_mans_covered_call"],
    riskNotes: [
      "The long call decays too — the short call income must outpace LEAPS theta.",
      "Assignment on the short leg leaves a naked long call; have a roll plan.",
    ],
  },
];
