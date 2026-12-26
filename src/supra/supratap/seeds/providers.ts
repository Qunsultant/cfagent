/**
 * Issue #7523 / #7827 item 1 — the ONE canonical provider/broker
 * definition list (SupraTap seeds home). Every broker is also a
 * provider (owner ruling 2026-12-14): a broker is ONE entry here
 * with kind "broker", never a second broker list elsewhere.
 * Census (code, 2026-12-18): 9 providers — 5 brokers +
 * 4 provider-only. Derived projections (never copies):
 * seed rows below, SupraReg catalogue broker/provider pickers,
 * data-provider contract ids/kinds, tenant identity maps, client
 * data-source options, vocabulary provider/broker axes, and the
 * trading broker catalogue/presentation/registry projections
 * (#7952: those modules derive, they define nothing). Execution
 * facts (credential kind, paper mode, operation support, copilot,
 * status vocabulary, credential guidance, presentation copy) live
 * ONCE in each broker's `execution` block here.
 *
 * `adapterBacked`: a data-provider adapter exists in this build
 * (selectable as tenant data provider). `executionAdapter`: a
 * trading platform is registered (selectable as tenant broker).
 * Lifecycle at seed time (#8547, owner ruling 2026-12-24:
 * providers enabled all the time, the platform must work on a
 * fresh DB): adapter-backed entries seed "enabled" with the flag
 * on so the registry gate resolves immediately after seeding;
 * registered-only entries seed "registered", enabled=false —
 * visible in the census/pickers, never silently selectable for a
 * capability no adapter serves.
 */
/**
 * Provider seed-row input shape (seed-owned, leaf): the provider
 * configuration port re-exports this type; seeds never import the
 * port/adapter graph, so this definition list stays a leaf.
 */
export type ProviderLifecycleState =
  "registered" | "configured" | "verified" | "enabled" | "disabled" | "deprovisioned";

export interface ProviderConfigInput {
  id: string;
  adapterKind: string;
  lifecycleState?: ProviderLifecycleState;
  enabled?: boolean;
  precedence: number;
  credentialRef?: string | null;
  config?: Record<string, unknown>;
}

export type ProviderDefinitionId =
  | "alpaca"
  | "etrade"
  | "public"
  | "yahoo"
  | "nasdaq"
  | "tastytrade"
  | "ibkr"
  | "ishares"
  | "wikipedia";

export type BrokerDefinitionId = "alpaca" | "etrade" | "public" | "tastytrade" | "ibkr";
export type ExecutionBrokerId = "alpaca" | "etrade" | "public" | "tastytrade";
export type AdapterProviderId = "alpaca" | "etrade" | "public" | "yahoo" | "nasdaq";
/** Providers declaring the stockScreen capability (#8016). */
export type StockScreenProviderId = "alpaca" | "etrade" | "public" | "yahoo";
export type BrokerCredentialKind =
  "oauth1_per_login" | "api_key_pair" | "personal_token" | "oauth2_refresh_token";
export type BrokerAssetClass = "equity" | "options";
export type BrokerOperation =
  | "quote"
  | "detailedQuote"
  | "accounts"
  | "positions"
  | "positionLots"
  | "optionChains"
  | "optionExpireDates"
  | "portfolioRisk"
  | "optionsScanner"
  | "ivHistory"
  | "orderPreview"
  | "orderPlace"
  | "marketScreening"
  | "orderHistory"
  | "accountActivity"
  | "alerts"
  | "watchlists"
  | "orderCancel"
  | "optionsDiscovery";
export type BrokerProtocol =
  | "etrade_oauth_rest"
  | "alpaca_rest_v2"
  | "mcp_json_rpc"
  | "tastytrade_oauth2_rest"
  | "sandbox_simulated";
export type BrokerStatusMode =
  "live_oauth" | "paper_api" | "live_api" | "mcp_remote" | "simulated_engine" | "sandbox_api";
