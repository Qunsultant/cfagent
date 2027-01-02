// @vitest-environment node
/**
 * #6528 Phase 1 (Config: census + pins) — the universal-context census pin.
 *
 * This pin re-runs the context measurement over `src/` and holds the
 * result SHRINK-ONLY against the baseline recorded below, seeded from
 * main at `e5541ff` (2026-11-25, Phase 1):
 *  - a `*Context` definition that is NOT in the baseline fails;
 *  - the app-created context total above its baselined 211 fails;
 *  - decreases and vanished rows pass — that is the shrink the programme
 *    wants, and retiring a definition means lowering or removing its
 *    baseline entry in the same PR.
 *
 * Adding or raising a baseline entry is a deliberate, reviewed act: it
 * requires the new row's census disposition and reason, stated in the PR
 * that does it.
 *
 * Counting rule (from `docs/architecture/survey/platform/context-survey-rca-plan.md`
 * §0, quoted):
 * > A definition is a named `type`/`interface` whose name contains
 * > `Context`, or a named config/port/file-backed object that functions as
 * > one (`Env`, `ResolvedEnvironment`, `EtapiConfig`, `OtelFileConfig`,
 * > `FeatureFlagPort`, `PriceCatalogue`, the 25 `*Modes` families). A usage
 * > is not a definition. A structural mirror counts as its own definition
 * > (it is a separate declaration that can drift). Inputs/results
 * > (`Resolve*Input`, `*Result` unions, `*DenyCode` unions) are counted
 * > only where listed in the services/security rows; elsewhere they are
 * > excluded. `environment.config.json` and wrangler vars+bindings count as
 * > one entry each in the 77.
 *
 * Seed numbers (re-derived on the PR base by exhaustive re-measurement,
 * NOT copied from the `3e516f1c` survey — the recount is
 * `~/workspace/6528-recount.md`; the seed reconciliation is
 * `docs/architecture/survey/platform/6528-census-seed.md`):
 * - app-created: 211 = 132 itemized `*Context` rows (this baseline) − 2
 *   alias rows (`BrokerOrderRouteContext`, `HuntAppContext` — type aliases,
 *   not shapes) − 2 config-named rows (counted inside the 77 instead) + 1
 *   `PlatformIdentity` (a counted non-`*Context*` name) + 77 config
 *   objects + 3 client React contexts + 2 unitemized Tier A companion
 *   shapes (recorded allowance — see below).
 *
 * Phase 2 (#6540, 2026-11-25) raises the baseline 209 → 210 with ONE
 * row: `UniversalEnvContext` (`src/config/environment.ts`, CANONICAL) —
 * the one universal env context the programme adds (survey
 * `target-state-counts.md` §2, `per-domain-end-state.md` D1). Its
 * nested dimension types (`UniversalPlatformDimension`,
 * `UniversalTenantDimension`, `UniversalUserDimension`,
 * `UniversalSettingSources`) and its input (`ResolveUniversalInput`)
 * deliberately carry no `Context` name, so they are not separate
 * contexts (survey §1.1: nested sections are not contexts) and add
 * no further rows. At that phase, counting the excluded server
 * `OfferContext` would have made 211; the current #3122 pin baseline
 * adds `AgentScheduleToolContext`, so counting the excluded row would
 * now make 212.
 *
 * Issue #3122 raises the baseline 210 → 211 with one canonical
 * `AgentScheduleToolContext` row in `src/agents/mcpAdapter.ts`. This narrow
 * schedule-tool adapter port carries only the environment, owner-login
 * accessor, action executor, loop-origin accessor, and goals-only flag;
 * reusing the broad `McpToolContext` would inject unrelated command,
 * database, session, and permission dependencies into this capability.
 *
 * Issue #6604 raises the baseline 211 → 213 with TWO rows in
 * `src/supra/suprareg/api/catalogRoutes.ts`: `CatalogRouteDeps` (route, CANONICAL
 * — the route-module context for the catalog API, the same shape every
 * other route module carries) and `ScreenerExecutionContext`
 * (execution-identity, MIRROR — the structural mirror of the
 * orchestrator's execution context, the schedules.ts / stockCopilot.ts /
 * copilotChannels.ts idiom; routes do not import the orchestrator, so
 * each route module carries its own mirror).
 *
 * Issue #6731 adds ONE row: `HuntAppContext` (`src/api/huntHonoApp.ts`,
 * route, ALIAS) — a type alias for Hono's `Context<{ Bindings: Env }>`,
 * the route-module context for the hunt API, the same idiom as the
 * `BrokerOrderRouteContext` alias row. The itemized baseline grows
 * 133 → 134 rows; the app-created total stays 213 because the row is
 * an ALIAS and cancels in the counted − alias arithmetic.
 *
 * Issue #6762 raises the baseline 213 → 214 with ONE row:
 * `ResolvedRunContext` (`src/services/scheduledReports.ts`, services-io,
 * CANONICAL) — the run-record carrier that takes dispatch-resolved
 * input/defaults/provenance/lineage to the canonical store seam. No
 * existing context answers that question (`RunBrokerContext` carries
 * only the broker tuple), so the carrier is the canonical shape for
 * stamping, defined once at the seam it feeds. The itemized baseline
 * grows 134 → 135 rows.
 *
 * Phase 4 (#6714) lowers the baseline 214 → 211:
 * FIVE rows removed: the 5 `ScreenerExecutionContext` mirrors
 * (`src/supra/supravia/adapters/orchestratorWorkerHost.ts`, `src/server/routes/handlers/screenerResearch.ts`,
 * `src/supra/supratik/doors/schedulesHandler.ts`, `src/server/routes/handlers/copilotChannels.ts`,
 * `src/server/routes/handlers/stockCopilot.ts`) — each now imports the canonical
 * type from `src/supra/suprares/core/screenerBaselineBinding.ts`, which
 * stays as the single definition. The 2 inline shadows
 * (`reports.ts`, `workspace.ts` / `thinkAdapter.ts`) were anonymous or
 * loosened shapes, never baseline rows, so they change no count.
 * TWO rows added: the DO route shell's `DoRoutePlatformContextOutcome`
 * + `DoRoutePlatformContextDeps` (`src/supra/suprasec/doors/doRoutePlatformContext.ts`,
 * the third composition boundary) — the same precedent as the API/MCP
 * boundaries' outcome/deps rows (`ApiRequestContextOutcome` /
 * `ApiRequestContextDeps`, `McpToolContextOutcome` /
 * `McpToolContextDeps`). Its `DoRoutePlatformContextDenyCode` is a
 * §0 deny-code union and lives in EXCLUDED, not counted.
 *
 * Phase 5 (#6983) lowers the total 211 → 128 and the baseline to 48
 * rows: all 83 DI bags retired — 25 orchestrator ports, 57 route
 * shapes, and the `BrokerOrderRouteContext` alias (which dies with
 * `EtradeBroker`; its row is removed and the alias arithmetic cancels,
 * so the alias removal changes no total). The stale
 * `CanonicalReportSeedContext` row is also removed (the type was
 * already gone from code, retired by #6101; removing the row changes
 * no total). The end state keeps 4 contexts: `ExecutionContext`
 * (platform), `UniversalEnvContext` (+ its `*Deps` carriers), and the
 * boundary outcome/deps rows. `HuntAppContext` (ALIAS) stays — it is
 * Hono's `Context`, not a DI bag.
 *
 * Phase 6 (#1024 P2, 2026-12-04) raises the total 130 → 131 with ONE
 * new canonical row: `ApiAuthContext` (the one Hono adapter's
 * per-request auth carrier, `src/api/handlerContract.ts` — the
 * `Variables.auth` shape contract handlers read; it cannot reuse the
 * old router's `ApiRequestContext` seam, which the adapter replaces,
 * or the engine's run context, which is a different layer — an HTTP
 * request, not a job run). `ContractAppContext` (ALIAS) is Hono's
 * `Context` for the contract app, the `HuntAppContext` precedent; an
 * alias cancels in the total, so it changes no total.
 *
 * Issue #6892 raises the total 132 → 133 with ONE new mirror row:
 * `ResearchStepContextFields` (`src/supra/supraflo/adapters/researchPipelineJobs.ts`,
 * MIRROR of the platform `JobStepContext` / `PlatformStepContext`) —
 * the per-stage input carrier `registerResearchSteps` forwards the
 * #5781 platform step context (attempt / stepName / stepCount /
 * config) through; it names no new execution context of its own, so
 * the shape is a mirror, not a canonical context.
 *
 * Issue #7603 raises the total 135 → 137 with TWO rows in
 * `src/supra/supratik/ports/tick.ts`: `GoalExecutionContext`
 * (execution-identity, CANONICAL — the per-goal firing context the
 * extracted portable goal-tick engine hands its operation port; the
 * inline `onCron` loop carried these as locals, and no existing
 * context answers for a goal firing) and `GoalTickContextInputs`
 * (execution-identity, CANONICAL — the tick-wide tenant + governed-halt
 * inputs the host adapter resolves once per tick). Both are the
 * engine's own port shapes, defined once at the seam they serve.
 * - platform-provided: 3 types (Workers `ExecutionContext` at
 *   `scheduled`/`queue`/`email`, `DurableObjectState` at 3 constructors,
 *   Agents-SDK `AgentContext`) — 5 rows in the survey's §1.6 table, 7
 *   check sites in this pin.
 * - test-only: 0.
 *
 * JUDGMENT CALL — server `OfferContext` (DECISION: EXCLUDED, total stays 211):
 * a second, distinct `OfferContext` definition exists at
 * `src/services/upgradeOffers.ts:758` (`{ trigger, shownAtMs? }`, the
 * audit-only payload the client passes to the mint routes; the counted
 * client one is `src/client/commercialApi.ts:572`). It predates the
 * baseline — the survey missed it, it is not new. Under §0 as written it
 * is an *input* not listed in the services/security rows, so the survey's
 * applied practice excludes it and the total stays 211. If it were
 * counted, the total would be 212. The row is in EXCLUDED below with this
 * reason, so the decision is visible in the pin, not hidden. (Recount
 * §1.3; census seed §2.)
 *
 * Config-80 decomposition (DECISION: survey arithmetic recorded, current
 * inventory includes three post-seed config JSON files):
 * the survey's own arithmetic does not pin down which misc objects are
 * inside the 77 — §0 enumerates 70 before misc (implying 7 misc) while
 * §1.5 excludes 2 JSON files from the 18 (implying 68 + 9 misc); the total
 * is 77 either way. This pin therefore does NOT recompute the 77 from
 * parts: it asserts the 75 enumerated components exist (25 named
 * components + 50 files: 25 `*Modes` files, 23 `config/*.json` files,
 * `environment.config.json`, `wrangler.jsonc`), asserts all 24 misc
 * objects named in §1.5 exist (a superset check), and records 82 as
 * census data. The §0 reading (70 + 7) is the one stated in the census
 * seed; the §1.5 reading (68 + 9) is recorded alongside it.
 * Issue #6709 adds `config/brand.json` after the seed; the current
 * `deployment-rollout.json` and `quality-gates.json` bring the JSON-file
 * inventory to 21, the enumerated count to 73, and the recorded total to 80.
 * Issue #7156 adds `config/webhook-endpoints.json` (the managed-webhook
 * endpoint registry): inventory 22, enumerated 74, recorded total 81.
 * Issue #7420 adds `src/supra/supratik/config/system-schedules.json` (the system-schedule
 * definitions): inventory 23, enumerated 75, recorded total 82.
 *
 * Unitemized Tier A allowance (SEED GAP, flagged not hidden):
 * the survey reports 17 Tier A definitions but itemizes 15 by name; the 2
 * companion shapes were never named, and no candidate rows exist in the
 * measured set that are Tier-A execution shapes outside the 15 named
 * (every measured `*Context` row is accounted for in the baseline or in
 * EXCLUDED with a reason). The pin therefore carries them as a recorded
 * allowance of 2 — the design's "itemize all 209 at seed time" could not
 * be satisfied from the survey as written. Itemizing the 2 companions is
 * follow-up census work, not a silent "unknown" row.
 *
 * Why a pure regex cannot reproduce 211: the anchored regex finds 176
 * `*Context` definitions in `src/`; 45 of those are EXCLUDED boundary
 * rows (inputs/results, deny-codes, domain-internal parameter objects,
 * shapes of counted items, UI prop types), leaving 131 counted rows;
 * the remaining 80 of the 211 are non-`*Context*` entries (77 config +
 * `PlatformIdentity` + 3 React consts, which are `const` declarations,
 * not types) plus the 2 unitemized Tier A shapes, minus the alias and
 * the 2 config-named rows (see the formula above). The pin's authority
 * is the census list checked against the enumeration, not the raw regex
 * count.
 *
 * Hermeticity: the pin reads FILES only — never env, never the network,
 * never git. Scope is `src/` (`.ts`/`.tsx`); `tests/` is scanned
 * separately and must define no `*Context` type.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_TIMEOUTS } from "../config/timeouts";

type Kind =
  | "execution-identity"
  | "di-ports"
  | "route"
  | "security"
  | "mcp"
  | "services-io"
  | "config-env"
  | "client-data";
type Disposition = "CANONICAL" | "MIRROR" | "ALIAS" | "CONFIG-ENTRY";

const KINDS: ReadonlySet<string> = new Set([
  "execution-identity",
  "di-ports",
  "route",
  "security",
  "mcp",
  "services-io",
  "config-env",
  "client-data",
]);
const DISPOSITIONS: ReadonlySet<string> = new Set(["CANONICAL", "MIRROR", "ALIAS", "CONFIG-ENTRY"]);

/** Recorded census data (see the header — 82 and 2 are recorded, not recomputed). */
const RECORDED_CONFIG_TOTAL = 82;
const RECORDED_UNITEMIZED_TIER_A = 2;
const RECORDED_APP_CREATED_TOTAL = 138; // #7743: + PlatformContext (the ONE canonical platform context, CANONICAL) // #5781: + PlatformStepContext (MIRROR of the platform WorkflowStepContext; consumers read attempt/step/config through it, no app-created execution context) // #7156: + config/webhook-endpoints.json (managed-webhook registry data, CONFIG-ENTRY) // #6892: + ResearchStepContextFields (MIRROR of the platform JobStepContext/PlatformStepContext; registerResearchSteps forwards attempt/stepName/stepCount/config into every stage input as optional fields, no app-created execution context) // #7420: + src/supra/supratik/config/system-schedules.json (system-schedule definitions, CONFIG-ENTRY) // #7603: + GoalExecutionContext + GoalTickContextInputs (portable goal-tick engine port shapes, CANONICAL)

