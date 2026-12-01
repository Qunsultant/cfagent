import adDisplayConfig from "./ad-display.config.json";

export interface AdBannerConfig {
  /** Master switch: whether any ads or sponsor banners are shown in workspace tabs (defaults to false for a clean UI) */
  enabled: boolean;
  /** Whether the top sponsor spotlight banner (e.g. Flagship Partner) is enabled */
  showSponsorSpotlight: boolean;
  /** Whether the external ad network monetization banner strip is enabled */
  showAdNetworkStrip: boolean;
  /** Whether embedded Google AdSense units are enabled */
  showGoogleAdUnits: boolean;
  /** Issue #6974 (S2): whether embedded Amazon APS units are enabled */
  showAmazonAdUnits: boolean;
  /** Per-tab ad visibility permissions */
  tabVisibility: Record<string, boolean>;
}

/**
 * Server-resolved ad allowance (issue #2022). Mirrors the shape
 * returned by GET /api/ads/banner-config, which resolves it from the
 * caller's verified tier in src/services/adsTier.ts. The client ANDs
 * each surface with the local preference: the server can suppress, it
 * never forces ads on — a Free user who opted out locally stays
 * opted out.
 */
export interface ServerAdsConfig {
  tier: "Free" | "Subscribed";
  adsAllowed: boolean;
  googleUnitsAllowed: boolean;
  /** Issue #6974 (S2): Amazon APS units follow the same server-side tier rule. */
  amazonUnitsAllowed: boolean;
  sponsorSpotlightAllowed: boolean;
  adNetworkStripAllowed: boolean;
  /**
   * Issue #6975 (S1): the platform AdSense publisher ID + per-format
   * slot IDs, from the server ads config (environment.config.json
   * `ads` section). Optional: absent on older cached responses and
   * in tests constructing the shape by hand.
   */
  googlePublisherId?: string;
  googleAdSlots?: Record<string, string>;
  /**
   * Issue #6974 (S2): the platform APS publisher ID + per-format
   * slot IDs, same shape and same optionality as the AdSense pair.
   */
  amazonPublisherId?: string;
  amazonAdSlots?: Record<string, string>;
  /**
   * Issue #6976 (S3): the platform Associates tracking ID, same
   * shape and same optionality as the AdSense/APS pairs. The client
   * builds tagged Amazon links from it; empty/absent means no tag
   * renders anywhere.
   */
  associatesTrackingId?: string;
}

/**
 * Apply the server ad config to the local preference. A null server
 * config (fetch pending or failed) leaves local preference untouched:
 * the server ad LISTS are the enforcement boundary (a suppressed
 * caller gets empty lists), and this display override must not hide
 * a Free user's ads on a transient fetch failure.
 */
export function applyServerAdsConfig(
  local: AdBannerConfig,
  server: ServerAdsConfig | null,
): AdBannerConfig {
  if (!server) return local;
  return {
    ...local,
    enabled: local.enabled && server.adsAllowed,
    showSponsorSpotlight: local.showSponsorSpotlight && server.sponsorSpotlightAllowed,
    showAdNetworkStrip: local.showAdNetworkStrip && server.adNetworkStripAllowed,
    showGoogleAdUnits: local.showGoogleAdUnits && server.googleUnitsAllowed,
    showAmazonAdUnits: local.showAmazonAdUnits && server.amazonUnitsAllowed,
    tabVisibility: Object.fromEntries(
      Object.keys(local.tabVisibility).map((tab) => [tab, local.tabVisibility[tab] && server.adsAllowed]),
    ),
  };
}

export const DEFAULT_AD_BANNER_CONFIG: AdBannerConfig = {
  enabled: false,
  showSponsorSpotlight: false,
  showAdNetworkStrip: false,
  showGoogleAdUnits: false,
  showAmazonAdUnits: false,
  tabVisibility: {
    ...adDisplayConfig,
  },
};

const STORAGE_KEY_MASTER = "cfagent_ads_master_enabled";
const STORAGE_KEY_CONFIG = "cfagent_ads_banner_config";

export function getStoredAdBannerConfig(): AdBannerConfig {
  if (typeof window === "undefined") return DEFAULT_AD_BANNER_CONFIG;
  try {
    const rawMaster = localStorage.getItem(STORAGE_KEY_MASTER);
    const masterEnabled = rawMaster !== null ? rawMaster === "true" : false;

    const rawConfig = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (rawConfig) {
      const parsed = JSON.parse(rawConfig);
      return {
        ...DEFAULT_AD_BANNER_CONFIG,
        ...parsed,
        enabled: masterEnabled,
        tabVisibility: {
          ...DEFAULT_AD_BANNER_CONFIG.tabVisibility,
          ...(parsed.tabVisibility || {}),
        },
      };
    }
    return {
      ...DEFAULT_AD_BANNER_CONFIG,
      enabled: masterEnabled,
    };
  } catch {
    return DEFAULT_AD_BANNER_CONFIG;
  }
}

export function saveStoredAdBannerConfig(config: AdBannerConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY_MASTER, String(config.enabled));
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
    window.dispatchEvent(
      new CustomEvent("cfagent-ad-config-changed", {
        detail: config,
      })
    );
  } catch {
    // Ignore storage errors
  }
}
