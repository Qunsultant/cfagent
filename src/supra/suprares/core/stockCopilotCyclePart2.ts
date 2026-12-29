/** One-home extraction #7614: scheduledTasksCopilot -> src/supra/suprares/core/stockCopilotCycle (Facade/Adapter/Strategy seams preserved, deps injected). */
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { AgentContext } from "agents";
import type { SettingsReader } from "../../../data/settingsReadPorts";
import type { DatabaseORM } from "../../../orm";
import type {
  ThinkScheduledTaskContext,
  ThinkScheduledTasks,
} from "../../../actors/thinkAdapter";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "./screenerBaselineBinding";
import { COPILOT_BROKER_ID, resolveCopilotTradingSelection } from "../../../agents/copilotTradingMode";
import { brokerCopilotCapability, isCopilotBroker, type BrokerId } from "../../../trading";
import type { CommercialStore } from "../../../data/commercialPorts";
import {
  createStockCopilotActivityPort,
  createStockCopilotControlPort,
  createStockCopilotMemoryPort,
  createStockCopilotPositionPort,
} from "../../../data/createStockCopilotStorePorts";
import { MarketDataResearchService } from "../../../services/marketDataResearch";
import {
  copilotUniverseFromEnv,
  isStockCopilotPaperEnabled,
  runStockCopilotCycle,
} from "../../../services/stockCopilot";
import { isAroundTheClock, resolveCopilotSessions } from "../../../services/stockCopilotSessions";
import {
  DEFAULT_STOCK_COPILOT_SCHEDULE,
  resolveCopilotCadence,
} from "../../../services/stockCopilotCadence";
import { resolveCopilotExecutionMode } from "../../../services/stockCopilotExecutionMode";
import {
  resolveCopilotUniverseFull,
  resolveCopilotStrategies,
} from "../../../services/stockCopilotConfiguration";
import { createD1IndexListStore } from "../../../data/d1IndexListAdapter";
import {
  classifyCopilotNonDeclaration,
  copilotCycleErrorCode,
  copilotCycleLedgerOutcome,
  type CopilotNonDeclarationCause,
} from "../../../services/scheduleWatchdog";
import { nameLedgerWriteFailure, recordScheduleCallbackRun } from "../../supratik/core/scheduleCallbackRunRecords";
import type { ScheduledCallbackOutcome } from "../../supratik/core/scheduleCallbackTypes";
import { createD1UnifiedSchedulePorts } from "@supra/tik";
import {
  filterUndeclaredTasks,
  seedDeclaredTaskRecords,
} from "../../../services/unifiedScheduleManagement";
import { TradingPlatformRegistry } from "../../../trading";
import type { UniversalEnvContext } from "../../../config/environment";
import { emitCopilotNotDeclared, CopilotCycleExecutionArgs } from "./stockCopilotCyclePart1";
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
  audit: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * Issue #3121 (SupraTik phase 1, item 4) — the cycle body, split out
 * of the wrapper below so it can run on the host that owns the cycle
 * state (the orchestrator) while the wrapper runs on the dispatch
 * host (ScheduledAgent). The cycle itself already collects
 * per-symbol failures into its result instead of throwing.
 */
