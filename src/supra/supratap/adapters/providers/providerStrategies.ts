/**
 * Provider strategy registry (#8046, #7553): the seed row is the
 * parameter. Each adapterKind from the one canonical seed list
 * (seeds/providers.ts) resolves to the strategy home that implements
 * it; precedence is read from the seed, never restated. Adding a
 * provider = seed row + adapter folder, no job/engine change.
 * Deterministic only: no agent, no Durable Object.
 */
import { DEFAULT_PROVIDER_SEEDS } from "../../seeds/providers";

export interface ProviderStrategy {
  providerId: string;
  adapterKind: string;
  precedence: number;
  home: string;
}

const HOMES: Record<string, string> = {
  public: "src/supra/supratap/adapters/providers/public/publicData.ts",
  "yahoo-finance": "src/supra/supratap/adapters/providers/yahoo/yahooDataMode.ts",
  "nasdaq-listings": "src/supra/supratap/adapters/providers/nasdaq/nasdaqListings.ts",
};

export const SUPRATAP_PROVIDER_STRATEGIES: Readonly<Record<string, ProviderStrategy>> =
  Object.freeze(
    Object.fromEntries(
      DEFAULT_PROVIDER_SEEDS.filter((s) => s.adapterKind in HOMES).map((s) => [
        s.adapterKind,
        Object.freeze({
          providerId: s.id,
          adapterKind: s.adapterKind,
          precedence: s.precedence,
          home: HOMES[s.adapterKind],
        }),
      ]),
    ),
  );
