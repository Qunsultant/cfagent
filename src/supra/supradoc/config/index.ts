/** SupraDoc configuration surface (#7153): limits are data, not literals in doors. */
export const SUPRADOC_CONFIG = {
  maxListLimit: 200,
  defaultListLimit: 20,
  assetTypes: ["research", "screener", "options", "opportunity-hunt"] as const,
} as const;
