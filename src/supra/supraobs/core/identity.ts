/**
 * SupraObs — technical observability and monitoring: logs, metrics, traces, exporters, alerting (COBIT MEA01).
 * Owning hub: TekHub (CTO). Kind: technical capability
 * (docs/architecture/survey/platform/capability-residency-census.md).
 * One home: src/supra/supraobs/; consumers via the barrel alias only.
 */
export const SUPRAOBS_IDENTITY = {
  capability: "SupraObs",
  alias: "@supra/obs",
  hub: "TekHub",
  owner: "CTO",
  kind: "technical",
  home: "src/supra/supraobs",
} as const;