export interface BrokerCopilotCapability {
  readonly supported: boolean;
  readonly autonomousCycle: boolean;
  readonly bracketOrders: "native" | "preview" | "none";
  readonly percentBrackets: boolean;
  readonly barsProvider: "alpaca" | "yfinance" | "hybrid";
  readonly tools: {
    readonly quote: string;
    readonly preview: string;
    readonly place: string;
    readonly orders: string | null;
    readonly cancel: string | null;
  };
}
/** How a broker is named on a surface (#3417); label = displayName. */
export interface BrokerPresentationDefinition {
  readonly icon: string;
  readonly deskName: string;
  readonly deskAgentName: string;
  readonly botName: string;
  readonly modeBadge: Readonly<Record<"paper" | "live", string>>;
  readonly modeWord: Readonly<Record<"paper" | "live", string>>;
  readonly modeShort: Readonly<Record<"paper" | "live", string>>;
  readonly sessionCopy: Readonly<Record<"paper" | "live", string>>;
}
/** Execution facts for a broker with a registered trading platform. */
export interface BrokerExecutionDefinition {
  readonly credentialKind: BrokerCredentialKind;
  readonly assetClasses: readonly BrokerAssetClass[];
  readonly paperMode: boolean;
  readonly tradingTypeForEnvironment: Readonly<Record<"paper" | "live", "paper" | "live">>;
  readonly supports: Readonly<Record<BrokerOperation, boolean>>;
  readonly statusVocabulary: {
    readonly protocol: BrokerProtocol;
    readonly mode: Readonly<Record<"paper" | "live", BrokerStatusMode>>;
    readonly environment: Readonly<Record<"paper" | "live", "paper" | "live">>;
  };
  readonly copilot: BrokerCopilotCapability;
  readonly guidance: {
    readonly envNames: Readonly<Record<"paper" | "live", readonly string[]>>;
    readonly summary: string;
  };
  readonly presentation: BrokerPresentationDefinition;
}
/** Registry facts for a broker with no execution adapter (read-only). */
export interface BrokerRegistryOnlyDefinition {
  readonly label: string;
  readonly icon: string;
  readonly credentialKind: BrokerCredentialKind;
  readonly modes: readonly ("paper" | "live")[];
  readonly assetTypes: readonly string[];
  readonly capabilities: Readonly<Partial<Record<BrokerOperation, boolean>>>;
}

export interface ProviderDefinition {
  id: ProviderDefinitionId;
  displayName: string;
  kind: "broker" | "pure";
  adapterKind: string;
  lifecycleState: "registered" | "configured" | "enabled";
  precedence: number;
  credentialRef: string | null;
  config: Record<string, unknown>;
  /** Catalogue capability summary (picker metadata). */
  capability: string;
  /** Picker short name when it differs from displayName (#7827). */
  shortName?: string;
  /** Broker-picker capability summary (brokers only, #7827). */
  brokerCapability?: string;
  description: string;
  adapterBacked: boolean;
  executionAdapter: boolean;
  execution?: BrokerExecutionDefinition;
  registryOnly?: BrokerRegistryOnlyDefinition;
}