/** [file, name, kind, disposition] — shrink-only baseline (55 rows). */
const BASELINE: Array<[string, string, Kind, Disposition]> = [
  ["src/agentic/chainExecutor.ts", "ChainExecutionContext", "execution-identity", "CANONICAL"],
  ["src/agents/mcpAdapter.ts", "AgentScheduleToolContext", "mcp", "CANONICAL"],
  [
    "src/supra/suprares/core/screenerBaselineBinding.ts",
    "ScreenerExecutionContext",
    "execution-identity",
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/pipeline.ts",
    "PipelineStageContext",
    "execution-identity",
    "CANONICAL",
  ],
  [
    "src/supra/suprareg/api/catalogRoutes.ts",
    "ScreenerExecutionContext",
    "execution-identity",
    "MIRROR",
  ],
  ["src/agents/trading-agent.ts", "TradingServiceContext", "execution-identity", "CANONICAL"],
  ["src/api/huntHonoApp.ts", "HuntAppContext", "route", "ALIAS"],
  ["src/api/honoAdapter.ts", "ContractAppContext", "route", "ALIAS"],
  ["src/api/handlerContract.ts", "ApiAuthContext", "route", "CANONICAL"],
  ["src/client/ScannerPanel.tsx", "ScanRunContext", "client-data", "CANONICAL"],
  ["src/client/commercialApi.ts", "OfferContext", "client-data", "CANONICAL"],
  ["src/client/platformContextStore.ts", "PlatformContext", "client-data", "CANONICAL"],
  [
    "src/client/scheduledOptionsManager/ScheduleCard.tsx",
    "ScheduleRowContext",
    "client-data",
    "CANONICAL",
  ],
  ["src/client/trading/tradeOrderContext.ts", "TradeOrderContext", "client-data", "CANONICAL"],
  ["src/config/environment.ts", "UniversalEnvContext", "config-env", "CANONICAL"],
  ["src/config/platformContext.ts", "PlatformContextCacheLimits", "config-env", "CONFIG-ENTRY"],
  [
    "src/supra/supraset/ports/featureFlagPorts.ts",
    "FeatureEvaluationContext",
    "config-env",
    "CONFIG-ENTRY",
  ],
  ["src/mcps/openaimp/handler.ts", "OpenaimpMcpHandlerContext", "mcp", "CANONICAL"],
  ["src/patterns/interfaces.ts", "McpToolContext", "mcp", "CANONICAL"],
  [
    "src/supra/suprasec/doors/apiRequestContext.ts",
    "ApiRequestContextDeps",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/apiRequestContext.ts",
    "ApiRequestContextOutcome",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "LedgerWriteContextLog",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "ObserveLedgerWriteContextInput",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "ResolveLedgerWriteContextHeaderInput",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "ResolveLedgerWriteContextInput",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/doRoutePlatformContext.ts",
    "DoRoutePlatformContextDeps",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/doRoutePlatformContext.ts",
    "DoRoutePlatformContextOutcome",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ExecutionContext",
    "execution-identity",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ExecutionContextAuthority",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ExecutionContextRequestEcho",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "NarrowExecutionContextInput",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ResolveExecutionContextInput",
    "security",
    "CANONICAL",
  ],
  ["src/supra/suprasec/doors/mcpToolContext.ts", "McpToolContextDeps", "security", "CANONICAL"],
  ["src/supra/suprasec/doors/mcpToolContext.ts", "McpToolContextInput", "security", "CANONICAL"],
  ["src/supra/suprasec/doors/mcpToolContext.ts", "McpToolContextOutcome", "security", "CANONICAL"],
  [
    "src/supra/suprasec/core/authz/obligations.ts",
    "ObligationEvaluationContext",
    "security",
    "CANONICAL",
  ],
  ["src/supra/suprasec/doors/platformContext.ts", "PlatformContextFacts", "security", "CANONICAL"],
  ["src/supra/suprasec/doors/platformContext.ts", "PlatformContextPorts", "security", "CANONICAL"],
  ["src/supra/suprasec/doors/platformContext.ts", "PlatformContextResult", "security", "CANONICAL"],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "PlatformContextSources",
    "security",
    "CANONICAL",
  ],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "ResolvePlatformContextInput",
    "security",
    "CANONICAL",
  ],
  ["src/services/accountBindings.ts", "ExecutionAccountContext", "execution-identity", "CANONICAL"],
  [
    "src/services/accountBindings.ts",
    "ValidatedExecutionAccountContext",
    "services-io",
    "CANONICAL",
  ],
  ["src/supra/supraflo/core/jobPipelineEngine.ts", "RunContext", "execution-identity", "CANONICAL"],
  [
    "src/supra/supraflo/core/jobPipelineSteps.ts",
    "JobStepContext",
    "execution-identity",
    "CANONICAL",
  ],
  [
    "src/supra/supraflo/core/stepExecutionPolicy.ts",
    "PlatformStepContext",
    "execution-identity",
    "MIRROR",
  ],
  ["src/supra/supratik/ports/tick.ts", "GoalExecutionContext", "execution-identity", "CANONICAL"],
  ["src/supra/supratik/ports/tick.ts", "GoalTickContextInputs", "execution-identity", "CANONICAL"],
  [
    "src/supra/supraflo/adapters/researchPipelineJobs.ts",
    "ResearchStepContextFields",
    "execution-identity",
    "MIRROR",
  ],
  ["src/services/optionsProviderContext.ts", "TenantProviderContext", "security", "CANONICAL"],
  ["src/services/runBrokerContext.ts", "ResolveRunBrokerContextInput", "services-io", "CANONICAL"],
  ["src/services/runBrokerContext.ts", "RunBrokerContext", "execution-identity", "CANONICAL"],
  ["src/services/scheduledReports.ts", "ResolvedRunContext", "services-io", "CANONICAL"],
  ["src/types.ts", "ShardChainContext", "execution-identity", "CANONICAL"],
  [
    "src/supra/supraset/core/platformContext.ts",
    "PlatformContext",
    "execution-identity",
    "CANONICAL",
  ],
];

