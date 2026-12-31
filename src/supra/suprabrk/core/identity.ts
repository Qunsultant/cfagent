/**
 * SupraBrk — circuit-breaker policy, state and trip/half-open/fallback decisions controlling traffic through SupraVia.
 * Owning hub: TekHub (CTO). Kind: technical capability
 * (docs/architecture/survey/platform/capability-residency-census.md).
 * One home: src/supra/suprabrk/; consumers via the barrel alias only.
 */
export const SUPRABRK_IDENTITY = {
  capability: "SupraBrk",
  alias: "@supra/brk",
  hub: "TekHub",
  owner: "CTO",
  kind: "technical",
  home: "src/supra/suprabrk",
} as const;
