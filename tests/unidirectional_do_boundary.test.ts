import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative, resolve, dirname, sep } from "node:path";
import * as ts from "typescript";

/**
 * Unidirectional Agent -> Platform boundary gate (#6933, program #6928).
 *
 * Platform layers (services, MCPs, workflows, non-conversational API
 * routes) must never call a Durable Object: no actorGateway dispatch /
 * stub, no raw DO-namespace access (idFromName / idFromString / .get),
 * no getAgentByName, and no value-import of the DO-call mechanism
 * (cloudflareActorGateway), of agent DO class modules, or of agent
 * route handlers. The one allowed direction is Agents -> platform; the
 * live chat / Slack / voice Agent entrypoints are the only callers
 * that may dispatch into an agent.
 *
 * Three checks, all AST-based (comments and type positions never count —
 * only code that can execute a DO call):
 *   1. Direct DO-call patterns in value positions.
 *   2. Direct banned value-imports.
 *   3. Transitive value-import closure containing cloudflareActorGateway.
 *
 * Type-only imports are excluded throughout: they erase at compile time
 * and cannot reach a DO. An import counts as a value import only when
 * at least one of its bindings is used in a value position (or it is a
 * side-effect import, which executes the module).
 *
 * The allowlist is the ratchet baseline, not a loophole: every entry
 * names the reason and the owning issue, and a stale entry (file no
 * longer violates) fails with instructions to remove it, so the list
 * only ever shrinks. New DO calls outside the allowlist fail the build.
 *
 * Known DO-owned state with no D1 replacement yet (survey in
 * ~/workspace/cbo-6933/survey.md): the enrichment-runs and
 * track-record reads (DO-owned tables), the goal-lifecycle stub
 * (ScheduledAgent storage; goals-as-schedules redesign), the
 * reconcile RPCs, the mas_settings reads (SupraSet), the Worker
 * cron -> agent dispatch (the firing substrate, DQ3), the
 * per-instance webhook settlement routing, the ticker-push record
 * (TickerAgent DO, #4237), the cfpay ledger (DO-authoritative) and
 * the saga audit chain (#5868). Each is an allowlist entry below,
 * never a silent pass.
 */

const ROOT = process.cwd();
const SCOPE_ROOTS = ["src/services", "src/mcps", "src/workflows", "src/server/routes"];
const GATEWAY_MODULE = "src/services/cloudflareActorGateway.ts";

const BANNED_CALL_NAMES = new Set(["actorGateway", "idFromName", "idFromString", "getAgentByName"]);

/** Agent DO class modules (path relative to repo root). */
const AGENT_CLASS_MODULES = new Set([
  "src/agents/aiSearchAgent.ts",
  "src/agents/browserAgent.ts",
  "src/agents/orchestrator.ts",
  "src/agents/payments-agent.ts",
  "src/agents/report-asset-agent.ts",
  "src/agents/research-agent.ts",
  "src/agents/sandbox-agent.ts",
  "src/agents/scheduled-agent.ts",
  "src/agents/screener-agent.ts",
  "src/agents/ticker-agent.ts",
  "src/agents/trading-agent.ts",
]);

interface AllowEntry {
  reason: string;
  owner: string;
}

/**
 * file:identifier -> entry. A banned call identifier in value position
 * in one of these files is the documented exception, not a violation.
 */