/** [file, name, kind, reason] — boundary rows: measured, excluded, dispositioned. */
const EXCLUDED: Array<[string, string, Kind, string]> = [
  [
    "src/actors/actorPorts.ts",
    "TurnContext",
    "security",
    "domain-internal parameter object (actor ports), not a counted context (recount §1.3)",
  ],
  [
    "src/aspects/loggingAspect.ts",
    "AgentAspectContext",
    "security",
    "domain-internal parameter object (logging aspect), not a counted context (recount §1.3)",
  ],
  [
    "src/aspects/loggingAspect.ts",
    "AspectContext",
    "security",
    "domain-internal parameter object (logging aspect), not a counted context (recount §1.3)",
  ],
  [
    "src/aspects/transactionAspect.ts",
    "TransactionContext",
    "security",
    "domain-internal parameter object (transaction aspect), not a counted context (recount §1.3)",
  ],
  [
    "src/client/components/ui/ContextStrip.tsx",
    "ContextStripChangeTone",
    "security",
    "UI component prop type, not a context (recount §1.3)",
  ],
  [
    "src/client/components/ui/ContextStrip.tsx",
    "ContextStripProps",
    "security",
    "UI component prop type, not a context (recount §1.3)",
  ],
  [
    "src/client/options/OptionsResearchPanel.tsx",
    "ChainContextValue",
    "security",
    "shape of counted ChainContext (OptionsResearchPanel.tsx:503), not a separate definition (recount §1.3)",
  ],
  [
    "src/client/platformContextStore.ts",
    "PlatformContextResponse",
    "security",
    "underlying type of counted PlatformContext, not a separate definition (recount §1.3)",
  ],
  [
    "src/supra/supraflo/seeds/jobDefinitionParams.ts",
    "ParamDerivationContext",
    "security",
    "domain-internal parameter object (job param registry), not a counted context (recount §1.3)",
  ],
  [
    "src/supra/supratap/ports/providerCapturePorts.ts",
    "ResolvedRunContext",
    "security",
    "domain-internal parameter object (provider capture), not a counted context (recount §1.3)",
  ],
  [
    "src/supra/supraque/ports/messagingPorts.ts",
    "JobContext",
    "security",
    "domain-internal parameter object (messaging ports), not a counted context (recount §1.3)",
  ],
  [
    "src/observability/aspects.ts",
    "ObservabilityAspectContext",
    "security",
    "domain-internal parameter object (observability aspects), not a counted context (recount §1.3)",
  ],
  [
    "src/observability/observabilityPorts.ts",
    "TraceContext",
    "security",
    "domain-internal parameter object (observability ports), not a counted context (recount §1.3)",
  ],
  [
    "src/observability/structuredLogger.ts",
    "StructuredLogContext",
    "security",
    "domain-internal parameter object (structured logger), not a counted context (recount §1.3)",
  ],
  [
    "src/retrieval/hybridRetrieval.ts",
    "ExpandGraphContextOptions",
    "security",
    "domain-internal parameter object (hybrid retrieval), not a counted context (recount §1.3)",
  ],
  [
    "src/retrieval/hybridRetrieval.ts",
    "ExpandGraphContextResult",
    "security",
    "domain-internal result object (hybrid retrieval), not a counted context (recount §1.3)",
  ],
  [
    "src/retrieval/retrievalPorts.ts",
    "GraphContextRow",
    "security",
    "domain-internal parameter object (retrieval ports), not a counted context (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/apiRequestContext.ts",
    "ApiRequestContextDenyCode",
    "security",
    "§0 deny-code union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "LedgerWriteContextHeaderResult",
    "security",
    "§0 result type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/commercialExecutionContext.ts",
    "ObserveLedgerWriteContextOutcome",
    "security",
    "§0 outcome type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/doRoutePlatformContext.ts",
    "DoRoutePlatformContextDenyCode",
    "security",
    "§0 deny-code union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ContextDenyCode",
    "security",
    "§0 deny-code union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "EvaluateExecutionContextResult",
    "security",
    "§0 result type, not listed in the services/security rows; the losing candidate for the unitemized security 21st (recount §1.1/§1.3)",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ExecutionContextMode",
    "security",
    "§0 input/result-adjacent union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "NarrowExecutionContextResult",
    "security",
    "§0 result type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/executionContext.ts",
    "ResolveExecutionContextResult",
    "security",
    "§0 result type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/mcpToolContext.ts",
    "McpToolContextDenyCode",
    "security",
    "§0 deny-code union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "PlatformContextDenyCode",
    "security",
    "§0 deny-code union, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprasec/doors/platformContext.ts",
    "PlatformContextReResolutionEvent",
    "security",
    "§0 event type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprapay/core/cfpayLedger.ts",
    "RecordCfpayLedgerRowContextDeps",
    "security",
    "§0 deps object, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/supra/suprapub/core/optionsRunAlertFormat.ts",
    "OptionsRunAlertContext",
    "security",
    "domain-internal parameter object (options run alerts), not a counted context (recount §1.3)",
  ],
  [
    "src/services/portfolioContextRanking.ts",
    "PortfolioContextFlag",
    "security",
    "domain-internal parameter object (portfolio ranking), not a counted context (recount §1.3)",
  ],
  [
    "src/services/portfolioContextRanking.ts",
    "PortfolioContextFlagKind",
    "security",
    "domain-internal union (portfolio ranking), not a counted context (recount §1.3)",
  ],
  [
    "src/services/portfolioContextRanking.ts",
    "PortfolioContextMarker",
    "security",
    "domain-internal parameter object (portfolio ranking), not a counted context (recount §1.3)",
  ],
  [
    "src/services/portfolioContextRanking.ts",
    "PortfolioContextSnapshot",
    "security",
    "domain-internal parameter object (portfolio ranking), not a counted context (recount §1.3)",
  ],
  [
    "src/services/providerConnections.ts",
    "ResolveScreenExecutionContextInput",
    "security",
    "§0 input type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/services/recommendationKernel.ts",
    "KernelGateContext",
    "security",
    "domain-internal parameter object (recommendation kernel), not a counted context (recount §1.3)",
  ],
  [
    "src/services/recommendationKernel.ts",
    "RankingContext",
    "security",
    "domain-internal parameter object (recommendation kernel), not a counted context (recount §1.3)",
  ],
  [
    "src/services/researchGates.ts",
    "GateContext",
    "security",
    "domain-internal parameter object (research gates), not a counted context (recount §1.3)",
  ],
  [
    "src/supra/suprapub/core/screenerFollowups.ts",
    "StageChainPlanContext",
    "security",
    "domain-internal parameter object (screener followups), not a counted context (recount §1.3)",
  ],
  [
    "src/services/upgradeOffers.ts",
    "OfferContext",
    "client-data",
    "DECISION (see header): server-side mint-route payload input ({ trigger, shownAtMs? }); §0 counts inputs only where listed in the services/security rows, so this second OfferContext is excluded and the total stays 211. The counted OfferContext is the client one (src/client/commercialApi.ts:572). Counting this one would make the total 212.",
  ],
  [
    "src/trading/dataProviders/contract.ts",
    "DataRunContext",
    "security",
    "domain-internal parameter object (data-provider contract), not a counted context (recount §1.3)",
  ],
  [
    "src/trading/options/llmIdeas.ts",
    "ContextLimitedRawOptionsIdeasInput",
    "security",
    "§0 input type, not listed in the services/security rows (recount §1.3)",
  ],
  [
    "src/trading/options/strategies/types.ts",
    "StrategyContext",
    "security",
    "domain-internal parameter object (options strategies), not a counted context (recount §1.3)",
  ],
  [
    "src/trading/options/unifiedOptionsService.ts",
    "OmnichannelContext",
    "security",
    "channel string union, not an object context (recount §1.3)",
  ],
  [
    "src/trading/optionsScreener.ts",
    "ContractScreenContext",
    "security",
    "domain-internal parameter object (options screener), not a counted context (recount §1.3)",
  ],
];