export const PROVIDER_DEFINITIONS: readonly ProviderDefinition[] = [
  {
    id: "alpaca",
    displayName: "Alpaca",
    kind: "broker",
    adapterKind: "alpaca-market-data",
    lifecycleState: "enabled",
    precedence: 1, // paper precedence (owner 2026-12-14, #7743)
    credentialRef: "env:ALPACA_API_KEY",
    config: { dataUrl: "https://data.alpaca.markets" },
    capability: "quotes+optionsChains+historicalBars+news+stockScreen",
    brokerCapability: "trading+quotes+optionsChains",
    description: "Broker and market-data provider; paper mode has platform precedence.",
    adapterBacked: true,
    executionAdapter: true,
    execution: {
      credentialKind: "api_key_pair",
      assetClasses: ["equity", "options"],
      paperMode: true,
      tradingTypeForEnvironment: {
        paper: "paper",
        live: "live",
      },
      supports: {
        quote: true,
        detailedQuote: true,
        accounts: true,
        positions: true,
        positionLots: true,
        portfolioRisk: true,
        optionChains: true,
        optionExpireDates: true,
        orderPreview: true,
        orderPlace: true,
        marketScreening: true,
        optionsScanner: true,
        ivHistory: true,
        orderHistory: true,
        accountActivity: true,
        alerts: false,
        watchlists: true,
        orderCancel: true,
        optionsDiscovery: true,
      },
      statusVocabulary: {
        protocol: "alpaca_rest_v2",
        mode: {
          paper: "paper_api",
          live: "live_api",
        },
        environment: {
          paper: "paper",
          live: "live",
        },
      },
      copilot: {
        supported: true,
        autonomousCycle: true,
        bracketOrders: "native",
        percentBrackets: true,
        barsProvider: "alpaca",
        tools: {
          quote: "alpaca_get_quote",
          preview: "alpaca_preview_order",
          place: "alpaca_place_order",
          orders: "alpaca_orders",
          cancel: "alpaca_cancel_bracket_ladder",
        },
      },
      guidance: {
        envNames: {
          paper: ["ALPACA_PAPER_API_KEY", "ALPACA_PAPER_SECRET_KEY", "ALPACA_PAPER_URL"],
          live: ["ALPACA_LIVE_API_KEY", "ALPACA_LIVE_SECRET_KEY", "ALPACA_LIVE_URL"],
        },
        summary:
          "Alpaca signs in with an API key pair for the selected trading type. The key and secret are entered once by the user \u2014 the server verifies them against Alpaca before storing, and the secret is never shown again.",
      },
      presentation: {
        icon: "\ud83e\udd99",
        deskName: "Alpaca Voice Trading Desk",
        deskAgentName: "Alpaca Voice Desk",
        botName: "AlpacaAgent",
        modeBadge: {
          paper: "PAPER TRADING",
          live: "LIVE TRADING",
        },
        modeWord: {
          paper: "Paper trading",
          live: "Live trading",
        },
        modeShort: {
          paper: "Paper",
          live: "Live",
        },
        sessionCopy: {
          paper: "API key pair verified for paper trading.",
          live: "API key pair verified for live trading.",
        },
      },
    },
  },
  {
    id: "etrade",
    displayName: "E*TRADE",
    kind: "broker",
    adapterKind: "etrade-service",
    lifecycleState: "enabled",
    precedence: 2,
    credentialRef: "sessionstore:etrade:token",
    config: { tokenNamespace: "etrade", environments: ["TEST", "PROD"] },
    capability: "quotes+optionsChains+stockScreen",
    brokerCapability: "trading+quotes+optionsChains",
    description: "Broker and data provider (OAuth per user).",
    adapterBacked: true,
    executionAdapter: true,
    execution: {
      credentialKind: "oauth1_per_login",
      assetClasses: ["equity", "options"],
      paperMode: true,
      tradingTypeForEnvironment: {
        paper: "paper",
        live: "live",
      },
      supports: {
        quote: true,
        detailedQuote: true,
        accounts: true,
        positions: true,
        positionLots: true,
        portfolioRisk: true,
        optionChains: true,
        optionExpireDates: true,
        orderPreview: true,
        orderPlace: true,
        marketScreening: true,
        optionsScanner: true,
        ivHistory: true,
        orderHistory: true,
        accountActivity: true,
        alerts: true,
        watchlists: true,
        orderCancel: true,
        optionsDiscovery: true,
      },
      statusVocabulary: {
        protocol: "etrade_oauth_rest",
        mode: {
          paper: "sandbox_api",
          live: "live_oauth",
        },
        environment: {
          paper: "paper",
          live: "live",
        },
      },
      copilot: {
        supported: true,
        autonomousCycle: true,
        bracketOrders: "preview",
        percentBrackets: true,
        barsProvider: "yfinance",
        tools: {
          quote: "etrade_get_quote",
          preview: "etrade_preview_order",
          place: "etrade_execute_order",
          orders: "etrade_orders",
          cancel: "etrade_cancel_order",
        },
      },
      guidance: {
        envNames: {
          paper: [],
          live: [],
        },
        summary:
          "E*TRADE signs in with OAuth 1.0a per user: authorize once, then enter the PIN E*TRADE issues. Tokens expire daily (Eastern) and renew from the hub.",
      },
      presentation: {
        icon: "\u26a1",
        deskName: "E*TRADE Voice Trading Desk",
        deskAgentName: "E*TRADE Voice Desk",
        botName: "ETradeAgent",
        modeBadge: {
          paper: "PAPER TRADING SANDBOX",
          live: "LIVE BROKERAGE",
        },
        modeWord: {
          paper: "Paper sandbox",
          live: "Live execution",
        },
        modeShort: {
          paper: "Sandbox",
          live: "Live",
        },
        sessionCopy: {
          paper: "Access token active until midnight Eastern Time.",
          live: "Access token active until midnight Eastern Time.",
        },
      },
    },
  },
  {
    id: "public",
    displayName: "Public.com",
    kind: "broker",
    adapterKind: "public",
    lifecycleState: "registered",
    precedence: 3,
    credentialRef: null,
    config: {},
    capability: "quotes+optionsChains+historicalBars+stockScreen",
    brokerCapability: "trading",
    description: "Broker descriptor; adapter pending.",
    adapterBacked: true,
    executionAdapter: true,
    execution: {
      credentialKind: "personal_token",
      assetClasses: ["equity", "options"],
      paperMode: false,
      tradingTypeForEnvironment: {
        paper: "paper",
        live: "live",
      },
      supports: {
        quote: true,
        detailedQuote: true,
        accounts: true,
        positions: true,
        positionLots: true,
        portfolioRisk: true,
        optionChains: true,
        optionExpireDates: true,
        orderPreview: true,
        orderPlace: true,
        marketScreening: true,
        optionsScanner: true,
        ivHistory: true,
        orderHistory: true,
        accountActivity: true,
        alerts: false,
        watchlists: false,
        orderCancel: true,
        optionsDiscovery: true,
      },
      statusVocabulary: {
        protocol: "mcp_json_rpc",
        mode: {
          paper: "mcp_remote",
          live: "mcp_remote",
        },
        environment: {
          paper: "paper",
          live: "live",
        },
      },
      copilot: {
        supported: true,
        autonomousCycle: true,
        bracketOrders: "native",
        percentBrackets: true,
        barsProvider: "hybrid",
        tools: {
          quote: "public_get_quote",
          preview: "public_preview_order",
          place: "public_place_order",
          orders: "public_orders",
          cancel: "public_cancel_order",
        },
      },
      guidance: {
        envNames: {
          paper: [],
          live: [],
        },
        summary:
          "Public.com signs in with a personal access token: create one on the API settings page of your Public account and paste it here. The server verifies it against Public's MCP server before storing, and the token is never shown again.",
      },
      presentation: {
        icon: "\ud83c\udf10",
        deskName: "Public.com Voice Trading Desk",
        deskAgentName: "Public.com Voice Desk",
        botName: "PublicAgent",
        modeBadge: {
          paper: "PREVIEW ONLY \u2014 NO PAPER TRADING",
          live: "LIVE TRADING",
        },
        modeWord: {
          paper: "Preview only",
          live: "Live trading",
        },
        modeShort: {
          paper: "Preview",
          live: "Live",
        },
        sessionCopy: {
          paper:
            "Personal access token active \u2014 no paper trading on Public.com; orders place only in live mode.",
          live: "Personal access token active; orders place with real money.",
        },
      },
    },
  },
  {
    id: "yahoo",
    displayName: "Yahoo Finance",
    kind: "pure",
    adapterKind: "yahoo-finance",
    lifecycleState: "enabled",
    precedence: 4,
    credentialRef: null,
    config: {},
    capability: "quotes+historicalBars+fundamentals+news+stockScreen",
    description: "Bars, fundamentals, news; no trading.",
    adapterBacked: true,
    executionAdapter: false,
  },
  {
    id: "nasdaq",
    displayName: "Nasdaq Listings",
    kind: "pure",
    adapterKind: "nasdaq-listings",
    lifecycleState: "enabled",
    precedence: 5,
    credentialRef: null,
    config: {},
    capability: "screenUniverse+listings",
    description: "Listings and screen universe; no trading.",
    adapterBacked: true,
    executionAdapter: false,
  },
  {
    id: "tastytrade",
    displayName: "Tastytrade",
    kind: "broker",
    adapterKind: "tastytrade-market-data",
    lifecycleState: "registered",
    precedence: 6,
    credentialRef: null,
    config: {},
    capability: "quotes",
    shortName: "tastytrade",
    brokerCapability: "trading+quotes",
    description: "Broker and data provider.",
    adapterBacked: false,
    executionAdapter: true,
    execution: {
      credentialKind: "oauth2_refresh_token",
      assetClasses: ["equity", "options"],
      paperMode: true,
      tradingTypeForEnvironment: {
        paper: "paper",
        live: "live",
      },
      supports: {
        quote: true,
        detailedQuote: true,
        accounts: true,
        positions: true,
        positionLots: false,
        portfolioRisk: false,
        optionChains: false,
        optionExpireDates: false,
        orderPreview: true,
        orderPlace: true,
        marketScreening: true,
        optionsScanner: false,
        ivHistory: false,
        orderHistory: true,
        accountActivity: false,
        alerts: false,
        watchlists: false,
        orderCancel: true,
        optionsDiscovery: false,
      },
      statusVocabulary: {
        protocol: "tastytrade_oauth2_rest",
        mode: {
          paper: "paper_api",
          live: "live_api",
        },
        environment: {
          paper: "paper",
          live: "live",
        },
      },
      copilot: {
        supported: false,
        autonomousCycle: false,
        bracketOrders: "none",
        percentBrackets: false,
        barsProvider: "yfinance",
        tools: {
          quote: "",
          preview: "",
          place: "",
          orders: null,
          cancel: null,
        },
      },
      guidance: {
        envNames: {
          paper: [
            "TASTYTRADE_PAPER_CLIENT_SECRET",
            "TASTYTRADE_PAPER_REFRESH_TOKEN",
            "TASTYTRADE_PAPER_URL",
          ],
          live: [
            "TASTYTRADE_LIVE_CLIENT_SECRET",
            "TASTYTRADE_LIVE_REFRESH_TOKEN",
            "TASTYTRADE_LIVE_URL",
          ],
        },
        summary:
          "Tastytrade signs in with an OAuth2 personal refresh-token grant (client secret + refresh token) for the selected trading type, verified against /customers/me/accounts before storing.",
      },
      presentation: {
        icon: "\ud83c\udf52",
        deskName: "Tastytrade Voice Trading Desk",
        deskAgentName: "Tastytrade Voice Desk",
        botName: "TastytradeAgent",
        modeBadge: {
          paper: "PAPER SANDBOX",
          live: "LIVE TRADING",
        },
        modeWord: {
          paper: "Paper sandbox",
          live: "Live trading",
        },
        modeShort: {
          paper: "Sandbox",
          live: "Live",
        },
        sessionCopy: {
          paper: "OAuth2 refresh-token session active for Tastytrade certification sandbox.",
          live: "OAuth2 refresh-token session active for Tastytrade live trading.",
        },
      },
    },
  },
  {
    id: "ibkr",
    displayName: "IBKR",
    kind: "broker",
    adapterKind: "ibkr-mcp-market-data",
    lifecycleState: "registered",
    precedence: 7,
    credentialRef: null,
    config: {},
    capability: "quotes",
    brokerCapability: "trading",
    description: "Interactive Brokers via hosted MCP; broker registration.",
    adapterBacked: false,
    executionAdapter: false,
    registryOnly: {
      label: "Interactive Brokers",
      icon: "\ud83c\udfdb\ufe0f",
      credentialKind: "oauth2_refresh_token",
      modes: ["live"],
      assetTypes: ["stock", "options", "forex"],
      capabilities: {
        quote: true,
        accounts: true,
        positions: true,
        orderHistory: true,
        accountActivity: true,
      },
    },
  },
  {
    id: "ishares",
    displayName: "iShares",
    kind: "pure",
    adapterKind: "ishares-holdings",
    lifecycleState: "enabled",
    precedence: 8,
    credentialRef: null,
    config: {},
    capability: "holdings+screenUniverse",
    description: "ETF holdings and universes; no trading.",
    adapterBacked: false,
    executionAdapter: false,
  },
  {
    id: "wikipedia",
    displayName: "Wikipedia",
    kind: "pure",
    adapterKind: "wikipedia-index-tables",
    lifecycleState: "enabled",
    precedence: 9,
    credentialRef: null,
    config: {},
    capability: "reference",
    description: "Reference/index constituents; no trading.",
    adapterBacked: false,
    executionAdapter: false,
  },
];