const ALLOWED_CALLS: Record<string, AllowEntry> = {
  "src/server/routes/platform.ts:actorGateway": {
    reason: "Enrichment-status read + telemetry track-record read: data lives only in DO tables (mas_enrichment_runs, ResearchAgent ideas); no D1 home.",
    owner: "#6928 follow-up (enrichment pipeline / research pipeline)",
  },
  "src/server/routes/trading.ts:actorGateway": {
    reason: "Goal-lifecycle stub (ScheduledAgent storage; redesign pending) + Slack forwards (conversational entrypoint exception).",
    owner: "scheduling redesign / conversational",
  },
  "src/server/routes/privacy.ts:actorGateway": {
    reason: "Reconcile RPCs (DO projections) + usage_events erasure: the DO fan-out deletes from three legs and throws if any fails; D1-mirror-only delete would leave DO copies (DSAR violation).",
    owner: "#1765 / #3185",
  },
  "src/server/routes/auth.ts:actorGateway": {
    reason: "Governance-halt seed + identity-profile config: values live in mas_settings in the Orchestrator DO SQLite, not D1.",
    owner: "SupraSet",
  },
  "src/server/routes/queue.ts:actorGateway": {
    reason: "Worker cron -> agent dispatch IS the firing substrate (DQ3); D1 has no timers.",
    owner: "scheduling redesign DQ3",
  },
  "src/server/routes/brokerOrdersWorkerApi.ts:actorGateway": {
    reason: "Worker API forwards the normalized request to the DO handler behind it.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/enrichmentWorkerApi.ts:actorGateway": {
    reason: "Worker API forwards the normalized request to the DO handler behind it.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/payments.ts:actorGateway": {
    reason: "Per-instance webhook settlement routing (money path); settlement store is per-instance DO.",
    owner: "payments",
  },
  "src/server/routes/handlers/schedules.ts:actorGateway": {
    reason: "Ticker-push record RPCs (TickerAgent DO, ADR 0029 D-0) + screener door builders.",
    owner: "#4237 / #6928",
  },
  "src/server/routes/messaging.ts:actorGateway": {
    reason: "Slack forwards — conversational entrypoint exception.",
    owner: "conversational",
  },
  "src/server/routes/core.ts:actorGateway": {
    reason: "POST /api/chat — the live conversational turn, explicitly routed; conversational entrypoint exception.",
    owner: "conversational",
  },
  "src/services/cfpayLedger.ts:idFromName": {
    reason: "mas_transactions ledger owner is the OrchestratorAgent DO; the D1 journal is a projection, DO authoritative.",
    owner: "#6928 follow-up (ledger)",
  },
  "src/workflows/sagaWorkflow.ts:idFromName": {
    reason: "Saga audit forward (hash-chained mas_events needs serialized appends, #5868) + TradingAgent trade proposals (agent capability).",
    owner: "#5868 / trading",
  },
  "src/server/routes/handlers/adminTenantQueues.ts:idFromName": {
    reason: "Raw-namespace DO stub for admin tenant queues; no D1 replacement in this slice.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/dataLifecycle.ts:idFromName": {
    reason: "Raw-namespace DO stub in the Data Lifecycle panel; no D1 replacement in this slice.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/orchestratorMigration.ts:idFromName": {
    reason: "Raw-namespace DO stub for the orchestrator migration RPC; no D1 replacement in this slice.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/searchHub.ts:idFromName": {
    reason: "Raw-namespace AiSearchAgent stub; no D1 replacement in this slice.",
    owner: "#6928 follow-up",
  },
};

/**
 * file:module-substring -> entry. A direct value-import of a banned
 * module in one of these files is the documented exception.
 */
const ALLOWED_IMPORTS: Record<string, AllowEntry> = {
  "src/server/routes/platform.ts:cloudflareActorGateway": {
    reason: "Same DO reads as the call entry above.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/trading.ts:cloudflareActorGateway": {
    reason: "Same goal-lifecycle stub + Slack forwards as the call entry above.",
    owner: "scheduling redesign / conversational",
  },
  "src/server/routes/privacy.ts:cloudflareActorGateway": {
    reason: "Same reconcile RPCs + erasure fan-out as the call entry above.",
    owner: "#1765 / #3185",
  },
  "src/server/routes/auth.ts:cloudflareActorGateway": {
    reason: "Same mas_settings reads as the call entry above (quota now reads D1; the other two stubs stay).",
    owner: "SupraSet",
  },
  "src/server/routes/queue.ts:cloudflareActorGateway": {
    reason: "Same cron -> agent dispatch as the call entry above.",
    owner: "scheduling redesign DQ3",
  },
  "src/server/routes/brokerOrdersWorkerApi.ts:cloudflareActorGateway": {
    reason: "Same Worker API forward as the call entry above.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/enrichmentWorkerApi.ts:cloudflareActorGateway": {
    reason: "Same Worker API forward as the call entry above.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/payments.ts:cloudflareActorGateway": {
    reason: "Same settlement routing as the call entry above.",
    owner: "payments",
  },
  "src/server/routes/handlers/schedules.ts:cloudflareActorGateway": {
    reason: "Same ticker-push RPCs as the call entry above.",
    owner: "#4237 / #6928",
  },
  "src/server/routes/messaging.ts:cloudflareActorGateway": {
    reason: "Same Slack forwards as the call entry above.",
    owner: "conversational",
  },
  "src/server/routes/core.ts:cloudflareActorGateway": {
    reason: "Same /api/chat conversational turn as the call entry above.",
    owner: "conversational",
  },
  "src/services/unifiedReportPipeline.ts:report-asset-agent": {
    reason: "PDF generation is owned by ReportAssetAgent (single owner, #680); the service delegates to the owner.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/opportunityHunt.ts:report-asset-agent": {
    reason: "PDF asset fetch is owned by ReportAssetAgent (single owner, #680).",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/tradingIntegrations.ts:browserAgent": {
    reason: "BrowserAgent owns the transaction-snapshot render + Slack send (browser capability); the route dispatches to the owning agent for that capability, not for platform data.",
    owner: "#6928 follow-up (browser capability service)",
  },
};

/**
 * file -> entry. The file's transitive value-import closure contains
 * cloudflareActorGateway via a door-builder / event-publish hub
 * (scheduledTasksPipeline, screenerPublishers, meshDoors ->
 * pipelineDispatcher) whose functions construct DO stubs. Splitting
 * the hubs so platform code can use the pure parts without the DO
 * constructors is redesign S8 work; until then these files are the
 * pinned baseline — any NEW reacher fails.
 *
 * Populated from the computed graph (see the survey); every entry was
 * verified to reach the gateway only through a named hub.
 */
const ALLOWED_TRANSITIVE: Record<string, AllowEntry> = {
  "src/server/routes/auth.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "SupraSet",
  },
  "src/server/routes/brokerOrdersWorkerApi.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/core.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "conversational",
  },
  "src/server/routes/enrichmentWorkerApi.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/handlers/payments.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "payments",
  },
  "src/server/routes/handlers/schedules.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "#4237 / #6928",
  },
  "src/server/routes/messaging.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "conversational",
  },
  "src/server/routes/platform.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "#6928 follow-up",
  },
  "src/server/routes/privacy.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "#1765 / #3185",
  },
  "src/server/routes/queue.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "scheduling redesign DQ3",
  },
  "src/server/routes/trading.ts": {
    reason: "Direct gateway import — same documented exception as the call/import entry for this file.",
    owner: "scheduling redesign / conversational",
  },
  "src/server/routes/copilotSchedulesWorkerApi.ts": {
    reason: "Reaches the gateway only through the allowlisted schedules handler (direct exception).",
    owner: "#4237 / #6928",
  },
  "src/server/routes/handlers/maintenance.ts": {
    reason: "Reaches the gateway only through the allowlisted schedules handler (direct exception).",
    owner: "#4237 / #6928",
  },
  "src/server/routes/scheduleWebhook.ts": {
    reason: "Reaches the gateway only through the allowlisted schedules handler (direct exception).",
    owner: "#4237 / #6928",
  },
  "src/server/routes/paymentsWorkerApi.ts": {
    reason: "Reaches the gateway only through the allowlisted payments handler (direct exception).",
    owner: "payments",
  },
  "src/server/routes/handlers/etradeBrokerPublish.ts": {
    reason: "Reaches the gateway only through the screenerPublishers event-publish hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/services/scheduledTasks.ts": {
    reason: "Reaches the gateway only through the screenerPublishers event-publish hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/analyzeJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/brokerOrderCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/catalog.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/chainJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/commands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/deliverJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/enrichJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/feedJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/generateJobCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/handler.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/index.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/jobExecutionModeCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/jobStageControlCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/jobStatusCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/meshDoorCommands.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/mcps/openaimp/workerHandler.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/server/routes/handlers/dataProviders.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/server/routes/handlers/stockCopilot.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/server/routes/handlers/workflowRuns.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/server/routes/opsAuditWorkerApi.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/server/routes/opsDataApi.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/services/brokerOrderCreate.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/services/oasfRecords.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/services/pipelineTick.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
  "src/services/stockCopilotIntrospection.ts": {
    reason: "Reaches the gateway only through the meshDoors -> pipelineDispatcher -> scheduledTasksPipeline door-builder hub (E18); splitting the hub so platform code can use the pure parts without the DO constructors is redesign S8 work.",
    owner: "#6928 follow-up (redesign S8)",
  },
};

function posix(p: string): string {
  return p.split(sep).join("/");
}

function collectTsFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
        out.push(full);
      }
    }
  };
  for (const root of SCOPE_ROOTS) {
    const full = join(ROOT, root);
    if (existsSync(full)) walk(full);
  }
  return out.sort();
}