/** [file, name] — the 25 named config components (Env … PriceEntry). */
const CONFIG_NAMES: Array<[string, string]> = [
  ["src/types.ts", "Env"],
  ["src/config/environment.ts", "ResolvedEnvironment"],
  ["src/config/etapiConfig.ts", "EtapiConfig"],
  ["src/config/etapiConfig.ts", "EtapiScreenerConfig"],
  ["src/config/etapiConfig.ts", "EtapiStrategyScoreWeights"],
  ["src/config/etapiConfig.ts", "EtapiStrategyEngineConfig"],
  ["src/config/etapiConfig.ts", "EtapiFitGateConfig"],
  ["src/config/etapiConfig.ts", "EtapiOpportunityScannerConfig"],
  ["src/config/etapiConfig.ts", "EtapiDiscoveryConfig"],
  ["src/config/etapiConfig.ts", "DiscoveryDteWindow"],
  ["src/config/etapiConfig.ts", "EtapiExpirationGroup"],
  ["src/config/etapiConfig.ts", "EtapiLlmIdeasConfig"],
  ["src/config/etapiConfig.ts", "EtapiClientConfig"],
  ["src/config/etapiConfig.ts", "EtapiCacheConfig"],
  ["src/config/etapiConfig.ts", "AiModelDefinition"],
  ["src/config/etapiConfig.ts", "AiConfig"],
  ["src/config/etapiConfig.ts", "VoiceAgentConfig"],
  ["src/config/etapiConfig.ts", "TradingConstraintsConfig"],
  ["src/config/etapiConfig.ts", "ExternalApisConfig"],
  ["src/config/otelModes.ts", "OtelFileConfig"],
  ["src/config/otelConfigPort.ts", "OtelConfigPort"],
  ["src/supra/supraset/ports/featureFlagPorts.ts", "FeatureFlagPort"],
  ["src/supra/supraset/ports/featureFlagPorts.ts", "FeatureEvaluationContext"],
  ["src/data/priceCataloguePorts.ts", "PriceCatalogue"],
  ["src/data/priceCataloguePorts.ts", "PriceEntry"],
];