/** Broker definitions, precedence order (brokers are providers). */
export const BROKER_DEFINITIONS: readonly ProviderDefinition[] = PROVIDER_DEFINITIONS.filter(
  (d) => d.kind === "broker",
);

/** Seed rows derived from the one definition list (9 rows). */
export type ProviderSeedId = ProviderDefinitionId;

export interface ProviderSeedRow extends Omit<ProviderConfigInput, "id"> {
  id: ProviderSeedId;
  datasets: readonly string[];
}

const PROVIDER_DATASETS: Record<ProviderDefinitionId, readonly string[]> = {
  alpaca: ["quotes", "optionsChains", "historicalBars"],
  etrade: ["quotes", "optionsChains"],
  public: ["quotes"],
  yahoo: ["historicalBars", "fundamentals", "news"],
  nasdaq: ["screenUniverse", "listings"],
  tastytrade: ["quotes", "optionsChains"],
  ibkr: ["quotes"],
  ishares: ["holdings", "screenUniverse"],
  wikipedia: ["reference", "screenUniverse"],
};

/** All nine seed rows derived from the one definition list (#8547 lifecycle). */
export const ALL_PROVIDER_SEEDS: readonly ProviderSeedRow[] = PROVIDER_DEFINITIONS.map((d) => ({
  id: d.id,
  adapterKind: d.adapterKind,
  lifecycleState: d.lifecycleState,
  enabled: d.lifecycleState === "enabled",
  datasets: PROVIDER_DATASETS[d.id],
  precedence: d.precedence,
  credentialRef: d.credentialRef,
  config: d.config,
}));

export const DEFAULT_PROVIDER_SEEDS: readonly ProviderConfigInput[] = ALL_PROVIDER_SEEDS;
