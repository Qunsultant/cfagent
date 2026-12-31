/**
 * REST endpoint catalogue for the API explorer and the Tools tab.
 *
 * GENERATED — do not edit by hand. Generated from the served OpenAPI
 * platform document joined with the presentation overlay
 * (src/client/restEndpointOverlay.ts) by
 * src/supra/supraexp/restCatalogGenerator.ts (issue #7056, G2).
 * Regenerate with: npm run rest-catalog:gen
 * (scripts/generate/generate-rest-catalog.mjs). The pin test
 * tests/supra/supraexp/component/rest-catalog-generated.generated.contract.small.i2.test.ts fails the build if this
 * file drifts from the generator output.
 *
 * The explorer shows one catalogue: the routes below are the live
 * spec operations the overlay curates, with their runner samples.
 * Four entries from the retired hand-written catalogue are gone —
 * they named routes the Worker does not serve (GET /api/jobs,
 * GET /api/jobs/{jobId}, POST /api/options/strategy,
 * POST /api/environment).
 */
import type { RestEndpointCategory } from "./restEndpointOverlay";

export interface RestEndpointMeta {
  id: string;
  category: RestEndpointCategory;
  method: "GET" | "POST" | "DELETE";
  path: string;
  title: string;
  description: string;
  authRequired: boolean;
  sampleBody?: Record<string, any>;
  sampleCurl: string;
  /** Documented response shape (what a 200 response carries). Issue #325. */
  sampleResponse?: Record<string, any>;
}