/** The 25 `*Modes` files in `src/config/` (one entry each in the 77). */
const MODES_FILES: string[] = [
  "src/supra/suprarev/config/adsRevenueModes.ts",
  "src/supra/suprapay/config/agenticPaymentsModes.ts",
  "src/config/apiIngressModes.ts",
  "src/supra/supraflo/core/asyncJobModes.ts",
  "src/config/chatNlqModes.ts",
  "src/config/cloudflareBrowserMiscModes.ts",
  "src/config/discoveryRankingModes.ts",
  "src/config/etradeModes.ts",
  "src/config/goalChainModes.ts",
  "src/config/knowledgeMemoryModes.ts",
  "src/config/marketDataModes.ts",
  "src/config/nlqModes.ts",
  "src/config/otelModes.ts",
  "src/supra/suprapay/config/paymentsFlowModes.ts",
  "src/config/portfolioRepairModes.ts",
  "src/config/privacyModes.ts",
  "src/config/quoteModes.ts",
  "src/supra/supradoc/config/reportGeneratorModes.ts",
  "src/config/restTwinsModes.ts",
  "src/supra/supratik/config/runLedgerModes.ts",
  "src/supra/supratik/config/scheduleListModes.ts",
  "src/supra/supratik/config/scheduleRowModes.ts",
  "src/supra/supratik/config/scheduleSourceModes.ts",
  "src/config/schemaMigrationModes.ts",
  "src/config/screenerModes.ts",
];

