/**
 * Issue #8059 — the broker seed file: the ONE canonical list of the five
 * brokers, separate from the provider list (supratap/seeds/providers.ts).
 * A broker holds the account and executes; its data feed is a provider
 * row in SupraTap. Same company, two rows, never merged.
 *
 * Modes/account types are evidenced by src/trading/brokerCatalog.ts
 * (alpaca/etrade/tastytrade paper+live, public live-only #4649);
 * ibkr is a registered descriptor (hosted MCP, no catalog entry yet).
 * NOTHING is seeded enabled; human approval before trade is invariant.
 * Credential references only, never values (SupraSec owns secrets).
 */
export type BrokerSeedId = "alpaca" | "etrade" | "public" | "tastytrade" | "ibkr";

export interface BrokerSeedRow {
  id: BrokerSeedId;
  adapterKind: string;
  lifecycleState: "configured" | "registered";
  enabled: false;
  precedence: number;
  accountTypes: readonly string[];
  modes: readonly ("paper" | "live")[];
  credentialRef: string | null;
  humanApprovalBeforeTrade: true;
  config: Record<string, unknown>;
}

export const BROKER_SEEDS: readonly BrokerSeedRow[] = [
  {
    id: "alpaca",
    adapterKind: "alpaca-trading",
    lifecycleState: "configured",
    enabled: false,
    precedence: 1,
    accountTypes: ["stock", "options"],
    modes: ["paper", "live"],
    credentialRef: "env:ALPACA_API_KEY",
    humanApprovalBeforeTrade: true,
    config: {},
  },
  {
    id: "etrade",
    adapterKind: "etrade-trading",
    lifecycleState: "configured",
    enabled: false,
    precedence: 2,
    accountTypes: ["stock", "options"],
    modes: ["paper", "live"],
    credentialRef: "sessionstore:etrade:token",
    humanApprovalBeforeTrade: true,
    config: { tokenNamespace: "etrade", environments: ["TEST", "PROD"] },
  },
  {
    id: "public",
    adapterKind: "public-trading",
    lifecycleState: "registered",
    enabled: false,
    precedence: 3,
    accountTypes: ["stock", "options"],
    modes: ["live"], // no paper mode (#4649)
    credentialRef: null, // personal token reference lands with adapter slice
    humanApprovalBeforeTrade: true,
    config: {},
  },
  {
    id: "tastytrade",
    adapterKind: "tastytrade-trading",
    lifecycleState: "configured",
    enabled: false,
    precedence: 4,
    accountTypes: ["stock", "options"],
    modes: ["paper", "live"],
    credentialRef: "sessionstore:tastytrade:cred",
    humanApprovalBeforeTrade: true,
    config: { credentialNamespace: "tastytrade" },
  },
  {
    id: "ibkr",
    adapterKind: "ibkr-mcp-trading",
    lifecycleState: "registered",
    enabled: false,
    precedence: 5,
    accountTypes: ["stock", "options"],
    modes: ["live"],
    credentialRef: "oauth:ibkr",
    humanApprovalBeforeTrade: true,
    config: {},
  },
];
