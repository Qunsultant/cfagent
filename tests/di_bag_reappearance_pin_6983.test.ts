// @vitest-environment node
/**
 * Phase 5 (#6983) — DI-bag reappearance pin.
 *
 * The 83 DI bags (25 orchestrator ports, 57 route shapes, 1 alias)
 * plus the stale CanonicalReportSeedContext row are retired; the
 * census total is 128 and the baseline is 48 rows. This pin fails if
 * a DI bag reappears under its old pattern:
 *
 * 1. No `*RouteContext` type definition in `src/server/routes/handlers/` —
 *    route bags are now `*RouteDeps` (pair-first handlers).
 * 2. No `*Context` type definition in `src/agents/orchestrator/`
 *    except the canonical `ScreenerExecutionContext` — port bags are
 *    now `*Deps`.
 * 3. None of the 84 retired names is defined as a type anywhere in
 *    `src/` (doc comments may still mention them; a definition may
 *    not).
 *
 * A genuinely new context must reuse the existing context for the
 * question or be recorded in the census with a disposition + reason
 * in the same PR (see #6528); it must NOT revive a `*Context` bag.
 * The census pin (`tests/universal_context_census_6528.test.ts`) is
 * the count authority; this pin is the shape authority.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC = path.resolve(__dirname, "../src");
const ROUTES = path.join(SRC, "server", "routes", "handlers");
const ORCHESTRATOR = path.join(SRC, "agents", "orchestrator");

/** The 84 names retired by Phase 5 (83 bags + the stale row). */
const RETIRED_NAMES: readonly string[] = [
  "AdminTenantQueueContext",
  "AdsRevenueReferralsRouteContext",
  "AgenticPaymentsRouteContext",
  "AlpacaRouteContext",
  "AsyncJobsContext",
  "AuditRouteContext",
  "AutopilotContext",
  "AutopilotRouteContext",
  "BrokerConnectRouteContext",
  "BrokerEnvironmentSwitchContext",
  "BrokerGateRouteContext",
  "BrokerLimitRouteContext",
  "BrokerOptionsRouteContext",
  "BrokerOrderRouteContext",
  "BrokerReadsRouteContext",
  "BrokerRiskRouteContext",
  "BrokerScreenRouteContext",
  "CanonicalReportSeedContext",
  "CatalogRouteContext",
  "ChatErrorFallbackContext",
  "ChatTurnHelpersContext",
  "CopilotChannelsRouteContext",
  "CronDispatchRecordRouteContext",
  "DataLifecycleRouteContext",
  "DataProviderRoutesContext",
  "DelegationRouteContext",
  "DlqRouteContext",
  "DurableTurnContext",
  "EnrichmentRouteContext",
  "EtradeBrokerRouteContext",
  "EtradeOptionsRouteContext",
  "GoalScreenDispatchContext",
  "GovernanceSeedContext",
  "HttpEntryContext",
  "IdResolveRouteContext",
  "IdpProfileConfigContext",
  "JobDefinitionsRouteContext",
  "JobStatusRouteContext",
  "KnowledgeCorpusRouteContext",
  "KvWipeRouteContext",
  "MaintenanceRouteContext",
  "MarketDataResearchRouteContext",
  "McpChatNlqRouteContext",
  "MemoryResetRouteContext",
  "MeshOptionsStrategyDoorContext",
  "MeshScreenDoorContext",
  "MeterRouteContext",
  "NlqPortsContext",
  "OpportunityHuntRouteContext",
  "OptionsProviderGateRouteContext",
  "OptionsStageControlDoorContext",
  "OrchestratorMigrationContext",
  "PaymentAssuranceLiveContext",
  "PaymentsRouteContext",
  "PlatformAccountRouteContext",
  "PlatformChannelRouteContext",
  "PlatformTenantRouteContext",
  "PlatformUsersRouteContext",
  "PremiumRouteContext",
  "ReportDispatchContext",
  "ReportsRouteContext",
  "ResearchPublishContext",
  "ScheduleMaintenanceContext",
  "ScheduleWatchdogContext",
  "ScheduledCallbacksContext",
  "ScheduledJobOutcomeRouteContext",
  "ScheduledTasksCopilotContext",
  "ScheduledTasksObserveContext",
  "ScheduledTasksPipelineContext",
  "SchedulesRouteContext",
  "SchemaRouteContext",
  "ScreenerPresetsRouteContext",
  "ScreenerResearchRouteContext",
  "SearchHubRouteContext",
  "ServiceUserRouteContext",
  "SettingsWebhookContext",
  "ShardJobReconcileContext",
  "StockCopilotDoorContext",
  "StockCopilotRouteContext",
  "TradingIntegrationsRouteContext",
  "UsageEventsDoorsContext",
  "WatchlistsRouteContext",
  "WorkflowRunsRouteContext",
  "WorkspaceRouteContext",
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** `export interface X` / `export type X` names defined in a file. */
function definedContextNames(file: string): string[] {
  const text = fs.readFileSync(file, "utf8");
  const names: string[] = [];
  for (const m of text.matchAll(/export\s+(?:interface|type)\s+([A-Za-z][A-Za-z0-9_]*Context)\b/g)) {
    names.push(m[1]);
  }
  return names;
}

describe("DI-bag reappearance pin (#6983)", () => {
  it("no *RouteContext type is defined in src/server/routes/handlers/", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(ROUTES)) {
      for (const name of definedContextNames(file)) {
        if (/RouteContext$/.test(name)) {
          offenders.push(`${path.relative(SRC, file)}: ${name}`);
        }
      }
    }
    expect(
      offenders,
      "a route DI bag reappeared — route bags are *RouteDeps now; reuse the composed pair (ExecutionContext + UniversalEnvContext) or record the new context in the census — see #6983",
    ).toEqual([]);
  });

  it("no *Context type is defined in src/agents/orchestrator/ except ScreenerExecutionContext", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(ORCHESTRATOR)) {
      for (const name of definedContextNames(file)) {
        if (name !== "ScreenerExecutionContext") {
          offenders.push(`${path.relative(SRC, file)}: ${name}`);
        }
      }
    }
    expect(
      offenders,
      "an orchestrator-port DI bag reappeared — port bags are *Deps now; reuse the composed pair or record the new context in the census — see #6983",
    ).toEqual([]);
  });

  it("none of the 84 retired names is defined as a type anywhere in src/", () => {
    const retired = new Set(RETIRED_NAMES);
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      for (const name of definedContextNames(file)) {
        if (retired.has(name)) {
          offenders.push(`${path.relative(SRC, file)}: ${name}`);
        }
      }
    }
    expect(
      offenders,
      "a retired DI bag name is defined again — the bag stays retired; reuse the *Deps carrier or record a new context in the census — see #6983",
    ).toEqual([]);
  });
});