/** The 23 `config/*.json` files (one entry each in the 82). */
const CONFIG_JSON_FILES: string[] = [
  "config/ci/enrollment.json",
  "config/brand.json",
  "src/supra/supratik/config/builtin-scheduled-goals.json",
  "config/channel-brokers.json",
  "config/commercial-defaults.json",
  "config/deployment-rollout.json",
  "config/doc-sync-map.json", // #8255 Policy Gate doc-sync map (process config, not a runtime context)
  "config/idp-profile.json",
  "src/supra/supratik/config/job-catalogue.json",
  "config/lifecycle-defaults.json",
  "config/options-reports.json",
  "config/order-capabilities.json",
  "config/otel.json",
  "config/pin-registry.json", // #7748 pin registry
  "config/platform-context.json",
  "config/platform-workers.json", // #7631 platform-worker registry
  "config/profile-limits.json",
  "config/public-data.json",
  "config/ci/quality-gates.json",
  "config/session-limits.json",
  "config/genesis.json", // #7385: sessionstore.json deleted with the agent
  "config/hub-image.json", // #7879 per-hub Docker image budgets
  "config/shard-pacing.json",
  "config/social-rewards.json",
  "config/stock-screener-delivery.json", // #8018 v2 delivery defaults
  "src/supra/supratik/config/system-schedules.json",
  "config/vocabulary.json",
  "config/ci/watchdog.json",
  "config/webhook-endpoints.json",
];

/** [file, name] — the 24 misc `*Config` objects named in survey §1.5 (superset check). */
const MISC_CONFIG: Array<[string, string]> = [
  ["src/config/genesisConfig.ts", "GenesisConfig"], // #7385: SessionQuotaConfig deleted with the agent; genesis config is its deterministic remainder
  ["src/config/platformContext.ts", "PlatformContextCacheLimits"],
  ["src/config/commercialDefaults.ts", "CommercialDefaults"],
  ["src/supra/supratik/config/jobCatalogue.ts", "JobCatalogueFile"],
  ["src/supra/supratik/config/jobCatalogue.ts", "JobCatalogueEntry"],
  ["src/supra/supratik/config/jobCatalogue.ts", "JobCatalogueAgent"],
  ["src/config/tradingAgentConfig.ts", "TradingAgentConfig"],
  ["src/config/researchJobConfig.ts", "ResearchJobConfig"],
  ["src/config/brokerRegistry.ts", "BrokerRegistryEntry"],
  ["src/config/brokerRegistry.ts", "BrokerAssetAccountRegistry"],
  ["src/supra/supratik/config/heartbeatWatchdog.ts", "HeartbeatWatchdogConfig"],
  // Issue #6503 step 13 removed the sibling `HeartbeatDueCheckConfig` row:
  // the renewal/retention due-hour checks are retired (the duties are
  // stored monthly schedules now), so the name no longer exists.
  ["src/config/lifecycleDefaults.ts", "LifecycleDefaults"],
  ["src/config/profileLimits.ts", "ProfileLimits"],
  ["src/supra/suprasec/config/sessionLimits.ts", "SessionLimits"], // #7666 slice 1: moved from src/config/ into the SupraSec home
  ["src/config/vocabulary.ts", "Vocabulary"],
  ["src/config/channelBrokers.ts", "ChannelBrokersConfig"],
  ["src/config/idpProfile.ts", "IdpProfileConfigShape"],
  ["src/config/orderCapabilities.ts", "OrderCapabilities"],
  ["src/config/sloThresholds.ts", "SloThresholds"],
  ["src/config/analyticsLakeConfig.ts", "AnalyticsLakeConfig"],
  ["src/config/opportunityHuntLevels.ts", "OpportunityHuntLevelConfig"],
  ["src/config/researchRules.ts", "ResearchRules"],
];