/**
 * Parse cache: the three checks walk the same files, and parsing is the
 * dominant cost (the whole src/ tree). Without the cache the file is
 * parsed three times over and the transitive check exceeds the 25 s
 * test timeout under parallel load.
 */
const PARSE_CACHE = new Map<string, ts.SourceFile>();
function parse(file: string): ts.SourceFile {
  const hit = PARSE_CACHE.get(file);
  if (hit) return hit;
  const source = readFileSync(file, "utf8");
  const scriptKind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  PARSE_CACHE.set(file, sf);
  return sf;
}

function isTypeOnlyImport(node: ts.ImportDeclaration): boolean {
  return !!node.importClause?.isTypeOnly;
}

/**
 * Identifiers used in value positions. Skips type nodes, type-only
 * import/export clauses, `implements` heritage (type-only) and whole
 * import/export declarations (bindings are declarations, not uses).
 * `extends` heritage counts as a value use (the runtime base class).
 * Interface / type-alias declarations are type context throughout:
 * their members are signatures, not values.
 */
function valueUsedIdentifiers(sf: ts.SourceFile): Set<string> {
  const used = new Set<string>();
  const visit = (node: ts.Node, inType: boolean): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isTypeNode(node)) inType = true;
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) inType = true;
    if (ts.isImportClause(node) && node.isTypeOnly) inType = true;
    if (ts.isImportSpecifier(node) && node.isTypeOnly) inType = true;
    if (ts.isExportSpecifier(node) && node.isTypeOnly) inType = true;
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) inType = true;
    if (ts.isIdentifier(node) && !inType) used.add(node.text);
    ts.forEachChild(node, (child) => visit(child, inType));
  };
  visit(sf, false);
  return used;
}

