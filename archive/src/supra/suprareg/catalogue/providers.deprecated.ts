// superseded-by: src/supra/suprareg/catalogue/providers.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7827 item 1 — provider picker DERIVED from the one provider/broker
 * definition list (SupraTap seeds); never a second literal list.
 * #8016: capability tokens are drawn from ./capabilities.ts; a provider
 * that may serve a stock-screen run declares the `stockScreen`
 * capability on its seed definition, and the stock-screen provider
 * list derives from that declaration. */
import { PROVIDER_DEFINITIONS } from "../../supratap/seeds/providers";
import { picker, type PickerEntry } from "./types";
import { providerCapabilities } from "./capabilities";

export const PROVIDERS: readonly PickerEntry[] = PROVIDER_DEFINITIONS.map((d) =>
  picker("provider", d.id, d.displayName, d.description, d.capability,
    d.precedence, d.lifecycleState === "registered" ? "registered" : "configured"),
);

export type ProviderSlug = (typeof PROVIDER_DEFINITIONS)[number]["id"];

/** Ids of providers declaring the stockScreen capability. Type-level
 * spelling only — the runtime list below is derived from the seed
 * definitions and pinned equal to this type by
 * tests/vocabulary_singularity_8016.test.ts. */
export type StockScreenProviderId = "alpaca" | "etrade" | "public" | "yahoo";

/** Providers declaring the stockScreen capability, in definition order. */
export const STOCK_SCREEN_PROVIDER_IDS: readonly StockScreenProviderId[] = PROVIDERS
  .filter((provider) => providerCapabilities(provider).includes("stockScreen"))
  .map((provider) => provider.id as StockScreenProviderId);