/** [file, const name] — the 3 client React contexts (consts, not types). */
const REACT_CONTEXTS: Array<[string, string]> = [
  ["src/client/components/ui/PageShell.tsx", "PageChromeContext"],
  ["src/client/components/ui/Toast.tsx", "ToastContext"],
  ["src/client/options/OptionsResearchPanel.tsx", "ChainContext"],
];

/** The counted non-`*Context*` identity name (survey §1.4). */
const PLATFORM_IDENTITY: [string, string] = [
  "src/services/platformIdentity.ts",
  "PlatformIdentity",
];

/** [file, name] — platform-provided receipt rows (3 types, 5 rows). */
const PLATFORM_PROVIDED: Array<[string, string, string]> = [
  ["src/server.ts", "Workers ExecutionContext", "async scheduled("],
  ["src/server.ts", "Workers ExecutionContext", "async queue("],
  ["src/server.ts", "Workers ExecutionContext", "async email("],
  [
    "src/agents/aiSearchAgent.ts",
    "DurableObjectState",
    "constructor(ctx: DurableObjectState, env: Env)",
  ],
  [
    "src/supra/suprares/core/researchExecutor.ts",
    "DurableObjectState",
    "constructor(ctx: DurableObjectState, env: Env)",
  ],
  [
    "src/supra/supravia/adapters/orchestratorWorkerHost.ts",
    "Agents-SDK AgentContext",
    'from "agents"',
  ],
];

/**
 * Strip `//` and `/* *\/` comments, preserving newlines and string contents.
 * A `//` inside a string (e.g. a URL) or a `/*` inside a `//` comment must
 * not start a comment — the naive regex strip gets this wrong (it once
 * swallowed a whole module after the text `evaluations/*` inside a `//` line), so
 * this is a char scanner, not a regex. Limitation, stated plainly: regex
 * literals containing `//` or `/*` are treated as code, and a `//` inside
 * a template `${...}` interpolation is treated as a comment; neither
 * shape occurs on a `*Context` definition line in this repo.
 */
function stripComments(text: string): string {
  const out: string[] = [];
  let i = 0;
  const n = text.length;
  // Frames for template literals: { braceDepth } while inside ${ ... }.
  const interp: number[] = [];
  let mode: "code" | "line" | "block" | "sq" | "dq" | "template" = "code";
  while (i < n) {
    const c = text[i];
    if (mode === "line") {
      if (c === "\n") {
        out.push(c);
        mode = "code";
      }
      i += 1;
      continue;
    }
    if (mode === "block") {
      if (c === "\n") out.push("\n");
      if (c === "*" && i + 1 < n && text[i + 1] === "/") {
        i += 2;
        mode = "code";
      } else {
        i += 1;
      }
      continue;
    }
    if (mode === "sq" || mode === "dq") {
      const q = mode === "sq" ? "'" : '"';
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === q) mode = "code";
      continue;
    }
    if (mode === "template") {
      out.push(c);
      i += 1;
      if (c === "\\" && i < n) {
        out.push(text[i]);
        i += 1;
        continue;
      }
      if (c === "`") {
        mode = "code";
        continue;
      }
      if (c === "$" && i < n && text[i] === "{") {
        out.push(text[i]);
        i += 1;
        interp.push(0);
        mode = "code";
      }
      continue;
    }
    // mode === "code"
    if (c === "'" || c === '"') {
      mode = c === "'" ? "sq" : "dq";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "`") {
      mode = "template";
      out.push(c);
      i += 1;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "/") {
      mode = "line";
      i += 2;
      continue;
    }
    if (c === "/" && i + 1 < n && text[i + 1] === "*") {
      mode = "block";
      i += 2;
      continue;
    }
    if (interp.length > 0) {
      if (c === "{") interp[interp.length - 1] += 1;
      else if (c === "}") {
        if (interp[interp.length - 1] === 0) {
          interp.pop();
          out.push(c);
          i += 1;
          mode = "template";
          continue;
        }
        interp[interp.length - 1] -= 1;
      }
    }
    out.push(c);
    i += 1;
  }
  return out.join("");
}

function walk(dir: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path, out);
    else if (path.endsWith(".ts") || path.endsWith(".tsx")) out.push(path);
  }
}

