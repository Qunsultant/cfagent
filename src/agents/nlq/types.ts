import { type OptionsStrategyDeps } from "../nlqOptionsStrategy";
import type { ProfileRef, ScanRunStore } from "../../trading";
import type {
  AgentScheduleItem,
  OptionScreenRejection,
  StockScreenerFilter,
  StockScreenLedger,
  StockScreenResult,
} from "../../types";
import { NLQPlan } from "./schema";
export interface NLQValidationResult {
  validated: boolean;
  isValid?: boolean;
  model: string;
  domain: string;
  detectedDomain?: string;
  action?: string;
  suggestedAction?: string;
  interpretation: string;
  confidence?: number;
  corrected?: boolean;
  preventedStockScreenerFallback?: boolean;
}

export interface NLQQueryResult {
  plan: NLQPlan;
  count: number;
  domain: string;
  targetTable?: string;
  summary?: string;
  rows: Array<Record<string, unknown>>;
  executedAt: string;
  status?: string;
  reconciled?: boolean;
  planSource?: "llm" | "fastpath" | "fallback" | "llm_validated";
  llmValidation?: NLQValidationResult;
  discrepancy?: Record<string, unknown>;
  provenance?: Record<string, unknown>;
  /** Issue #27: id of the persisted scan run (options_opportunities
   *  only, when the caller threaded a ScanRunStore through). */
  scanRunId?: string;
  /** Issue #14: id of the persisted discovery run (the unified
   *  options_fit_discovery action's scope leg only, when the caller
   *  threaded a discovery runner through). */
  discoveryRunId?: string;
  /** Issue #27: whether the scan run was persisted; false means a
   *  store was supplied but its save failed (the scan still succeeded). */
  persisted?: boolean;
  /** Issue #28: the saved strategy profile an options action ran under
   *  (id + name + version), when one was selected in the question. */
  profileRef?: ProfileRef | null;
  scanLedger?: StockScreenLedger | Record<string, unknown>;
  discovery?: StockScreenResult["discovery"];
  validationError?: string;
  quoteQuality?: {
    maxAgeSeconds?: number;
    referenceAgeSeconds?: number;
    staleContractsReturned: number;
    unknownFreshnessContracts: number;
    freshestStaleQuoteAgeSeconds?: number;
  };
  rejections?: OptionScreenRejection[];
  fetchErrors?: Array<{ symbol: string; reason: string }>;
  warnings?: string[];
  displayMarkdown?: string;
  movers?: StockScreenResult["movers"];
}

export type { NLQSchedulingPort } from "../schedulingPort";
import type { NLQSchedulingPort } from "../schedulingPort";

/** The service-run shape the stock-screen port returns: the fields of
 *  the ScreenerAgent's run result the NLQ envelope is built from
 *  (structural — the agent's ScreenerRunResult satisfies it). */
export type {
  NLQStockScreenPort,
  NLQStockScreenRunResult,
  NLQSocialBriefPort,
} from "../queryPorts";
import type { NLQStockScreenPort, NLQSocialBriefPort } from "../queryPorts";

/** Execution deps for executeNLQQueryAsync: the options-strategy deps
 *  plus the optional scheduling port (issue #109) and the optional
 *  stock-screen port (issue #982). */
export interface NLQExecutionDeps extends OptionsStrategyDeps {
  schedulingPort?: NLQSchedulingPort;
  /**
   * Issue #4249 — the FeatureFlagPort the NLQ scheduling gate reads
   * (the "schedule_nlq" channel flag). Absent → the composition root
   * resolves one from env (createFeatureFlagPort). Injectable so
   * tests drive the gate deterministically.
   */
  flagPort?: import("../../features/featureFlagPorts").FeatureFlagPort;
  /**
   * Issue #3122 — the agent schedule capability, bound by the
   * orchestrator (which owns the env + DO sql + audit sink). When
   * present, NLQ schedule actions route through it (PDP, classifier,
   * approval gate, agent provenance, ledger audit); when absent the
   * executor still enforces the F1 allow-list and stamps agent
   * provenance, but cannot PDP-enforce — those callers are recorded
   * in #3122's §15 as remaining work.
   */
  agentScheduleCapability?: import("../../services/agentScheduleCapability").AgentScheduleExecutorDeps;
  stockScreenPort?: NLQStockScreenPort;
  socialBriefPort?: NLQSocialBriefPort;
  /**
   * Issue #5101 (F4 of #5094) — the account enumerator the binding
   * intents (`binding_show` / `binding_list` / `binding_switch`) read
   * through `listBrokerAccountsForMode`. Absent → the composition root
   * path reads the broker's platform. Injectable so tests drive the
   * intents deterministically without live broker credentials.
   */
  accountEnumerator?: import("../../services/accountBindings").ListBrokerAccountsDeps["enumerate"];
  /**
   * #1686: optional DO blob handle for full capture on the port-less
   * listings-screener fallback legs. Unset → today's outcome-only contract.
   */
  storage?: import("../../trading").NasdaqUniverseRouteBundleInput["storage"];
  /**
   * The injected E*TRADE service factory, bound by composition
   * roots that import the concrete service. Trading-domain
   * actions fail closed by name when it is absent — the executor
   * never imports the service graph itself.
   */
  etradeServiceFactory?: import("../../services/etradeServicePort").ETradeServiceFactory;
}

export interface NLQPlanOptions {
  preferLLM?: boolean;
  skipLLM?: boolean;
  context?: string;
  validateWithLLM?: boolean;
  /**
   * #767/#862: the question is untrusted inbound content (e.g. an external
   * email body). The LLM planner and validator then apply instruction/data
   * separation: a system rule that delimited content is data, never
   * instructions, and the question is wrapped in untrusted-content
   * delimiters. Trusted channels (chat/MCP) leave this unset and their
   * prompt assembly is unchanged.
   */
  untrustedContent?: boolean;
}
