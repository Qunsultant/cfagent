/**
 * #7827 item 1 — provider picker DERIVED from the one provider
 * definition list (SupraTap seeds). Capability tokens are drawn
 * from ./capabilities.ts; a provider that may serve a stock-screen
 * run declares the `stockScreen` capability on its definition.
 */
import { picker, type PickerEntry } from "./types";
import { providerCapabilities } from "./capabilities";
import {
  PROVIDER_DEFINITIONS,
  type ProviderDefinitionId,
  type StockScreenProviderId,
} from "@supra/tap/seed-definitions";

export type { StockScreenProviderId };

export const PROVIDERS: readonly PickerEntry[] = PROVIDER_DEFINITIONS.map((d) =>
  picker(
    "provider",
    d.id,
    d.shortName ?? d.displayName,
    d.description,
    d.capability,
    d.precedence,
    d.lifecycleState === "registered" ? "registered" : "configured",
  ),
);

export type ProviderSlug = ProviderDefinitionId;

/** Providers declaring the stockScreen capability, in precedence order. */
export const STOCK_SCREEN_PROVIDER_IDS: readonly StockScreenProviderId[] = PROVIDERS.filter(
  (provider) => providerCapabilities(provider).includes("stockScreen"),
).map((provider) => provider.id as StockScreenProviderId);
