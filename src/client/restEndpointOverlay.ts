/**
 * Issue #7056 (G2) — the REST explorer presentation overlay.
 *
 * This is the ONLY hand-written part of the explorer catalogue: the
 * curation (which routes the explorer shows, in which order) and the
 * presentation (category, title, description, sample invocation).
 * Everything else about an entry — method, path, authRequired — is
 * generated from the served OpenAPI spec by
 * src/supra/supraexp/restCatalogGenerator.ts, and
 * tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts fails the build if an
 * overlay entry does not resolve to a live spec operation.
 *
 * The `route` key is the join key (method + base path, no query
 * string — the spec path carries no query). `query` is the sample
 * query string the explorer runner appends (the route itself has no
 * query; the sample invocation does). `sampleBody`, `sampleCurl` and
 * `sampleResponse` are the runner's sample invocation, transcribed
 * from the retired hand-written catalogue.
 *
 * To add a route to the explorer: add one entry here (the route must
 * already be a live spec operation), then run
 * `npm run rest-catalog:gen` to regenerate
 * src/client/restEndpointsData.ts. To remove one: delete its entry
 * here and regenerate. Never edit the generated file by hand.
 */
export type RestEndpointCategory =
  | "Agents & NLQ"
  | "Payments & DIDs"
  | "Enterprise Data & Ledger"
  | "Monetization & Ads"
  | "Referrals & Community"
  | "System & Audit"
  | "Trading & E*TRADE"
  | "Market Data Research & Quoting";

export interface RestEndpointOverlayEntry {
  /** Join key: "METHOD /base/path" (no query string). */
  route: string;
  /** Stable explorer id (React key + selection identity — never rename). */
  id: string;
  category: RestEndpointCategory;
  title: string;
  description: string;
  /** Sample query string the runner appends to the spec path. */
  query?: string;
  sampleBody?: Record<string, any>;
  sampleCurl: string;
  /** Documented response shape (what a 200 response carries). Issue #325. */
  sampleResponse?: Record<string, any>;
}