interface ImportEdge {
  /** Resolved repo-relative path, or null for bare / unresolvable specifiers. */
  resolved: string | null;
  /** Raw specifier text, for allowlist matching. */
  specifier: string;
  /** True when the import executes the module at runtime. */
  isValue: boolean;
}

/** Value-effective imports of one file (static + dynamic import()). */
function valueImports(sf: ts.SourceFile, file: string): ImportEdge[] {
  const used = valueUsedIdentifiers(sf);
  const edges: ImportEdge[] = [];
  const resolveSpecifier = (spec: string): string | null => {
    if (!spec.startsWith(".")) return null;
    const base = resolve(dirname(file), spec);
    for (const candidate of [base + ".ts", base + ".tsx", join(base, "index.ts"), join(base, "index.tsx")]) {
      if (existsSync(candidate)) return posix(relative(ROOT, candidate));
    }
    return null;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const spec = node.moduleSpecifier.getText(sf).slice(1, -1);
      const clause = node.importClause;
      let isValue = false;
      if (!clause) {
        isValue = true; // side-effect import executes the module
      } else if (!clause.isTypeOnly) {
        const names: string[] = [];
        if (clause.name) names.push(clause.name.text);
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            names.push(clause.namedBindings.name.text);
          } else {
            for (const el of clause.namedBindings.elements) {
              if (!el.isTypeOnly) names.push(el.name.text);
            }
          }
        }
        isValue = names.some((n) => used.has(n));
      }
      edges.push({ resolved: resolveSpecifier(spec), specifier: spec, isValue });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      // Dynamic import(): executes the module at runtime.
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteral(arg)) {
        edges.push({ resolved: resolveSpecifier(arg.text), specifier: arg.text, isValue: true });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return edges;
}

