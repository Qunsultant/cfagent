/** SupraDoc configuration surface: values owned by SupraSet, consumed here as data. */
export const SUPRADOC_CONFIG = {
  maxListLimit: 200, defaultListLimit: 20,
  defaultFormats: ["pdf","json","markdown"] as const,
  assetTypes: ["screener","options","research","opportunity-hunt","goal-screen","discovery"] as const,
} as const;
