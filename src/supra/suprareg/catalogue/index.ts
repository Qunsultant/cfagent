/**
 * Issue #7743 — the ONE platform catalogue (SupraReg), split per
 * picker kind under catalogue/. Canonical entry: id + short name +
 * description + capability + lifecycle + precedence. Consumers select
 * by id; ids travel in the one PlatformContext, job definitions and
 * capability routes. No consumer hardcodes its own list.
 * Owner rulings (2026-12-14): every broker is also a provider;
 * yahoo/nasdaq/wikipedia/ishares provider-only; Alpaca paper precedence.
 */
import { ACCOUNT_TYPES } from "./accountTypes";
import { ASSET_TYPES } from "./assetTypes";
import { BROKERS } from "./brokers";
import { CHANNELS, DELIVER_CHANNEL_IDS, type DeliverChannelId } from "./channels";
import { HORIZONS } from "./horizons";
import { INDEXES } from "./indexes";
import { JOBS } from "./jobs";
import { MODES } from "./modes";
import { NAV_SURFACES } from "./navSurfaces.generated";
import { PATTERNS } from "./patterns";
import { PROVIDERS } from "./providers";
import { REPORT_FORMATS } from "./reportFormats";
import { RESEARCH_SERVICES } from "./researchServices";
import { SECTORS } from "./sectors";
import { SESSIONS } from "./sessions";
import { STRATEGIES } from "./strategies";
import { TIER_PLANS } from "./tierPlans";
import type { PickerEntry, PickerKind } from "./types";
export type { DeliverChannelId };
import { UNIVERSES } from "./universes";

export * from "./types";
export * from "./operations"; // #7793 operation declaration shape (pure; aggregator is server-only)
export * from "./capabilities";
export * from "./vocabulary";
export { BROKER_MODES_BY_ID, type BrokerSlug } from "./brokers";
export {
  BROKER_MODES, SCREENER_DATA_MODES, SCREEN_MODES,
  type BrokerModeId, type ModeEntry, type ScreenerDataModeId, type ScreenModeId,
} from "./modes";
export { STOCK_SCREEN_PROVIDER_IDS, type ProviderSlug, type StockScreenProviderId } from "./providers";
export { SECTOR_GICS_NAME, SECTOR_IDS, type SectorId, type SectorSlug } from "./sectors";
export type { UniverseSlug } from "./universes";
export * from "./routes";
export { DUTY_ROSTER, MANUAL_APPROVAL_ENABLED, REVIEW_OWNERS, type DutyRoster, type ReviewOwnerEntry } from "./definition/reviewOwners"; // #9007 review-owner registry, one definition
export * from "./serviceDefaults";
export { NAV_SURFACES, type NavSurfaceEntry } from "./navSurfaces.generated";
export * from "./screenerPresets"; // #8015 default preset definitions
export {
  ACCOUNT_TYPES, ASSET_TYPES, BROKERS, CHANNELS, DELIVER_CHANNEL_IDS, HORIZONS, INDEXES, JOBS,
  MODES, PATTERNS, PROVIDERS, REPORT_FORMATS, RESEARCH_SERVICES, SECTORS,
  SESSIONS, STRATEGIES, TIER_PLANS, UNIVERSES,
};

export const PLATFORM_CATALOGUE: readonly PickerEntry[] = [
  ...BROKERS, ...PROVIDERS, ...CHANNELS, ...MODES, ...UNIVERSES, ...INDEXES,
  ...SECTORS, ...JOBS, ...PATTERNS, ...STRATEGIES, ...RESEARCH_SERVICES,
  ...ASSET_TYPES, ...ACCOUNT_TYPES, ...SESSIONS, ...HORIZONS,
  ...REPORT_FORMATS, ...TIER_PLANS, ...NAV_SURFACES,
];

export function pickerEntries(kind: PickerKind): PickerEntry[] {
  return PLATFORM_CATALOGUE.filter((x) => x.kind === kind)
    .sort((a, b) => a.precedence - b.precedence);
}

export function pickerEntry(kind: PickerKind, id: string): PickerEntry | null {
  return PLATFORM_CATALOGUE.find((x) => x.kind === kind && x.id === id) ?? null;
}