function isBannedModule(resolved: string | null, specifier: string): string | null {
  if (resolved === GATEWAY_MODULE) return "cloudflareActorGateway";
  if (resolved && resolved.includes("/agents/routes/")) return "agents/routes";
  if (resolved && AGENT_CLASS_MODULES.has(resolved)) {
    return resolved.split("/").pop()?.replace(/\.tsx?$/, "") ?? resolved;
  }
  if (resolved && (resolved.endsWith("/agents/meshRegistryRoute.ts") || resolved.endsWith("/agents/productCatalogRoute.ts"))) {
    return "agent-route-handler";
  }
  return null;
}

/** Banned call identifiers in value positions, per file. */
function bannedCalls(sf: ts.SourceFile): Set<string> {
  const found = new Set<string>();
  const visit = (node: ts.Node, inType: boolean): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isTypeNode(node)) inType = true;
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) inType = true;
    if (ts.isImportClause(node) && node.isTypeOnly) inType = true;
    if (ts.isImportSpecifier(node) && node.isTypeOnly) inType = true;
    if (ts.isExportSpecifier(node) && node.isTypeOnly) inType = true;
    if (ts.isHeritageClause(node) && node.token === ts.SyntaxKind.ImplementsKeyword) inType = true;
    if (!inType) {
      if (ts.isIdentifier(node) && BANNED_CALL_NAMES.has(node.text)) {
        found.add(node.text);
      }
      if (ts.isPropertyAccessExpression(node)) {
        if (BANNED_CALL_NAMES.has(node.name.text)) found.add(node.name.text);
        if (ts.isIdentifier(node.expression) && BANNED_CALL_NAMES.has(node.expression.text)) {
          found.add(node.expression.text);
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, inType));
  };
  visit(sf, false);
  return found;
}