export const REST_APIS_CATALOG: RestEndpointMeta[] = [
  {
    "id": "api_chat",
    "category": "Agents & NLQ",
    "method": "POST",
    "path": "/api/chat",
    "title": "Multi-Agent Conversation (synchronous reply)",
    "description": "Runs one agentic chat turn on the canonical chat pipeline (AI decision routing across search, payments, tasks, and memory sub-agents) and returns the completed reply as JSON. True streaming remains available over the agent WebSocket chat; this route is explicit synchronous (streaming: false).",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/chat \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"messages\":[{\"role\":\"user\",\"content\":\"Hello AI Assistant\"}]}'",
    "sampleBody": {
      "messages": [
        {
          "role": "user",
          "content": "What are the latest platform trading capabilities?"
        }
      ]
    },
    "sampleResponse": {
      "reply": "The assistant's completed answer text for this turn.",
      "route": {
        "agent": "routed agent id (e.g. search, trading, research, payments, tasks, memory)",
        "confidence": 0.93,
        "reason": "judge routing rationale",
        "needsConfirmation": false
      },
      "model": "Neural model identifier used for the turn",
      "streaming": false
    }
  },
  {
    "id": "api_nlq",
    "category": "Agents & NLQ",
    "method": "POST",
    "path": "/api/nlq",
    "title": "Natural Language Query Engine",
    "description": "Translates natural language questions into deterministic read-only business queries executed safely via typed repositories.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/nlq \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"query\":\"List all database tables and schema\"}'",
    "sampleBody": {
      "query": "List all database tables and schema"
    }
  },
  {
    "id": "api_schema_tables",
    "category": "Enterprise Data & Ledger",
    "method": "GET",
    "path": "/api/schema/tables",
    "title": "List Enterprise Tables & Schema",
    "description": "Returns schema metadata, column types, primary keys, and row counts for the relational tables.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/schema/tables"
  },
  {
    "id": "api_schema_query",
    "category": "Enterprise Data & Ledger",
    "method": "POST",
    "path": "/api/schema/query",
    "title": "Execute Table Data Query",
    "description": "Queries rows from any database table with limit, offset, and keyword filtering.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/schema/query \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"table\":\"mas_categories\",\"limit\":10}'",
    "sampleBody": {
      "table": "mas_categories",
      "limit": 10
    }
  },
  {
    "id": "api_categories_get",
    "category": "Referrals & Community",
    "method": "GET",
    "path": "/api/categories",
    "title": "List Referral Categories",
    "description": "Retrieves active partner categories sorted by priority order from taxonomy records.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/categories"
  },
  {
    "id": "api_categories_post",
    "category": "Referrals & Community",
    "method": "POST",
    "path": "/api/categories",
    "title": "Create Referral Category",
    "description": "Creates a new category in the business taxonomy using the enterprise repository.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/categories \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"name\":\"Web3 & Zero Knowledge\",\"icon\":\"⚡\",\"description\":\"ZK tooling\",\"sortOrder\":6}'",
    "sampleBody": {
      "name": "Web3 & Zero Knowledge",
      "icon": "⚡",
      "description": "Decentralized and ZK infrastructure",
      "sortOrder": 6
    }
  },
  {
    "id": "api_referrals_get",
    "category": "Referrals & Community",
    "method": "GET",
    "path": "/api/referrals",
    "title": "List Referral Links",
    "description": "Retrieves placed affiliate and referral links with click counters and referred signups.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/referrals"
  },
  {
    "id": "api_referrals_post",
    "category": "Referrals & Community",
    "method": "POST",
    "path": "/api/referrals",
    "title": "Publish Referral Link",
    "description": "Publishes a new tool or platform referral link for user account with category attribution.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/referrals \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"title\":\"Market Intelligence\",\"url\":\"https://example.com/intel?ref=demo\",\"category\":\"AI & Dev Tools\",\"rewardText\":\"$10 credits\"}'",
    "sampleBody": {
      "title": "Algorithmic Market Data Pro",
      "url": "https://example.com/market-pro?ref=team",
      "category": "AI & Dev Tools",
      "rewardText": "Get $10 in free API credits"
    }
  },
  {
    "id": "api_revenue_get",
    "category": "Monetization & Ads",
    "method": "GET",
    "path": "/api/revenue",
    "title": "Platform Revenue Summary",
    "description": "Computes multi-stream platform financials: ad network CPM/CPC, marketplace fees, payment transaction processing fees, net profit, and RPM.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/revenue"
  },
  {
    "id": "api_external_ads_get",
    "category": "Monetization & Ads",
    "method": "GET",
    "path": "/api/external-ads",
    "title": "List External Ad Network Units",
    "description": "Queries active Google Ads, EthicalAds, Carbon Ads, and Direct sponsor placements with CPM/CPC rates and live earnings.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/external-ads"
  },
  {
    "id": "api_external_ads_post",
    "category": "Monetization & Ads",
    "method": "POST",
    "path": "/api/external-ads",
    "title": "Register Ad Network Unit",
    "description": "Registers or updates a placement unit across Google Ads, EthicalAds, Carbon, or Direct sponsors.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/external-ads \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"title\":\"Google Cloud Vertex AI\",\"network\":\"google\",\"placement\":\"header_leaderboard\",\"tagline\":\"Fast GPUs\",\"targetUrl\":\"https://cloud.google.com\",\"cpmRate\":24.5,\"cpcRate\":2.1}'",
    "sampleBody": {
      "title": "Google Cloud Vertex AI GPUs",
      "network": "google",
      "placement": "header_leaderboard",
      "tagline": "Deploy high-throughput inference",
      "targetUrl": "https://cloud.google.com/vertex-ai",
      "cpmRate": 24.5,
      "cpcRate": 2.1
    }
  },
  {
    "id": "api_payments_status",
    "category": "Payments & DIDs",
    "method": "GET",
    "path": "/api/payments/status",
    "title": "Payment Gateways & DID Registry",
    "description": "Returns connection status for Stripe, PayPal, and Lemon Squeezy with known Agent DIDs and User DID.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/payments/status"
  },
  {
    "id": "api_payments_tx",
    "category": "Payments & DIDs",
    "method": "GET",
    "path": "/api/payments/transactions",
    "title": "Transaction Ledger with DIDs",
    "description": "Returns financial audit log with cryptographic DID attestation signatures, gateway references, and amounts.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/payments/transactions"
  },
  {
    "id": "api_payments_create",
    "category": "Payments & DIDs",
    "method": "POST",
    "path": "/api/payments/create",
    "title": "Draft Payment Intent",
    "description": "Creates a payment intent across Stripe, PayPal, or Lemon Squeezy with verifiable Agent DID attestation.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/payments/create \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"amount\":50.0,\"currency\":\"USD\",\"customer\":\"Acme Logistics\",\"gateway\":\"stripe\",\"action\":\"charge\"}'",
    "sampleBody": {
      "amount": 50,
      "currency": "USD",
      "customer": "Acme Logistics",
      "gateway": "stripe",
      "action": "charge",
      "description": "1M Token Allowance"
    }
  },
  {
    "id": "api_payments_confirm",
    "category": "Payments & DIDs",
    "method": "POST",
    "path": "/api/payments/confirm",
    "title": "HITL Payment Confirmation",
    "description": "Authorizes and executes a pending payment draft, updating the institutional ledger and gateway status.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/payments/confirm \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"draftId\":\"pay_1a2b3c4d\",\"decision\":\"approved\",\"note\":\"Approved\"}'",
    "sampleBody": {
      "draftId": "pay_1a2b3c4d",
      "decision": "approved",
      "note": "Approved via REST API"
    }
  },
  {
    "id": "api_mcp_jsonrpc",
    "category": "System & Audit",
    "method": "POST",
    "path": "/mcp/v2",
    "title": "MCP JSON-RPC 2.0 Endpoint",
    "description": "Unified Model Context Protocol handler supporting initialize, ping, tools/list, tools/call, resources/list, resources/read, prompts/list, prompts/get.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/mcp/v2 \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}'",
    "sampleBody": {
      "jsonrpc": "2.0",
      "id": 1,
      "method": "tools/call",
      "params": {
        "name": "mcp_soc_get_revenue_summary",
        "arguments": {}
      }
    }
  },
  {
    "id": "api_etrade_status",
    "category": "Trading & E*TRADE",
    "method": "GET",
    "path": "/api/etrade/status",
    "title": "E*TRADE Broker Connectivity & DID Status",
    "description": "Returns connection status to E*TRADE by Morgan Stanley, account info, live/sandbox mode, and Trading Agent DID.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/etrade/status"
  },
  {
    "id": "api_etrade_screen",
    "category": "Trading & E*TRADE",
    "method": "POST",
    "path": "/api/etrade/screen",
    "title": "Market Scanner & Screener",
    "description": "Screens equities based on sector, RSI-14 oversold/overbought criteria, market cap, and momentum.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/etrade/screen \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"sector\":\"Technology\",\"maxRsi\":45,\"limit\":10}'",
    "sampleBody": {
      "sector": "Technology",
      "maxRsi": 45,
      "limit": 10
    }
  },
  {
    "id": "api_etrade_quote",
    "category": "Trading & E*TRADE",
    "method": "GET",
    "path": "/api/etrade/quote?symbol=NVDA",
    "title": "Real-Time Equity Quote",
    "description": "Fetches live Level 1 quote, bid/ask spread, volume, 52-week high/low, and RSI technicals for a ticker symbol.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/etrade/quote?symbol=NVDA\""
  },
  {
    "id": "api_etrade_preview_order",
    "category": "Trading & E*TRADE",
    "method": "POST",
    "path": "/api/etrade/order/preview",
    "title": "Preview Equity Order (HITL Draft)",
    "description": "Drafts a stock order with cryptographic Trading Agent DID attestation in mas_trades without moving funds.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/etrade/order/preview \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"symbol\":\"NVDA\",\"action\":\"BUY\",\"quantity\":10,\"orderType\":\"LIMIT\",\"limitPrice\":125.5}'",
    "sampleBody": {
      "symbol": "NVDA",
      "action": "BUY",
      "quantity": 10,
      "orderType": "LIMIT",
      "limitPrice": 125.5
    }
  },
  {
    "id": "api_etrade_execute_order",
    "category": "Trading & E*TRADE",
    "method": "POST",
    "path": "/api/etrade/order/execute",
    "title": "Execute / Authorize Order Draft",
    "description": "Executes an approved draft or cancels it, recording the human authorizer DID and broker order confirmation.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/etrade/order/execute \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"draftId\":\"ord_1a2b3c4d\",\"decision\":\"approved\"}'",
    "sampleBody": {
      "draftId": "ord_1a2b3c4d",
      "decision": "approved"
    }
  },
  {
    "id": "api_etrade_positions",
    "category": "Trading & E*TRADE",
    "method": "GET",
    "path": "/api/etrade/positions",
    "title": "Portfolio Holdings & Positions",
    "description": "Returns portfolio summary, cash balances, and equity positions with live market values and unrealized P&L.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/etrade/positions"
  },
  {
    "id": "api_etrade_orders",
    "category": "Trading & E*TRADE",
    "method": "GET",
    "path": "/api/etrade/orders",
    "title": "Order Ledger & Audit History",
    "description": "Queries persistent institutional order ledger of all previewed, executed, and cancelled orders.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/etrade/orders"
  },
  {
    "id": "api_market_data_quote",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/quote?symbol=NVDA&provider=hybrid",
    "title": "Market Data Real-Time Quote",
    "description": "Fetches live equity or crypto quote and bid/ask spread via Yahoo Finance, Alpaca Market Data v2, or Hybrid.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/market-data/quote?symbol=NVDA&provider=hybrid\""
  },
  {
    "id": "api_market_data_fundamentals",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/fundamentals?symbol=NVDA",
    "title": "Company Fundamentals & Valuation Ratios",
    "description": "Returns institutional valuation metrics, P/E, PEG, Price-to-Book, Beta, and Wall Street price targets from Yahoo Finance.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/market-data/fundamentals?symbol=NVDA\""
  },
  {
    "id": "api_market_data_bars",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/bars?symbol=NVDA&timeframe=1D&limit=30",
    "title": "Historical OHLCV Bars",
    "description": "Retrieves daily or intraday OHLCV bars, volume, and VWAP for technical analysis and charts.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/market-data/bars?symbol=NVDA&timeframe=1D&limit=30\""
  },
  {
    "id": "api_market_data_research",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/research?symbol=NVDA",
    "title": "Autonomous Equity Research Report",
    "description": "Generates end-to-end research synthesis with AI analysis, technical indicators (RSI-14/MACD), and cryptographic Agent DID attestation.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/market-data/research?symbol=NVDA\""
  },
  {
    "id": "api_market_data_snapshot",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/snapshot?symbol=NVDA",
    "title": "Alpaca Real-Time Market Snapshot",
    "description": "Queries Level 1/2 quotes, NBBO bid/ask sizes, latest trade execution, and daily bar via Alpaca Market Data v2.",
    "authRequired": true,
    "sampleCurl": "curl -X GET \"https://agent.openaimp.com/api/market-data/snapshot?symbol=NVDA\""
  },
  {
    "id": "api_market_data_compare",
    "category": "Market Data Research & Quoting",
    "method": "POST",
    "path": "/api/market-data/compare",
    "title": "Multi-Ticker Valuation Comparison",
    "description": "Compares quotes, valuation multiples, and analyst ratings across up to 6 tickers side-by-side.",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/market-data/compare \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"symbols\":[\"NVDA\",\"AAPL\",\"MSFT\"]}'",
    "sampleBody": {
      "symbols": [
        "NVDA",
        "AAPL",
        "MSFT",
        "GOOGL"
      ]
    }
  },
  {
    "id": "api_market_data_providers",
    "category": "Market Data Research & Quoting",
    "method": "GET",
    "path": "/api/market-data/providers",
    "title": "Market Data Providers Connectivity & Status",
    "description": "Inspects connectivity, configuration, API credentials, and capabilities of Yahoo Finance and Alpaca integrations.",
    "authRequired": true,
    "sampleCurl": "curl -X GET https://agent.openaimp.com/api/market-data/providers"
  },
  {
    "id": "api_nlq_webhook",
    "category": "Agents & NLQ",
    "method": "POST",
    "path": "/api/nlq/webhook",
    "title": "NLQ Webhook",
    "description": "Natural-language query webhook (all three spellings supported).",
    "authRequired": true,
    "sampleCurl": "curl -X POST https://agent.openaimp.com/api/nlq/webhook \\\n  -H \"Content-Type: application/json\" \\\n  -d '{\"text\":\"Screen NASDAQ100\"}'",
    "sampleBody": {
      "text": "Screen NASDAQ100 for momentum"
    }
  }
];