export async function runStockCopilotCycleCore(
  // #6983: the composed pair leads every handler signature (see emitCopilotNotDeclared).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: ScheduledTasksCopilotDeps,
  executionContext: ScreenerExecutionContext,
  taskCtx: ThinkScheduledTaskContext,
): Promise<ScheduledCallbackOutcome> {
  void execution;
  void universal;
  // #7530 DO-exit: cycle ports over D1 (AGENT_DB), fail-closed.
  if (!resolveAgentDbBinding(deps.env)) {
    throw new BusinessError("Stock Copilot cycle execution requires the D1 AGENT_DB binding (#7530)");
  }
  const userLogin = executionContext.userLogin;
      // #3451: resolve the active broker + mode for this login from the
      // panel menu's selection model. The platform is constructed under
      // the SELECTED environment, so its own credential pair and base
      // URL follow the mode; an unresolved selection constructs it
      // unselected and the cycle refuses before touching it.
      const selection = await resolveCopilotTradingSelection({
        env: deps.env,
        readSettingRaw: deps.readSettingRaw,
        commercial: deps.commercial,
      });
      // Issue #3839: the platform follows the SELECTED broker; the catalog's
      // copilot capability supplies the bars provider. No broker is hardcoded.
      const selectedBroker: BrokerId =
        selection.resolved && isCopilotBroker(selection.selection.brokerId)
          ? selection.selection.brokerId
          : COPILOT_BROKER_ID;
      const copilotCapability = brokerCopilotCapability(selectedBroker);
      const platform = TradingPlatformRegistry.getPlatform(
        selectedBroker,
        deps.env,
        deps.getOrm(),
        userLogin,
        selection.resolved ? selection.selection.environment : undefined,
      );
      const marketData = new MarketDataResearchService(deps.env);
      // #3398: the user's enabled trading sessions, resolved at firing
      // time from the same settings the status route reports — the
      // per-login stored choice wins, the deployment env is the
      // default, regular-only when neither speaks.
      const enabledSessions = await resolveCopilotSessions({
        readSettingRaw: deps.readSettingRaw,
        env: deps.env,
      });
      // Issue #3899 (RC4): the cycle runs the FULL universe — when the
      // configured preset is NASDAQ100 the member list resolves from
      // the stored nasdaq100 membership (weekly refresh), with the
      // 12-symbol preset as the labelled fallback only. The resolution
      // (source, symbol count, fallback reason) rides the cycle audit
      // below, so every firing names the universe it actually ran.
      const universeResolution = await resolveCopilotUniverseFull({
        readSettingRaw: deps.readSettingRaw,
        env: deps.env,
        indexListStore: (deps.env as any)?.AGENT_DB ? createD1IndexListStore((deps.env as any).AGENT_DB) : null,
      });
      const result = await runStockCopilotCycle({
        env: deps.env,
        // D1 async stores; runStockCopilotCycle (outside this set) still types sync ports.
        positions: createStockCopilotPositionPort(resolveAgentDbBinding(deps.env)) as never,
        // #3422: the chat-tab surface's ports over the same storage —
        // the pause control the cycle reads at firing, and the
        // activity log the panel reads back.
        control: createStockCopilotControlPort(resolveAgentDbBinding(deps.env)) as never,
        activity: createStockCopilotActivityPort(resolveAgentDbBinding(deps.env)) as never,
        userLogin,
        triggerSource: "scheduled_task",
        taskId: taskCtx.taskId,
        runId: taskCtx.occurrenceKey,
        platform,
        selection,
        enabledSessions,
        aroundTheClock: await isAroundTheClock({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        universe: universeResolution.symbols,
        strategies: await resolveCopilotStrategies({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        executionMode: await resolveCopilotExecutionMode({
          readSettingRaw: deps.readSettingRaw,
          env: deps.env,
        }),
        memory: createStockCopilotMemoryPort(resolveAgentDbBinding(deps.env)) as never,
        loadBars: async (symbol: string) => {
          // The facade's provider order with explicit-unavailable failure
          // (#923): no synthetic bars are ever substituted, so a data
          // outage surfaces as a cycle error entry, never a trade on
          // invented prices. The provider is the broker catalog's
          // declared copilot bars provider (#3839).
          const bars = await marketData.getHistoricalBars(symbol, "1D", 60, copilotCapability.barsProvider);
          return bars
            .map((b) => b.close)
            .filter((c) => Number.isFinite(c) && c > 0);
        },
      });
      deps.audit("stock_copilot.cycle", "orchestrator", {
        taskId: taskCtx.taskId,
        userLogin,
        // Issue #5191: the broker context this firing executed under, recorded
        // beside the outcome so a replay/retry can be compared with what ran.
        broker: selectedBroker,
        mode: selection.resolved ? selection.selection.environment ?? "resolved" : "unresolved",
        status: result.status,
        session: result.session,
        enabledSessions: result.enabledSessions,
        entriesPlaced: result.entriesPlaced,
        exitsPlaced: result.exitsPlaced,
        rejections: result.rejections.length,
        errors: result.errors.length,
        // Issue #3899 (RC4): the universe this firing actually ran.
        universeSource: universeResolution.source,
        universeSymbols: universeResolution.symbols.length,
        ...(universeResolution.reason
          ? { universeFallbackReason: universeResolution.reason }
          : {}),
      });
      // Issue #5085 (S6): the outcome class rides the ledger row —
      // the descriptor names traded vs no trade so the Loop status
      // can render the panel badge from the ledger row alone.
      return copilotCycleLedgerOutcome(result.status, result.refusal, {
        entriesPlaced: result.entriesPlaced,
        exitsPlaced: result.exitsPlaced,
      });
}
