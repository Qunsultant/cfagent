/** Stock Copilot cycle contract: task identity, cadence, execution args/stub and injected deps (ports). */
import { DEFAULT_STOCK_COPILOT_SCHEDULE } from "../../../services/stockCopilotCadence";
import type { ScheduledCallbackOutcome } from "@supra/tik/callbacks";
import type { AgentContext } from "agents";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "./screenerBaselineBinding";
import type { CommercialStore } from "../../../data/commercialPorts";

/** The one code-declared task this slice arms. */
export const STOCK_COPILOT_TASK_ID = "stock-copilot-paper-cycle";

/** 30 minutes — the platform's fastest existing scheduling cadence (default). */
export const STOCK_COPILOT_SCHEDULE = DEFAULT_STOCK_COPILOT_SCHEDULE;

/** Issue #3121 (SupraTik phase 1, item 4) — the args crossing the dispatch boundary for one copilot cycle execution. */
export interface CopilotCycleExecutionArgs {
  userLogin: string;
  taskId: string;
  scheduledFor: number;
  occurrenceKey: string;
  idempotencyKey: string;
}

/** Issue #3121 (SupraTik phase 1, item 4) — the typed RPC stub for the orchestrator's copilot-cycle execution entry point (`executeCopilotCycle`). */
export interface CopilotExecutionStub {
  executeCopilotCycle(args: CopilotCycleExecutionArgs): Promise<ScheduledCallbackOutcome>;
}

/**
 * Ports the copilot declaration receives from the class. Storage, ORM
 * and audit ownership stay in OrchestratorAgent; these are bound
 * views of the class's own members.
 */
export interface ScheduledTasksCopilotDeps {
  env: Env;
  agentCtx: AgentContext;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  getOrm: () => DatabaseORM | undefined;
  /** The instance's settings reader (#3451: the stored trade
   *  environment the mode selection reads, #2482/#3382). */
  readSettingRaw: SettingsReader;
  /** #3451 composition seam for the broker-selection read: when
   *  omitted, the resolver composes the commercial store from env;
   *  tests inject the store directly. */
  commercial?: CommercialStore | null;
  /**
   * Issue #3121 (SupraTik phase 1, item 4) — dispatch seam: when
   * present, the cycle execution runs through this port instead of
   * locally — ScheduledAgent's handler supplies the RPC to the
   * orchestrator's `executeCopilotCycle` entry point, where the
   * cycle state lives. When absent, the wrapper runs the core
   * locally (direct callers and the module tests).
   */
  executeCopilotCycle?: (args: CopilotCycleExecutionArgs) => Promise<ScheduledCallbackOutcome>;
  audit: (type: string, agent: "orchestrator", payload: Record<string, unknown>) => void;
}