export const REST_ENDPOINT_OVERLAY: RestEndpointOverlayEntry[] = [
  {
    route: "POST /api/chat",
    id: "api_chat",
    category: "Agents & NLQ",
    title: "Multi-Agent Conversation (synchronous reply)",
    description:
      "Runs one agentic chat turn on the canonical chat pipeline (AI decision routing across search, payments, tasks, and memory sub-agents) and returns the completed reply as JSON. True streaming remains available over the agent WebSocket chat; this route is explicit synchronous (streaming: false).",
    sampleBody: {
      messages: [{ role: "user", content: "What are the latest platform trading capabilities?" }],
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/chat \\
  -H "Content-Type: application/json" \\
  -d '{"messages":[{"role":"user","content":"Hello AI Assistant"}]}'`,
    sampleResponse: {
      reply: "The assistant's completed answer text for this turn.",
      route: {
        agent: "routed agent id (e.g. search, trading, research, payments, tasks, memory)",
        confidence: 0.93,
        reason: "judge routing rationale",
        needsConfirmation: false,
      },
      model: "Neural model identifier used for the turn",
      streaming: false,
    },
  },
  {
    route: "POST /api/nlq",
    id: "api_nlq",
    category: "Agents & NLQ",
    title: "Natural Language Query Engine",
    description:
      "Translates natural language questions into deterministic read-only business queries executed safely via typed repositories.",
    sampleBody: { query: "List all database tables and schema" },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/nlq \\
  -H "Content-Type: application/json" \\
  -d '{"query":"List all database tables and schema"}'`,
  },
  {
    route: "GET /api/schema/tables",
    id: "api_schema_tables",
    category: "Enterprise Data & Ledger",
    title: "List Enterprise Tables & Schema",
    description:
      "Returns schema metadata, column types, primary keys, and row counts for the relational tables.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/schema/tables`,
  },
  {
    route: "POST /api/schema/query",
    id: "api_schema_query",
    category: "Enterprise Data & Ledger",
    title: "Execute Table Data Query",
    description: "Queries rows from any database table with limit, offset, and keyword filtering.",
    sampleBody: { table: "mas_categories", limit: 10 },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/schema/query \\
  -H "Content-Type: application/json" \\
  -d '{"table":"mas_categories","limit":10}'`,
  },
  {
    route: "GET /api/categories",
    id: "api_categories_get",
    category: "Referrals & Community",
    title: "List Referral Categories",
    description:
      "Retrieves active partner categories sorted by priority order from taxonomy records.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/categories`,
  },
  {
    route: "POST /api/categories",
    id: "api_categories_post",
    category: "Referrals & Community",
    title: "Create Referral Category",
    description: "Creates a new category in the business taxonomy using the enterprise repository.",
    sampleBody: {
      name: "Web3 & Zero Knowledge",
      icon: "⚡",
      description: "Decentralized and ZK infrastructure",
      sortOrder: 6,
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/categories \\
  -H "Content-Type: application/json" \\
  -d '{"name":"Web3 & Zero Knowledge","icon":"⚡","description":"ZK tooling","sortOrder":6}'`,
  },
  {
    route: "GET /api/referrals",
    id: "api_referrals_get",
    category: "Referrals & Community",
    title: "List Referral Links",
    description:
      "Retrieves placed affiliate and referral links with click counters and referred signups.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/referrals`,
  },
  {
    route: "POST /api/referrals",
    id: "api_referrals_post",
    category: "Referrals & Community",
    title: "Publish Referral Link",
    description:
      "Publishes a new tool or platform referral link for user account with category attribution.",
    sampleBody: {
      title: "Algorithmic Market Data Pro",
      url: "https://example.com/market-pro?ref=team",
      category: "AI & Dev Tools",
      rewardText: "Get $10 in free API credits",
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/referrals \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Market Intelligence","url":"https://example.com/intel?ref=demo","category":"AI & Dev Tools","rewardText":"$10 credits"}'`,
  },
  {
    route: "GET /api/revenue",
    id: "api_revenue_get",
    category: "Monetization & Ads",
    title: "Platform Revenue Summary",
    description:
      "Computes multi-stream platform financials: ad network CPM/CPC, marketplace fees, payment transaction processing fees, net profit, and RPM.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/revenue`,
  },
  {
    route: "GET /api/external-ads",
    id: "api_external_ads_get",
    category: "Monetization & Ads",
    title: "List External Ad Network Units",
    description:
      "Queries active Google Ads, EthicalAds, Carbon Ads, and Direct sponsor placements with CPM/CPC rates and live earnings.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/external-ads`,
  },
  {
    route: "POST /api/external-ads",
    id: "api_external_ads_post",
    category: "Monetization & Ads",
    title: "Register Ad Network Unit",
    description:
      "Registers or updates a placement unit across Google Ads, EthicalAds, Carbon, or Direct sponsors.",
    sampleBody: {
      title: "Google Cloud Vertex AI GPUs",
      network: "google",
      placement: "header_leaderboard",
      tagline: "Deploy high-throughput inference",
      targetUrl: "https://cloud.google.com/vertex-ai",
      cpmRate: 24.5,
      cpcRate: 2.1,
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/external-ads \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Google Cloud Vertex AI","network":"google","placement":"header_leaderboard","tagline":"Fast GPUs","targetUrl":"https://cloud.google.com","cpmRate":24.5,"cpcRate":2.1}'`,
  },
  {
    route: "GET /api/payments/status",
    id: "api_payments_status",
    category: "Payments & DIDs",
    title: "Payment Gateways & DID Registry",
    description:
      "Returns connection status for Stripe, PayPal, and Lemon Squeezy with known Agent DIDs and User DID.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/payments/status`,
  },
  {
    route: "GET /api/payments/transactions",
    id: "api_payments_tx",
    category: "Payments & DIDs",
    title: "Transaction Ledger with DIDs",
    description:
      "Returns financial audit log with cryptographic DID attestation signatures, gateway references, and amounts.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/payments/transactions`,
  },
  {
    route: "POST /api/payments/create",
    id: "api_payments_create",
    category: "Payments & DIDs",
    title: "Draft Payment Intent",
    description:
      "Creates a payment intent across Stripe, PayPal, or Lemon Squeezy with verifiable Agent DID attestation.",
    sampleBody: {
      amount: 50.0,
      currency: "USD",
      customer: "Acme Logistics",
      gateway: "stripe",
      action: "charge",
      description: "1M Token Allowance",
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/payments/create \\
  -H "Content-Type: application/json" \\
  -d '{"amount":50.0,"currency":"USD","customer":"Acme Logistics","gateway":"stripe","action":"charge"}'`,
  },
  {
    route: "POST /api/payments/confirm",
    id: "api_payments_confirm",
    category: "Payments & DIDs",
    title: "HITL Payment Confirmation",
    description:
      "Authorizes and executes a pending payment draft, updating the institutional ledger and gateway status.",
    sampleBody: { draftId: "pay_1a2b3c4d", decision: "approved", note: "Approved via REST API" },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/payments/confirm \\
  -H "Content-Type: application/json" \\
  -d '{"draftId":"pay_1a2b3c4d","decision":"approved","note":"Approved"}'`,
  },
  {
    route: "POST /mcp/v2",
    id: "api_mcp_jsonrpc",
    category: "System & Audit",
    title: "MCP JSON-RPC 2.0 Endpoint",
    description:
      "Unified Model Context Protocol handler supporting initialize, ping, tools/list, tools/call, resources/list, resources/read, prompts/list, prompts/get.",
    sampleBody: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "mcp_soc_get_revenue_summary", arguments: {} },
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/mcp/v2 \\
  -H "Content-Type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
  },
  {
    route: "GET /api/etrade/status",
    id: "api_etrade_status",
    category: "Trading & E*TRADE",
    title: "E*TRADE Broker Connectivity & DID Status",
    description:
      "Returns connection status to E*TRADE by Morgan Stanley, account info, live/sandbox mode, and Trading Agent DID.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/etrade/status`,
  },
  {
    route: "POST /api/etrade/screen",
    id: "api_etrade_screen",
    category: "Trading & E*TRADE",
    title: "Market Scanner & Screener",
    description:
      "Screens equities based on sector, RSI-14 oversold/overbought criteria, market cap, and momentum.",
    sampleBody: { sector: "Technology", maxRsi: 45, limit: 10 },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/etrade/screen \\
  -H "Content-Type: application/json" \\
  -d '{"sector":"Technology","maxRsi":45,"limit":10}'`,
  },
  {
    route: "GET /api/etrade/quote",
    id: "api_etrade_quote",
    category: "Trading & E*TRADE",
    title: "Real-Time Equity Quote",
    description:
      "Fetches live Level 1 quote, bid/ask spread, volume, 52-week high/low, and RSI technicals for a ticker symbol.",
    query: "?symbol=NVDA",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/etrade/quote?symbol=NVDA"`,
  },
  {
    route: "POST /api/etrade/order/preview",
    id: "api_etrade_preview_order",
    category: "Trading & E*TRADE",
    title: "Preview Equity Order (HITL Draft)",
    description:
      "Drafts a stock order with cryptographic Trading Agent DID attestation in mas_trades without moving funds.",
    sampleBody: {
      symbol: "NVDA",
      action: "BUY",
      quantity: 10,
      orderType: "LIMIT",
      limitPrice: 125.5,
    },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/etrade/order/preview \\
  -H "Content-Type: application/json" \\
  -d '{"symbol":"NVDA","action":"BUY","quantity":10,"orderType":"LIMIT","limitPrice":125.5}'`,
  },
  {
    route: "POST /api/etrade/order/execute",
    id: "api_etrade_execute_order",
    category: "Trading & E*TRADE",
    title: "Execute / Authorize Order Draft",
    description:
      "Executes an approved draft or cancels it, recording the human authorizer DID and broker order confirmation.",
    sampleBody: { draftId: "ord_1a2b3c4d", decision: "approved" },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/etrade/order/execute \\
  -H "Content-Type: application/json" \\
  -d '{"draftId":"ord_1a2b3c4d","decision":"approved"}'`,
  },
  {
    route: "GET /api/etrade/positions",
    id: "api_etrade_positions",
    category: "Trading & E*TRADE",
    title: "Portfolio Holdings & Positions",
    description:
      "Returns portfolio summary, cash balances, and equity positions with live market values and unrealized P&L.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/etrade/positions`,
  },
  {
    route: "GET /api/etrade/orders",
    id: "api_etrade_orders",
    category: "Trading & E*TRADE",
    title: "Order Ledger & Audit History",
    description:
      "Queries persistent institutional order ledger of all previewed, executed, and cancelled orders.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/etrade/orders`,
  },
  {
    route: "GET /api/market-data/quote",
    id: "api_market_data_quote",
    category: "Market Data Research & Quoting",
    title: "Market Data Real-Time Quote",
    description:
      "Fetches live equity or crypto quote and bid/ask spread via Yahoo Finance, Alpaca Market Data v2, or Hybrid.",
    query: "?symbol=NVDA&provider=hybrid",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/market-data/quote?symbol=NVDA&provider=hybrid"`,
  },
  {
    route: "GET /api/market-data/fundamentals",
    id: "api_market_data_fundamentals",
    category: "Market Data Research & Quoting",
    title: "Company Fundamentals & Valuation Ratios",
    description:
      "Returns institutional valuation metrics, P/E, PEG, Price-to-Book, Beta, and Wall Street price targets from Yahoo Finance.",
    query: "?symbol=NVDA",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/market-data/fundamentals?symbol=NVDA"`,
  },
  {
    route: "GET /api/market-data/bars",
    id: "api_market_data_bars",
    category: "Market Data Research & Quoting",
    title: "Historical OHLCV Bars",
    description:
      "Retrieves daily or intraday OHLCV bars, volume, and VWAP for technical analysis and charts.",
    query: "?symbol=NVDA&timeframe=1D&limit=30",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/market-data/bars?symbol=NVDA&timeframe=1D&limit=30"`,
  },
  {
    route: "GET /api/market-data/research",
    id: "api_market_data_research",
    category: "Market Data Research & Quoting",
    title: "Autonomous Equity Research Report",
    description:
      "Generates end-to-end research synthesis with AI analysis, technical indicators (RSI-14/MACD), and cryptographic Agent DID attestation.",
    query: "?symbol=NVDA",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/market-data/research?symbol=NVDA"`,
  },
  {
    route: "GET /api/market-data/snapshot",
    id: "api_market_data_snapshot",
    category: "Market Data Research & Quoting",
    title: "Alpaca Real-Time Market Snapshot",
    description:
      "Queries Level 1/2 quotes, NBBO bid/ask sizes, latest trade execution, and daily bar via Alpaca Market Data v2.",
    query: "?symbol=NVDA",
    sampleCurl: `curl -X GET "https://agent.openaimp.com/api/market-data/snapshot?symbol=NVDA"`,
  },
  {
    route: "POST /api/market-data/compare",
    id: "api_market_data_compare",
    category: "Market Data Research & Quoting",
    title: "Multi-Ticker Valuation Comparison",
    description:
      "Compares quotes, valuation multiples, and analyst ratings across up to 6 tickers side-by-side.",
    sampleBody: { symbols: ["NVDA", "AAPL", "MSFT", "GOOGL"] },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/market-data/compare \\
  -H "Content-Type: application/json" \\
  -d '{"symbols":["NVDA","AAPL","MSFT"]}'`,
  },
  {
    route: "GET /api/market-data/providers",
    id: "api_market_data_providers",
    category: "Market Data Research & Quoting",
    title: "Market Data Providers Connectivity & Status",
    description:
      "Inspects connectivity, configuration, API credentials, and capabilities of Yahoo Finance and Alpaca integrations.",
    sampleCurl: `curl -X GET https://agent.openaimp.com/api/market-data/providers`,
  },
  {
    route: "POST /api/nlq/webhook",
    id: "api_nlq_webhook",
    category: "Agents & NLQ",
    title: "NLQ Webhook",
    description: "Natural-language query webhook (all three spellings supported).",
    sampleBody: { text: "Screen NASDAQ100 for momentum" },
    sampleCurl: `curl -X POST https://agent.openaimp.com/api/nlq/webhook \\
  -H "Content-Type: application/json" \\
  -d '{"text":"Screen NASDAQ100"}'`,
  },
];
