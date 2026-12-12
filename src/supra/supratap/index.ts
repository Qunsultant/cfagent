/**
 * SupraTap home barrel (issue #7631 structure). The capability's
 * import surface remains @supra/tap (feed/index.ts, #7412); this
 * barrel declares the home identity only and pulls no feed graph.
 */
export const SUPRATAP_IDENTITY = {
  capability: "SupraTap",
  alias: "@supra/tap",
  hub: "WisHub",
  group: "extension",
  home: "src/supra/supratap",
} as const;
