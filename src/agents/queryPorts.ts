/**
 * Narrow query execution ports (leaf contract): the stock-screen
 * and social-brief ports the query executor consumes, owned here
 * so channel/composition consumers type them without importing
 * the executor graph.
 */
import type { StockScreenerFilter } from "../types";

export interface NLQStockScreenRunResult {
  timestamp: string;
  universe: string;
  sector: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  filterSummary?: string;
  discoveryMessage: string;
  error?: string;
  pdfKey?: string;
  /**
   * Issue #4435 — where the paid run's receipt email came
   * from ("seam": a composed checkout-email seam; the NLQ
   * port takes no in-turn address — the in-turn source rides
   * the mesh gateway's tool call). Absent on free runs and on
   * paid runs that never reached the email step. The address
   * itself rides the PaymentWorkflow submission (the run's
   * durable record), never this read-back.
   */
  receiptEmailSource?: "in-turn" | "seam";
  rejections?: Array<{ symbol: string; reason: string }>;
  allStocks: Array<{
    symbol: string;
    companyName: string;
    sector?: string;
    lastPrice: number;
    changePercent: number;
    source: string;
  }>;
  opportunities: Array<{ symbol: string }>;
}

/**
 * Issue #982: narrow port over the stock screening service — the
 * ScreenerAgent pipeline the REST /etrade/screen route delegates to
 * (issue #261). The orchestrator binds its getScreenerGateways stub into
 * this shape and injects it through the NLQ execution deps, so NLQ
 * stock screens run through the same service (and persist like REST
 * runs) instead of the executor's local listings screener. Contexts
 * without a port (e.g. the MCP facade, the synchronous executor —
 * a Durable Object call is async-only, the #109 constraint) keep the
 * pre-#982 behaviour, exactly as store-less scan contexts do (#27).
 */
export interface NLQStockScreenPort {
  runScreen(req: {
    filters: StockScreenerFilter;
    userLogin: string;
  }): Promise<NLQStockScreenRunResult>;
}

/** Issue #1077 Phase 5b slice 2: narrow port over the durable social
 *  brief store — the NLQ executor's only write path for briefs. The
 *  orchestrator binds it from the D1 social brief store for the trusted agent
 *  /nlq route; contexts without a port (MCP facade, Slack, async
 *  jobs, the webhook-forwarded route) get honest failures from the
 *  executor instead of fabricated success. */
export interface NLQSocialBriefPort {
  setBrief(req: { date: string; text: string }): Promise<void>;
}

/**
 * The channel dependency set threaded into the query executor
 * (issue #1262 Phase 4): the web-chat set (scan + profile stores,
 * scheduling port, discovery runners) minus the social-brief port,
 * which web chat withholds from untrusted-origin queries. The port
 * shapes are generic so this leaf stays free of the store/runner
 * graphs; composition roots bind the concrete types, channel
 * services carry the erased form and cast at the executor call.
 */
export interface ChannelQueryDeps<
  ScanRunStore = unknown,
  ProfileStore = unknown,
  SchedulingPort = unknown,
  AgentScheduleCapability = unknown,
  DiscoveryRunner = unknown,
  FitDiscoveryRunner = unknown,
  Storage = unknown,
> {
  context?: string;
  validateWithLLM?: boolean;
  untrustedContent?: boolean;
  scanRunStore?: ScanRunStore;
  profileStore?: ProfileStore;
  schedulingPort?: SchedulingPort;
  agentScheduleCapability?: AgentScheduleCapability;
  stockScreenPort?: NLQStockScreenPort;
  socialBriefPort?: NLQSocialBriefPort;
  discoveryRunner?: DiscoveryRunner;
  fitDiscoveryRunner?: FitDiscoveryRunner;
  storage?: Storage;
  signal?: AbortSignal;
  etradeServiceFactory?: import("../services/etradeServicePort").ETradeServiceFactory;
}
