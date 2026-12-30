/**
 * SupraPri — privacy rights: consent, DSAR, export, erasure, retention, opt-out/GPC.
 * Owning hub: GRCHub (CLO). Kind: business capability
 * (docs/architecture/survey/platform/capability-residency-census.md).
 * One home: src/supra/suprapri/; consumers via the barrel alias only.
 */
export const SUPRAPRI_IDENTITY = {
  capability: "SupraPri",
  alias: "@supra/pri",
  hub: "GRCHub",
  owner: "CLO",
  kind: "business",
  home: "src/supra/suprapri",
} as const;