describe("unidirectional Agent -> Platform boundary (#6933)", () => {
  it("no direct DO calls outside the allowlist", () => {
    const violations: string[] = [];
    const seen = new Set<string>();
    for (const file of collectTsFiles()) {
      const rel = posix(relative(ROOT, file));
      // The gateway module IS the mechanism; the boundary is about its
      // callers, and the module's own doc states it is the only module
      // that calls idFromName / idFromString / get.
      if (rel === GATEWAY_MODULE) continue;
      const sf = parse(file);
      for (const name of bannedCalls(sf)) {
        const key = `${rel}:${name}`;
        seen.add(key);
        if (!ALLOWED_CALLS[key]) {
          violations.push(`${rel}: banned DO-call identifier '${name}' in value position`);
        }
      }
    }
    const stale = Object.keys(ALLOWED_CALLS).filter((k) => !seen.has(k));
    expect(stale).toEqual([]);
    expect(violations).toEqual([]);
    // Whole-tree AST scan; 120 s so the check survives parallel load.
  }, 120000);

  it("no direct banned value-imports outside the allowlist", () => {
    const violations: string[] = [];
    const seen = new Set<string>();
    for (const file of collectTsFiles()) {
      const rel = posix(relative(ROOT, file));
      const sf = parse(file);
      for (const edge of valueImports(sf, file)) {
        if (!edge.isValue) continue;
        const banned = isBannedModule(edge.resolved, edge.specifier);
        if (!banned) continue;
        const key = `${rel}:${banned}`;
        seen.add(key);
        if (!ALLOWED_IMPORTS[key]) {
          violations.push(`${rel}: banned value-import of '${edge.specifier}' (${banned})`);
        }
      }
      // Importing the actorGateway binding itself, from any module
      // other than the gateway (the module check above covers that one).
      for (const node of sf.statements) {
        if (!ts.isImportDeclaration(node) || isTypeOnlyImport(node)) continue;
        const spec = node.moduleSpecifier.getText(sf).slice(1, -1);
        let isGatewayImport = false;
        if (spec.startsWith(".")) {
          const base = resolve(dirname(file), spec);
          for (const candidate of [base + ".ts", base + ".tsx", join(base, "index.ts"), join(base, "index.tsx")]) {
            if (existsSync(candidate) && posix(relative(ROOT, candidate)) === GATEWAY_MODULE) {
              isGatewayImport = true;
              break;
            }
          }
        }
        if (isGatewayImport) continue;
        const clause = node.importClause;
        if (!clause?.namedBindings || !ts.isNamedImports(clause.namedBindings)) continue;
        for (const el of clause.namedBindings.elements) {
          if (el.isTypeOnly) continue;
          const imported = el.propertyName ? el.propertyName.text : el.name.text;
          if (imported === "actorGateway") {
            const key = `${rel}:actorGateway`;
            seen.add(key);
            if (!ALLOWED_IMPORTS[key]) {
              violations.push(`${rel}: banned value-import of the 'actorGateway' binding from '${spec}'`);
            }
          }
        }
      }
    }
    const stale = Object.keys(ALLOWED_IMPORTS).filter((k) => !seen.has(k));
    expect(stale).toEqual([]);
    expect(violations).toEqual([]);
    // Whole-tree AST scan; 120 s so the check survives parallel load.
  }, 120000);

  it("no transitive value-import of cloudflareActorGateway outside the allowlist", () => {
    const files = collectTsFiles();
    const graph = new Map<string, string[]>();
    for (const file of files) {
      const rel = posix(relative(ROOT, file));
      const sf = parse(file);
      const deps: string[] = [];
      for (const edge of valueImports(sf, file)) {
        if (edge.isValue && edge.resolved) deps.push(edge.resolved);
      }
      graph.set(rel, deps);
    }
    // Include every parsed src module as a graph node so closures can
    // walk through files outside the four roots (agent modules, etc.).
    const allSrc: string[] = [];
    const walkSrc = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkSrc(full);
        else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) allSrc.push(full);
      }
    };
    walkSrc(join(ROOT, "src"));
    for (const file of allSrc) {
      const rel = posix(relative(ROOT, file));
      if (graph.has(rel)) continue;
      graph.set(rel, valueImports(parse(file), file).filter((e) => e.isValue && e.resolved).map((e) => e.resolved as string));
    }
    const reachesGateway = (start: string): boolean => {
      const seen = new Set<string>();
      const stack = [start];
      while (stack.length > 0) {
        const cur = stack.pop() as string;
        if (cur === GATEWAY_MODULE) return true;
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const dep of graph.get(cur) ?? []) stack.push(dep);
      }
      return false;
    };
    const violations: string[] = [];
    const seen = new Set<string>();
    for (const file of files) {
      const rel = posix(relative(ROOT, file));
      // The gateway module is the closure's root; reaching itself is vacuous.
      if (rel === GATEWAY_MODULE) continue;
      if (!reachesGateway(rel)) continue;
      seen.add(rel);
      if (!ALLOWED_TRANSITIVE[rel]) {
        violations.push(`${rel}: transitive value-import reaches ${GATEWAY_MODULE}`);
      }
    }
    const stale = Object.keys(ALLOWED_TRANSITIVE).filter((k) => !seen.has(k));
    expect(stale).toEqual([]);
    expect(violations).toEqual([]);
    // Whole-tree AST scan + closure; 120 s so the check survives parallel load.
  }, 120000);
});