const CONTEXT_DEF =
  /^\s*(export\s+)?(declare\s+)?(interface|type)\s+(\w*Context\w*)\b.*(\{|=|extends\b)/;

/** Measured `*Context` definitions: key `file\0name` -> definition-line count. */
function measure(dir: string): Map<string, number> {
  const files: string[] = [];
  walk(dir, files);
  const measured = new Map<string, number>();
  for (const file of files.sort()) {
    const text = stripComments(readFileSync(file, "utf-8"));
    for (const line of text.split("\n")) {
      const m = CONTEXT_DEF.exec(line);
      if (!m) continue;
      const key = `${file}\0${m[4]}`;
      measured.set(key, (measured.get(key) ?? 0) + 1);
    }
  }
  return measured;
}

function keyOf(file: string, name: string): string {
  return `${file}\0${name}`;
}

describe("universal context census (#6528 Phase 1)", () => {
  const measured = measure("src");
  const baselineKeys = new Set(BASELINE.map(([f, n]) => keyOf(f, n)));
  const excludedKeys = new Set(EXCLUDED.map(([f, n]) => keyOf(f, n)));
  const allowedKeys = new Set([...baselineKeys, ...excludedKeys]);

  it("the measurement actually ran (walk found the census population)", () => {
    // #6983: the threshold tracks the Phase 5 end state — retiring the
    // 83 DI bags removes one *Context definition per bag, so the measured
    // population falls from ~176 to ~93; 80 leaves headroom while still
    // catching a walk that found nothing.
    expect(measured.size).toBeGreaterThan(80);
  });

  it("no *Context definition exists outside the baseline", () => {
    const offenders: string[] = [];
    for (const [key, count] of measured) {
      if (!allowedKeys.has(key)) {
        const [file, name] = key.split("\0");
        offenders.push(`${file} / ${name} (${count} definition${count === 1 ? "" : "s"})`);
      } else if (count > 1) {
        const [file, name] = key.split("\0");
        offenders.push(`${file} / ${name}: ${count} definitions sharing one file/name row`);
      }
    }
    expect(
      offenders,
      "new *Context definition(s) must reuse the existing context for the question, " +
        "or be recorded in the census with a disposition + reason in the same PR — see #6528 and " +
        "docs/architecture/survey/platform/context-survey-rca-plan.md §0",
    ).toEqual([]);
  });

  it("the app-created context count only shrinks", () => {
    let countedPresent = 0;
    let aliasPresent = 0;
    let configNamedPresent = 0;
    for (const [file, name, , disposition] of BASELINE) {
      if (!measured.has(keyOf(file, name))) continue;
      countedPresent += 1;
      if (disposition === "ALIAS") aliasPresent += 1;
      if (disposition === "CONFIG-ENTRY") configNamedPresent += 1;
    }
    const [identityFile, identityName] = PLATFORM_IDENTITY;
    const identityPresent = readFileSync(identityFile, "utf-8").includes(identityName) ? 1 : 0;
    let reactPresent = 0;
    for (const [file, name] of REACT_CONTEXTS) {
      const text = readFileSync(file, "utf-8");
      if (text.includes(name) && text.includes("createContext")) reactPresent += 1;
    }
    const total =
      countedPresent -
      aliasPresent -
      configNamedPresent +
      identityPresent +
      RECORDED_CONFIG_TOTAL +
      reactPresent +
      RECORDED_UNITEMIZED_TIER_A;
    expect(
      total,
      `context count ${total} exceeds the baselined ${RECORDED_APP_CREATED_TOTAL} ` +
        `(counted *Context rows present ${countedPresent}, alias ${aliasPresent}, ` +
        `config-named ${configNamedPresent}, identity ${identityPresent}, ` +
        `config ${RECORDED_CONFIG_TOTAL}, react ${reactPresent}, ` +
        `unitemized Tier A ${RECORDED_UNITEMIZED_TIER_A}): retire a mirror or record the new ` +
        "definition in the census with a disposition + reason in the same PR — see #6528",
    ).toBeLessThanOrEqual(RECORDED_APP_CREATED_TOTAL);
  });

  it(
    "no test-only *Context definition exists",
    { timeout: TEST_TIMEOUTS.universalContextCensusMs },
    () => {
      const testMeasured = measure("tests");
      const offenders = [...testMeasured.keys()].map((key) => {
        const [file, name] = key.split("\0");
        return `${file} / ${name}`;
      });
      expect(
        offenders,
        "test-only *Context definition(s): tests must import production types, not define " +
          "contexts — see #6528",
      ).toEqual([]);
    },
  );

  it("the platform-provided section is intact (3 types)", () => {
    const missing: string[] = [];
    for (const [file, label, needle] of PLATFORM_PROVIDED) {
      if (!readFileSync(file, "utf-8").includes(needle)) {
        missing.push(`${file}: ${label} (${needle})`);
      }
    }
    expect(missing).toEqual([]);
    const types = new Set(PLATFORM_PROVIDED.map(([, label]) => label));
    expect(types.size).toBe(3);
  });

  it("the non-*Context* counted entries are present (config inventory, misc 23, react 3, identity)", () => {
    const missing: string[] = [];
    for (const [file, name] of CONFIG_NAMES) {
      if (!readFileSync(file, "utf-8").includes(name)) missing.push(`${file}: ${name}`);
    }
    for (const file of MODES_FILES) {
      if (!existsSync(file)) missing.push(`${file}: *Modes file`);
    }
    expect(MODES_FILES.length).toBe(25);
    for (const file of CONFIG_JSON_FILES) {
      if (!existsSync(file)) missing.push(`${file}: config JSON`);
    }
    // Derived invariant (#8168): config JSON on disk == catalogue, no hand count.
    const jsonOnDisk = readdirSync("config")
      .filter((f) => f.endsWith(".json"))
      .sort();
    expect(jsonOnDisk).toEqual(CONFIG_JSON_FILES.map((f) => f.replace("config/", "")).sort());
    expect(existsSync("src/config/environment.config.json")).toBe(true);
    expect(existsSync("wrangler.jsonc")).toBe(true);
    for (const [file, name] of MISC_CONFIG) {
      if (!readFileSync(file, "utf-8").includes(name)) missing.push(`${file}: ${name}`);
    }
    expect(missing).toEqual([]);
  });

  it("the baseline is well-formed (unique file/name rows, known kinds/dispositions)", () => {
    const keys = BASELINE.map(([f, n]) => keyOf(f, n));
    expect(new Set(keys).size).toBe(keys.length);
    const exKeys = EXCLUDED.map(([f, n]) => keyOf(f, n));
    expect(new Set(exKeys).size).toBe(exKeys.length);
    expect(keys.filter((k) => excludedKeys.has(k))).toEqual([]);
    for (const [, , kind, disposition] of BASELINE) {
      expect(KINDS.has(kind), `unknown kind ${kind}`).toBe(true);
      expect(DISPOSITIONS.has(disposition), `unknown disposition ${disposition}`).toBe(true);
    }
    for (const [, , , reason] of EXCLUDED) {
      expect(reason.length).toBeGreaterThan(0);
    }
    expect(BASELINE.length).toBe(55); // #7743: + PlatformContext CANONICAL // #7603: 52 + GoalExecutionContext + GoalTickContextInputs (CANONICAL) // #6892: 51 + ResearchStepContextFields (MIRROR) // #5781: 50 + PlatformStepContext (MIRROR) // #1024 P2: 48 + ContractAppContext (ALIAS) + ApiAuthContext (CANONICAL)
    expect(EXCLUDED.length).toBe(46);
  });
});
