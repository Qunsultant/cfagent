/**
 * Issue #992: NLQ ports (scheduling + stock-screen bindings for the NLQ executor) — extracted from
 * OrchestratorAgent (src/agents/orchestrator.ts) with no behaviour
 * change. The class keeps state/lifecycle ownership and composes
 * these functions through the context builder in orchestrator.ts;
 * each function receives its dependencies explicitly via
 * NlqPortsContext.
 */

import type { AgentContext, ScheduleOptions } from "agents";
import { defaultUniverseId } from "../../config/defaultUniverse";
import type { AgentScheduleItem, Env, StockScreenerFilter } from "../../types";
import type { NLQSchedulingPort, NLQSocialBriefPort, NLQStockScreenPort, NLQStockScreenRunResult } from "../nlq";
import type { ScreenerRunRequest } from "../../supra/suprares/ports/screenerPorts";
import type { ScreenerDoors } from "../../supra/suprares/doors/screenerDoors";
import type { SocialBriefStore } from "../social/briefStore";
import type { SchedulesRouteDeps } from "../../server/routes/handlers/schedules";
import {
  buildParentScreenCommand,
  shardsForUniverse,
} from "../../workflows/screenExecutionBroker";
import { createWorkflowPorts } from "../../workflows/createWorkflowPorts";
import { workflowTenantId } from "../../workflows/screenerWorkflowRoutes";
import {
  assertWorkflowJobCommand,
  WorkflowError,
  workflowStatusUrl,
  type WorkflowCollation,
  type WorkflowJobCommand,
  type WorkflowPort,
} from "../../workflows/workflowPorts";
import { readJobHistory } from "../../data/createShardJobPorts";
import {
  resolveChatAwaitDeadlineMs,
  resolveChatAwaitPollMs,
} from "./chatAwaitBudget";
import { resolvePollingConfigFromEnv } from "../../client/pollingConfig";
import { resolveEnvironmentConfig } from "../../config/environment";
import type { ShardJobRow } from "../../data/shardJobPorts";
import { meshTraceStoreForEnv } from "../../data/createMeshTracePorts";
import { resolveScreenProviderForRun } from "../../services/tenantProviders";
import { childContextOfTraceparent } from "../../observability/meshTrace";
import {
  listScheduledReports,
  resolveCanonicalReportBody,
  type ScheduledReportHit,
} from "../../services/scheduledReports";
import { createFeatureFlagPort } from "../../features/createFeatureFlagPort";
import { checkPaymentBudgetViaDoor } from "./meshDoors";
import { isValidEmailFormat } from "@supra/sec/throttle/webhookReplay";
import {
  buildPaidScreenSubmission,
  resolvePaidScreenAccount,
  type PaidScreenStorePorts,
} from "../../services/paidScreenSubmission";
import {
  startPaymentWorkflowViaBinding,
  type PaymentWorkflowBinding,
} from "../../services/paymentWorkflowSubmission";
import {
  createPriceCatalogueAdapter,
  ensurePriceCatalogueSchema,
} from "../../data/createPriceCataloguePorts";
import {
  createCommercialAdapter,
  ensureCommercialSchema,
} from "../../data/createCommercialPorts";
import {
  createSubscriptionAdapter,
  ensureSubscriptionSchema,
} from "../../data/createSubscriptionPorts";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/nlqPorts",
});

/**
 * Ports the NLQ-port constructors receive from the class. The schedule
 * functions are the Agent base class's own methods, bound by the class
 * with the `keyof this` cast the SDK signature requires (the same
 * binding routeRequest's contexts use).
 */
/**
 * Issue #3121 (SupraTik phase 1, item 7) — the SDK scheduler surface
 * on ScheduledAgent "default", as a typed stub. The orchestrator's
 * NLQ scheduling port arms through it (remote arming): NLQ-created
 * schedules land on the scheduler host, where the callbacks resolve
 * (item 2). The five methods are the Agent base-class scheduler
 * surface, already abstracted by SchedulesRouteDeps (callback as
 * a plain string — no `keyof this` cast needed at the call site).
 * Type-only import of the routes context: no runtime cycle.
 */
export type ScheduledAgentScheduleStub = Pick<
  SchedulesRouteDeps,
  "listSchedules" | "getScheduleById" | "cancelSchedule" | "schedule" | "scheduleEvery"
>;

export interface NlqPortsDeps {
  schedule: (when: Date | number | string, callback: string, payload?: unknown, options?: ScheduleOptions) => Promise<unknown>;
  scheduleEvery: (intervalSeconds: number, callback: string, payload?: unknown) => Promise<unknown>;
  cancelSchedule: (id: string) => Promise<boolean>;
  listSchedules: () => Promise<unknown[]>;
  getScreenerDoors: (userLogin?: string) => ScreenerDoors;
  getSocialBriefStore: () => SocialBriefStore | null;
  /**
   * Issue #2369: the worker env — the workflow composition
   * root, the IAAA tenant resolution and the canonical-body
   * R2 resolution all read it.
   */
  env: Env;
  /**
   * Issue #2369: the orchestrator instance's SQL storage —
   * the mas_reports read-back for workflow-run results (the
   * canonical copies live in this instance's own store).
   */
  ensureTables: () => AgentContext["storage"]["sql"];
  /**
   * Issue #2369 test seam: workflow port override (a
   * binding-seam fake). Absent → createWorkflowPorts(env)
   * per call; explicit null → the workflow path is
   * unavailable and the port refuses coded (issue #4278 —
   * the legacy direct call is gone; a screen is a workflow
   * run or it does not run).
   */
  workflowPort?: WorkflowPort | null;
  /**
   * Issue #2369 test seam: D1 job-history reader override.
   * Absent → readJobHistory(env, ...) (the projection read
   * behind /api/jobs/history).
   */
  readWorkflowJobHistory?: (tenantId: string, chainId: string) => Promise<ShardJobRow[] | null>;
  /** Issue #2369 test seams: await cadence/bound. Absent → the production defaults below. */
  workflowPollIntervalMs?: number;
  workflowAwaitDeadlineMs?: number;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  /**
   * Issue #2428 (Agent Mesh S17): the in-flight turn's mesh
   * traceparent resolver — the workflow command built here is
   * stamped with it (the #1743 traceparent field), so the run
   * joins the turn's trace. Absent → the command carries no
   * traceparent: the run is untraced (the registry's recorded
   * break), never stamped with a minted-after-the-fact trace.
   */
  traceparent?: () => string | undefined;
  /**
   * Issue #2428 test seam: trace hop store override. Absent →
   * the env-resolved store (createMeshTracePorts); explicit
   * null → hop recording off for this context.
   */
  traceStore?: import("../../data/meshTracePorts").MeshTraceStore | null;
  /**
   * Issue #2378 (Agent Mesh S10, G5) paid-path seams. All
   * optional; the production defaults derive from `env`
   * exactly as the routes derive theirs (flag port, catalogue
   * adapter, commercial/subscription adapters, the
   * PAYMENT_WORKFLOW binding).
   */
  /** Monetization (Flagship) flag read for the paid branch. Absent → createFeatureFlagPort(env).isEnabled("monetization"). */
  monetizationOn?: () => Promise<boolean>;
  /**
   * Stored catalogue price (USD) for the stock family.
   * Absent → the price-catalogue adapter's getPrice("stock") —
   * null when the catalogue is unbound or carries no stock
   * price, and the paid path then fails closed before any
   * budget check or workflow start (no amount is invented).
   */
  paidScreenPriceUSD?: () => Promise<number | null>;
  /**
   * PaymentsAgent budget check behind the S5 door machinery.
   * Absent → checkPaymentBudgetViaDoor(env, actingLogin, input)
   * — the door stamps the spend-attribution agentId and
   * carries the acting login as the separate requester.
   */
  paidBudgetCheck?: (
    actingLogin: string,
    input: { operation: string; amountCents: number },
  ) => Promise<{ allowed: boolean; reason?: string }>;
  /**
   * Checkout contact email for a chat paid request. NO
   * production default exists: no verified email is carried
   * by a chat turn in this codebase (the routes take the
   * caller's checkout contact for the same reason). Issue
   * #4435: the in-turn receipt email rides the mesh door's
   * tool call, not this port — this seam is the fallback for
   * a composed source only. Until one is composed in, the
   * paid branch refuses honestly when monetization is on
   * rather than inventing one.
   */
  checkoutEmail?: () => string | null | Promise<string | null>;
  /**
   * Commercial + subscription stores for the fail-closed
   * account resolution. Absent → the env adapters; an
   * explicit null (or unbound AGENT_DB) leaves the resolver
   * store-less, which it refuses. Tests pin explicit stores.
   */
  paidScreenStores?: PaidScreenStorePorts | null;
  /** PAYMENT_WORKFLOW binding seam — the only place a payment workflow is started from. Absent → env.PAYMENT_WORKFLOW. */
  paymentWorkflowBinding?: PaymentWorkflowBinding | null;
  /**
   * Best-effort PaymentWorkflow instance status read — the
   * workflow's own status surface. Absent → the binding's
   * get(id).status(); null when unreadable, and the await
   * then relies on the D1 collation + deadline alone.
   */
  paymentWorkflowStatus?: (
    workflowId: string,
  ) => Promise<{ status: string; output?: unknown } | null>;
}

/**
 * Issue #109: binds this agent's Cloudflare Agents scheduling API
 * into the narrow port the NLQ executor consumes, so schedules
 * created/listed/cancelled from natural language are real SDK
 * schedules with real ids.
 *
 * Issue #108: the bindings call the typed Agent methods directly —
 * schedule/scheduleEvery/cancelSchedule/listSchedules are typed
 * members of the Agent base class, so the old `(this as any)` +
 * typeof-guard layer is gone. The port receives callback names as
 * plain strings from NLQ plan parsing; the narrow `as keyof this`
 * assertion is the one cast that remains, because the SDK signature
 * requires a method-name key. It cannot fabricate success: an
 * unknown name makes the SDK call throw, and the NLQ executor
 * converts any throw into an honest failure reply.
 */
export function nlqSchedulingPort(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
): NLQSchedulingPort {
  void execution;
  void universal;
  return {
    schedule: async (when, callback, payload, options) =>
      (await deps.schedule(when, callback, payload, options)) as AgentScheduleItem,
    scheduleEvery: async (intervalSeconds, callback, payload) =>
      (await deps.scheduleEvery(intervalSeconds, callback, payload)) as AgentScheduleItem,
    cancelSchedule: async (id) => await deps.cancelSchedule(id),
    listSchedules: async () => (await deps.listSchedules()) as AgentScheduleItem[],
  };
}

/**
 * Issue #982: the NLQ stock-screen port — binds the stock
 * screening service the REST /etrade/screen route delegates
 * to into the NLQ execution deps, so NLQ stock screens run
 * the same pipeline as REST screens.
 *
 * Issue #2369 (Agent Mesh S8, #2225 G2): a chat stock screen
 * now executes as a JobPipelineWorkflow run. The port
 * starts a parent command through the WorkflowPort (the
 * #1737 port the synchronous routes adopt opt-in and goal
 * screens submit through, #1996), awaits the outcome on the
 * workflow's own status surface (instance status + the D1
 * parent-row collation), and reads the full results back
 * from mas_reports — the canonical copies the workflow's
 * own store step wrote (survey §3.4: results travel
 * store→read-back, never through workflow outputs). The NLQ
 * contract is unchanged: the executor still receives the
 * completed run result, and its own canonical persist
 * dedupes onto the same screener:<timestamp> generation row
 * the workflow store wrote. When the workflow port is
 * unavailable (binding/projection unbound) or the start
 * fails, the port falls back to the direct ScreenerDoors
 * call below — the route precedent (tryStartScreenerWorkflow:
 * an adoption must never fail a screen the direct path can
 * serve) — with the failure logged, never silent.
 *
 * Identity is fail-closed (#1185): a missing, blank, or
 * synthetic ("default") login throws before any workflow
 * start and before the fallback — the screen never runs
 * under an identity the caller did not actually carry. The
 * login arrives threaded through the async job's payload
 * (the S5 carriage, #2341), never from a tool argument.
 *
 * Delivery: the NLQ screen request shape carries no
 * delivery request, so the command runs no deliver step and
 * no chat-side delivery path exists beside the workflow's —
 * delivery requested on other doors keeps flowing through
 * the workflow's own deliver step.
 *
 * maxItems 10: the port's consumers take up to ten standout
 * picks (the watchlist_save fallback's top-10).
 *
 * Issue #2378 (Agent Mesh S10, #2225 G5): with the
 * monetization flag ON, the same port is the chat PAID path:
 * a PaymentsAgent budget check through the S5 door runs
 * first (a refusal ends the request — no workflow start, no
 * free fallback), then the request is submitted through the
 * fail-closed caller seam (paymentWorkflowSubmission) as a
 * PaymentWorkflow run — one charge per run-request, the run
 * id IS the screener job id — and the result is awaited and
 * read back exactly as the free workflow path reads it. The
 * gate's disposition inside the workflow governs as
 * configured; this port neither bypasses nor re-interprets
 * it. Scheduled runs never take this branch (they are
 * subscription/credits only, and they do not enter through
 * this port at all).
 */
export function nlqStockScreenPort(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
): NLQStockScreenPort {
  void execution;
  void universal;
  return {
    runScreen: async ({ filters, userLogin }) => {
      const login = typeof userLogin === "string" ? userLogin.trim() : "";
      if (!login || login === "default") {
        throw new Error(
          "NLQ stock screen requires the acting user's login — refusing to run under a missing or synthetic identity (issue #1185).",
        );
      }
      const universe = typeof (filters as { universe?: unknown })?.universe === "string"
        ? ((filters as { universe?: string }).universe as ScreenerRunRequest["universe"])
        : undefined;
      // Issue #2378 (Agent Mesh S10, #2225 G5): when the
      // monetization flag is on, a chat screen is a PAID
      // request — it takes the paid branch (budget check →
      // caller seam → PaymentWorkflow run) and never the free
      // paths below. Flag off → exactly the pre-S10 behavior.
      if (await chatMonetizationOn(execution, universal, deps)) {
        return runChatPaidScreen(execution, universal, deps, { filters, userLogin: login, universe });
      }
      // Issue #4278: the direct fallback is gone. A screen is a
      // workflow run or it does not run: runChatScreenViaWorkflow
      // throws (coded) when the port is unavailable or the start
      // fails, and a started run always returns its assembled
      // result — including an honest tracked failure on
      // deadline/terminal — never a silent second direct run.
      // (The #2867 planner fallback and the #2914 G7 broker
      // consult lived here only to reach that direct call.)
      return runChatScreenViaWorkflow(execution, universal, deps, { filters, userLogin: login, universe });
    },
  };
}

/**
 * Bound on the port's await. Generous against the workflow's
 * own per-shard deadlines (10 min per batch); on expiry the
 * port returns an honest tracked failure — the run continues
 * in the workflow and stays visible at its status URL — never
 * a fake success and never a silent second direct run.
 */
// Issue #4202 — the shared chat await budget (./chatAwaitBudget.ts). This port
// carried the door's fifteen-minute literal a second time; one budget now.
// Issue #4782 S3 — the cadences are externalized, not constants:
// the port's own await poll resolves through
// resolveChatAwaitPollMs(env), and the parent workflow's
// child-poll cadence through
// resolvePollingConfigFromEnv(env).chatScreenParentPollMs.

/** The pieces of one chat screen run, shared by the free (S8) and paid (S10) chat paths. */
interface ChatScreenCommandParts {
  command: WorkflowJobCommand;
  jobId: string;
  tenantId: string;
  shards: WorkflowJobCommand["shards"];
  startedAtIso: string;
}

/**
 * Build the parent JobPipelineWorkflow command for one
 * chat screen. Extracted unchanged from the S8 path (#2369)
 * so the S10 paid path submits the IDENTICAL command shape
 * through the PaymentWorkflow — the payment run starts the
 * screener under this command's job id once covered/paid.
 */
async function buildChatScreenCommand(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<ChatScreenCommandParts> {
  void execution;
  void universal;
  const universeId = req.universe ?? defaultUniverseId();
  // Issue #2867: shard derivation is the broker's one policy.
  const shards: WorkflowJobCommand["shards"] = shardsForUniverse(universeId);
  const nowMs = deps.nowMs ?? (() => Date.now());
  const startedAtIso = new Date(nowMs()).toISOString();
  // Job id derived from the run (survey §3.4): the manual
  // scheme (screener:<source>:<universe>:<timestamp>) plus a
  // random suffix — two chat screens in one millisecond must
  // never adopt each other's run.
  const jobId = `screener:chat:${universeId}:${startedAtIso}:${crypto.randomUUID().slice(0, 8)}`;
  const tenantId = workflowTenantId(deps.env);
  // Issue #2428 (Agent Mesh S17): stamp the turn's traceparent
  // onto the command (the #1743 field's first producer). The
  // resolver is the turn stash's lazy mint, so the command, the
  // workflow's step hops, and the read-surface assembly all
  // share the turn's ONE trace id. No resolver / no turn → no
  // stamp: an untraced run, honestly.
  const traceparent = deps.traceparent?.();
  // Issue #2914 (G7): the command comes from the broker's
  // one builder — the literal lived here before, now shared.
  // Issue #2908 (G1): the NLQ trigger rides the command
  // instead of collapsing to "manual" in provenance.
  // Issue #4431 (S5/N3): the command carries the tenant's
  // effective data-provider selection (resolveScreenProviderForRun)
  // so the planner's required provider is met — the chat screen
  // is a provider-carrying run, never a silent default. A
  // selection that is not a stock-screen provider leaves the
  // command without one, and the planner refuses the run loud
  // and coded. The full door carry (schema, preset, steering)
  // is N5 (#4434); this is only the command's provider fill.
  const provider = await resolveScreenProviderForRun(deps.env);
  const command: WorkflowJobCommand = buildParentScreenCommand({
    jobId,
    source: "nlq-chat",
    // Issue #5053: the workflow COMMAND stays manual (the port accepts only
    // manual|scheduled); the copilot dispatch travels on specTrigger (nlq)
    // and on the bridge row, which is where the run trigger is recorded.
    trigger: "manual",
    specTrigger: "nlq",
    userLogin: req.userLogin,
    tenantId,
    shards,
    filters: req.filters as unknown as Record<string, unknown>,
    maxItems: 10,
    pollIntervalMs: resolvePollingConfigFromEnv(
      deps.env,
      // Phase 3 (#6550): the moved polling cadences resolve from
      // environment.config.json; this key itself is env-only.
      resolveEnvironmentConfig(deps.env).workerSettings.polling,
    ).chatScreenParentPollMs,
    ...(provider !== null ? { provider } : {}),
    ...(traceparent ? { traceparent } : {}),
  });
  return { command, jobId, tenantId, shards, startedAtIso };
}

/**
 * Issue #2428: record the workflow-start hop for a chat screen
 * run, under the command's traceparent. Best-effort through the
 * env-resolved store (or the context's seam): a recording
 * failure degrades the trace, never the run. No traceparent →
 * no hop (the recorded break).
 */
async function recordChatScreenStartHop(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  parts: ChatScreenCommandParts,
  operation: string,
): Promise<void> {
  void execution;
  void universal;
  const child = childContextOfTraceparent(parts.command.traceparent);
  if (!child) return;
  const hop: import("../../data/meshTracePorts").MeshTraceHop = {
    traceId: child.traceId,
    spanId: child.spanId,
    parentSpanId: child.parentSpanId,
    kind: "workflow-start",
    operation,
    timestampMs: (deps.nowMs ?? Date.now)(),
    tenantId: parts.tenantId,
    caller: parts.command.userLogin,
    agent: "JobPipelineWorkflow",
    jobId: parts.jobId,
  };
  try {
    if (deps.traceStore !== undefined) {
      if (deps.traceStore) await deps.traceStore.record(hop);
    } else {
      await meshTraceStoreForEnv(deps.env).record(hop);
    }
  } catch {
    // Best-effort by design (the #1743 degradation rule).
  }
}

/**
 * Start one chat screen as a JobPipelineWorkflow run and
 * await its outcome. Returns null ONLY when no run was
 * started (port unavailable / start failed) — the caller
 * then falls back to the direct call. Once a run exists,
 * every outcome (success, stage failure, await expiry)
 * returns as a result; falling back after a start would run
 * the screen twice.
 */
async function runChatScreenViaWorkflow(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const ports: WorkflowPort | null =
    deps.workflowPort !== undefined ? deps.workflowPort : createWorkflowPorts(deps.env);
  // Issue #4278: no port, no run — the legacy direct fallback
  // this null return fed is gone, so the refusal is coded
  // instead of a null the caller would have to interpret.
  if (!ports) {
    throw new WorkflowError(
      "unavailable",
      "NLQ stock screen unavailable: the workflow port could not be built (JOB_PIPELINE_WORKFLOW binding or AGENT_DB projection store unbound). No direct fallback run was started — a screen is a workflow run or it does not run.",
    );
  }

  const { command, jobId, tenantId, shards, startedAtIso } = await buildChatScreenCommand(execution, universal, deps, req);
  const nowMs = deps.nowMs ?? (() => Date.now());

  let handle;
  try {
    handle = await ports.start(assertWorkflowJobCommand(command));
  } catch (err) {
    structuredLog.warn("nlqPorts.chat_screen_workflow_start_failed", {
      message: "[nlq-stock-screen] Workflow start failed; no direct fallback run was started:",
      error: err instanceof Error ? err.message : String(err),
    });
    throw new WorkflowError(
      "start_failed",
      `NLQ stock screen workflow start failed: ${err instanceof Error ? err.message : String(err)}. No direct fallback run was started.`,
    );
  }

  // Issue #2428: the run exists — record its start hop on the
  // turn's trace (best-effort; never blocks the await below).
  await recordChatScreenStartHop(execution, universal, deps, { command, jobId, tenantId, shards, startedAtIso }, "screener.start");

  const readHistory =
    deps.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(deps.env, t, c));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const pollIntervalMs = deps.workflowPollIntervalMs ?? resolveChatAwaitPollMs(deps.env);
  const deadline = nowMs() + (deps.workflowAwaitDeadlineMs ?? resolveChatAwaitDeadlineMs(deps.env));
  // A terminal instance whose collation has not projected yet
  // gets a few extra polls — projection lag is not a failure.
  let terminalPolls = 0;
  for (;;) {
    const rows = await readHistory(tenantId, jobId).catch(() => null);
    const collation = collationFromRows(rows, jobId);
    if (collation) {
      return assembleChatScreenResult(execution, universal, deps, {
        shards,
        userLogin: req.userLogin,
        startedAtIso,
        collation,
        rows,
        jobId,
        terminalNote: "completed",
      });
    }
    const status = await ports.status(handle.workflowId).catch(() => null);
    const terminal =
      status !== null &&
      (status.status === "complete" || status.status === "errored" || status.status === "terminated");
    if (terminal) {
      terminalPolls += 1;
      if (terminalPolls >= 3) {
        return assembleChatScreenResult(execution, universal, deps, {
          shards,
          userLogin: req.userLogin,
          startedAtIso,
          collation: null,
          rows,
          jobId,
          terminalNote: `ended with workflow status "${status.status}" before its outcome was projected`,
        });
      }
    }
    if (nowMs() >= deadline) {
      return assembleChatScreenResult(execution, universal, deps, {
        shards,
        userLogin: req.userLogin,
        startedAtIso,
        collation: null,
        rows,
        jobId,
        terminalNote: "did not complete within the chat await window",
      });
    }
    await sleep(pollIntervalMs);
  }
}

/* ------------------------------------------------------------------ */
/* Issue #2378 (Agent Mesh S10, #2225 G5): the chat paid path.        */
/*                                                                     */
/* Order of operations (each step fail-closed, in this order):         */
/*   1. catalogue price (no stored price → refuse; never invent)       */
/*   2. PaymentsAgent budget check via the S5 door (refusal →          */
/*      refuse; zero workflow starts, no free fallback)                */
/*   3. checkout email (none resolvable → refuse, the route's          */
/*      400 in chat shape)                                             */
/*   4. fail-closed account resolution (tenant-checked stores)         */
/*   5. submit through the caller seam → one PaymentWorkflow run;      */
/*      the run id IS the screener job id (one charge per              */
/*      run-request; a retry adopts the same instance)                 */
/*   6. await the run on its own status surface + the D1               */
/*      collation; the result is the screener run's stored             */
/*      read-back, exactly as the free chat path assembles it.         */
/* The monetization gate's disposition inside the workflow             */
/* governs exactly as configured — this path neither bypasses          */
/* nor re-interprets it.                                               */
/* ------------------------------------------------------------------ */

/**
 * The budget-guard operation a chat screen is charged
 * against. It is on PaymentsAgent's GUARD_ALLOWLIST, so the
 * guard evaluates the NLQ surface's spend limits. The amount
 * is the stored catalogue price for the stock family, in
 * cents; spend attribution is the door's (the orchestrator
 * agentic-spend bucket), the acting login its requester.
 */
const CHAT_PAID_BUDGET_OPERATION = "nlq.execute";

/** The monetization flag read for the paid branch (the routes' composition). */
async function chatMonetizationOn(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
): Promise<boolean> {
  void execution;
  void universal;
  if (deps.monetizationOn) return deps.monetizationOn();
  return createFeatureFlagPort(deps.env).isEnabled("monetization");
}

/** Production price source: the operator price catalogue (schema ensured, as the routes ensure). */
async function defaultPaidScreenPriceUSD(
  env: NlqPortsDeps["env"],
): Promise<number | null> {
  const adapter = createPriceCatalogueAdapter(env as { AGENT_DB?: unknown });
  if (!adapter) return null;
  await ensurePriceCatalogueSchema(adapter.db);
  return adapter.getPrice("stock");
}

/** Production budget check: the S5 door (check_payment_budget's machinery, in-process). */
async function defaultPaidBudgetCheck(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  actingLogin: string,
  input: { operation: string; amountCents: number },
): Promise<{ allowed: boolean; reason?: string }> {
  void execution;
  void universal;
  const verdict = await checkPaymentBudgetViaDoor(deps.env, actingLogin, input);
  return {
    allowed: verdict.allowed,
    ...(verdict.reason !== undefined ? { reason: verdict.reason } : {}),
  };
}

/** Production account stores: the env adapters (null when AGENT_DB is unbound). */
async function defaultPaidScreenStores(
  env: NlqPortsDeps["env"],
): Promise<PaidScreenStorePorts | null> {
  const commercial = createCommercialAdapter(env as { AGENT_DB?: unknown });
  const subscriptions = createSubscriptionAdapter(env as { AGENT_DB?: unknown });
  if (!commercial || !subscriptions) return null;
  await Promise.all([
    ensureCommercialSchema(commercial.db),
    ensureSubscriptionSchema(subscriptions.db),
  ]);
  return { commercial, subscriptions };
}

/**
 * Production payment-status read: the PAYMENT_WORKFLOW
 * binding's own instance status. Best-effort — any failure
 * reads as null and the await falls back to the D1 collation
 * plus the deadline.
 */
async function defaultPaymentWorkflowStatus(
  env: NlqPortsDeps["env"],
  workflowId: string,
): Promise<{ status: string; output?: unknown } | null> {
  const binding = env.PAYMENT_WORKFLOW as unknown as
    | {
        get?: (
          id: string,
        ) => Promise<{ status?: () => Promise<{ status: string; output?: unknown }> }>;
      }
    | undefined;
  if (!binding || typeof binding.get !== "function") return null;
  const instance = await binding.get(workflowId);
  if (!instance || typeof instance.status !== "function") return null;
  const st = await instance.status();
  return { status: st.status, ...(st.output !== undefined ? { output: st.output } : {}) };
}

/**
 * One chat paid request: budget check → seam → PaymentWorkflow
 * run → awaited read-back. Throws (fail-closed, before any
 * start) on every pre-submission refusal; after submission,
 * every outcome returns as an honest result.
 */
async function runChatPaidScreen(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  req: { filters: StockScreenerFilter; userLogin: string; universe?: string },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const { command, jobId, tenantId, shards, startedAtIso } = await buildChatScreenCommand(execution, universal, deps, req);

  // 1. Price from the operator catalogue — fail closed
  // before the budget check when no valid stored price
  // exists; no amount is ever invented.
  const priceUSD = await (deps.paidScreenPriceUSD
    ? deps.paidScreenPriceUSD()
    : defaultPaidScreenPriceUSD(deps.env));
  if (typeof priceUSD !== "number" || !Number.isFinite(priceUSD) || priceUSD <= 0) {
    throw new Error(
      "Chat paid screen cannot proceed: no valid stored price for family \"stock\" in the operator price catalogue " +
        "(fail-closed — prices are operator-set, never invented). No budget check ran, no workflow was started, and no screen ran.",
    );
  }

  // 2. PaymentsAgent budget check FIRST, through the S5
  // door, under the S5/S9 attribution discipline. A refusal
  // ends the request here: no workflow start, and no free
  // fallback — monetization on never runs a screen for free.
  const amountCents = Math.round(priceUSD * 100);
  const budgetInput = { operation: CHAT_PAID_BUDGET_OPERATION, amountCents };
  const verdict = await (deps.paidBudgetCheck
    ? deps.paidBudgetCheck(req.userLogin, budgetInput)
    : defaultPaidBudgetCheck(execution, universal, deps, req.userLogin, budgetInput));
  if (!verdict.allowed) {
    throw new Error(
      `Chat paid screen refused by the PaymentsAgent budget check: ${verdict.reason ?? "no reason given"} ` +
        `(operation "${CHAT_PAID_BUDGET_OPERATION}", amount ${amountCents} cents). No workflow was started and no screen ran.`,
    );
  }

  // 3. Checkout contact (issue #4435). The submission params
  // refuse to build without an email. This port takes no
  // in-turn address — the in-turn receipt email rides the
  // mesh door's tool call — so the only source here is the
  // composed seam. A seam address that is not a well-formed
  // email refuses coded before any start, and with no address
  // at all this refuses with [checkout_email_required],
  // naming the missing contact and the action (reply with the
  // receipt email address for this paid screen in the chat
  // turn) — never a bare refusal, never a screen that
  // silently runs free.
  const email = ((await deps.checkoutEmail?.()) ?? "").trim();
  let receiptEmailSource: "seam" | undefined;
  if (email) {
    if (!isValidEmailFormat(email)) {
      throw new Error(
        "[checkout_email_required] Chat paid screen refused: the composed checkout email source returned an address " +
          "that is not a well-formed email. No workflow was started and no screen ran.",
      );
    }
    receiptEmailSource = "seam";
  }
  if (!email) {
    throw new Error(
      "[checkout_email_required] Chat paid screen requires a receipt email when monetization is on, and none was supplied " +
        "for this chat turn: reply with the receipt email address for this paid screen in the chat turn and the run will proceed. " +
        "No workflow was started and no screen ran.",
    );
  }

  // 4. Fail-closed account resolution (tenant-checked) from
  // the commercial + subscription stores, exactly as the
  // routes resolve it.
  const stores =
    deps.paidScreenStores !== undefined
      ? deps.paidScreenStores
      : await defaultPaidScreenStores(deps.env);
  const { account } = await resolvePaidScreenAccount(
    stores ?? { commercial: null, subscriptions: null },
    { userId: req.userLogin, email, tenantId, nowMs: (deps.nowMs ?? Date.now)() },
  );

  // 5. Submit through the fail-closed caller seam: one
  // PaymentWorkflow run per run-request; the binding throws
  // when unconfigured rather than running the screen free.
  const params = buildPaidScreenSubmission({
    runRequestId: jobId,
    family: "stock",
    trigger: "manual",
    tenantId,
    userId: req.userLogin,
    email,
    account,
    screenerCommand: command,
  });
  const binding =
    deps.paymentWorkflowBinding !== undefined
      ? (deps.paymentWorkflowBinding ?? undefined)
      : (deps.env.PAYMENT_WORKFLOW as unknown as PaymentWorkflowBinding | undefined);
  const started = await startPaymentWorkflowViaBinding(binding, params);

  // Issue #2428: the payment run exists — record its start hop
  // on the turn's trace (the screener command it will start
  // carries the same traceparent, stamped in
  // buildChatScreenCommand).
  await recordChatScreenStartHop(execution, universal, deps, { command, jobId, tenantId, shards, startedAtIso }, "payment.start");

  // 6. Await: the payment run starts the screener under the
  // same job id once coverage/payment lands.
  return awaitChatPaidScreenOutcome(execution, universal, deps, {
    shards,
    userLogin: req.userLogin,
    startedAtIso,
    jobId,
    tenantId,
    workflowId: started.workflowId,
    // Issue #4435: the run record names where its receipt
    // email came from (here always the composed seam).
    receiptEmailSource,
  });
}

/** The PaymentWorkflowOutcome status out of an instance status output, when present. */
function paymentOutcomeStatus(output: unknown): string | null {
  if (output && typeof output === "object" && "status" in output) {
    const s = (output as { status?: unknown }).status;
    return typeof s === "string" ? s : null;
  }
  return null;
}

/**
 * The honest terminal note for a payment run that ended
 * without starting the screen. Wording states what happened
 * and what did NOT happen (no screen, no confirmed charge);
 * the failure-compensation rule (automatic compensation is a
 * one-time replacement-run credit, never an automatic cash
 * refund, #2549) is named where it applies.
 */
function paymentTerminalNote(outcome: string | null, instanceStatus: string, runRequestId: string): string {
  switch (outcome) {
    case "payment_required":
      return `payment run ${runRequestId} is still awaiting payment (checkout outstanding) — no screen was started and no charge was confirmed`;
    case "coverage_required":
      return `payment run ${runRequestId} requires subscription or credit coverage before it can start — no screen was started`;
    case "approval_rejected":
      return `payment run ${runRequestId} was rejected at approval — no screen was started and no charge was made`;
    case "expired":
      return `payment run ${runRequestId} expired before payment completed — no screen was started and no charge was confirmed`;
    case "screener_failed_credit_issued":
      return `payment run ${runRequestId} was covered/paid but the screener failed to start — a one-time replacement-run credit was issued for it (automatic compensation is a credit, not a cash refund)`;
    case "screener_failed_no_credit":
      return `payment run ${runRequestId} was covered by free code runs but the screener failed to start — no replacement credit was issued, because the run was free (a code run is not a purchase)`;
    default:
      return `payment run ${runRequestId} ended (workflow status "${instanceStatus}"${outcome ? `, outcome "${outcome}"` : ""}) without starting the screen`;
  }
}

/**
 * Await a submitted chat payment run: poll the D1 collation
 * for the screener job id (the read-back the free path uses)
 * and the payment instance's own status surface. A terminal
 * payment outcome other than "started" returns promptly with
 * its honest note; "started" keeps polling the collation —
 * the screen runs under its own workflow from there.
 */
async function awaitChatPaidScreenOutcome(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    jobId: string;
    tenantId: string;
    workflowId: string;
    /** Issue #4435: where the paid run's receipt email came from — stamped on every outcome. */
    receiptEmailSource?: "seam";
  },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const readHistory =
    deps.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(deps.env, t, c));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const nowMs = deps.nowMs ?? (() => Date.now());
  const pollIntervalMs = deps.workflowPollIntervalMs ?? resolveChatAwaitPollMs(deps.env);
  const deadline = nowMs() + (deps.workflowAwaitDeadlineMs ?? resolveChatAwaitDeadlineMs(deps.env));
  const readPaymentStatus =
    deps.paymentWorkflowStatus ??
    ((id: string) => defaultPaymentWorkflowStatus(deps.env, id));
  // Issue #4435: every outcome carries the receipt-email
  // source, so the run record names it even on deadline.
  const withSource = (result: NLQStockScreenRunResult): NLQStockScreenRunResult =>
    args.receiptEmailSource ? { ...result, receiptEmailSource: args.receiptEmailSource } : result;
  for (;;) {
    const rows = await readHistory(args.tenantId, args.jobId).catch(() => null);
    const collation = collationFromRows(rows, args.jobId);
    if (collation) {
      return withSource(
        await assembleChatScreenResult(execution, universal, deps, {
          shards: args.shards,
          userLogin: args.userLogin,
          startedAtIso: args.startedAtIso,
          collation,
          rows,
          jobId: args.jobId,
          terminalNote: "completed",
        }),
      );
    }
    const pStatus = await readPaymentStatus(args.workflowId).catch(() => null);
    if (
      pStatus &&
      (pStatus.status === "complete" || pStatus.status === "errored" || pStatus.status === "terminated")
    ) {
      const outcome = paymentOutcomeStatus(pStatus.output);
      if (outcome !== "started") {
        return withSource(
          await assembleChatScreenResult(execution, universal, deps, {
            shards: args.shards,
            userLogin: args.userLogin,
            startedAtIso: args.startedAtIso,
            collation: null,
            rows,
            jobId: args.jobId,
            terminalNote: paymentTerminalNote(outcome, pStatus.status, args.jobId),
          }),
        );
      }
      // Outcome "started": the screener is running under its
      // own workflow; keep polling the collation until the
      // deadline, exactly as the free path awaits its run.
    }
    if (nowMs() >= deadline) {
      return withSource(
        await assembleChatScreenResult(execution, universal, deps, {
          shards: args.shards,
          userLogin: args.userLogin,
          startedAtIso: args.startedAtIso,
          collation: null,
          rows,
          jobId: args.jobId,
          terminalNote:
            `payment run ${args.jobId} (payment workflow ${args.workflowId}) produced no screen result within the chat await window — ` +
            "no second run was started",
        }),
      );
    }
    await sleep(pollIntervalMs);
  }
}

/**
 * The collation out of a chain's projection rows: the parent
 * row (keyed by the job id) carries it as its resultJson
 * once project-final lands. The announce row's {jobId,
 * detail} shape has no lifecycle — not terminal, keep
 * polling. A Failed-lifecycle final leg is projected under
 * a leg key with only its detail (the projection's failed-leg
 * shape), so a missing collation is not a missing outcome:
 * assembly falls back to the rows' details + stored bodies.
 */
function collationFromRows(rows: ShardJobRow[] | null, jobId: string): WorkflowCollation | null {
  const parent = rows?.find((r) => r.jobKey === jobId);
  if (!parent) return null;
  try {
    const parsed = JSON.parse(parent.resultJson) as WorkflowCollation;
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.lifecycle === "string" &&
      Array.isArray(parsed.shards)
    ) {
      return parsed;
    }
  } catch {
    // Not a collation payload (announce row) — keep polling.
  }
  return null;
}

/** One stored canonical screener body, parsed (the read-back shape). */
interface StoredScreenBody {
  timestamp: string;
  universe?: string;
  sector?: string;
  success: boolean;
  totalScanned: number;
  matchedCount: number;
  filterSummary?: string;
  discoveryMessage?: string;
  error?: string;
  pdfKey?: string;
  rejections?: Array<{ symbol: string; reason: string }>;
  allStocks: NLQStockScreenRunResult["allStocks"];
  opportunities: NLQStockScreenRunResult["opportunities"];
}

function parseStoredScreenBody(text: string): StoredScreenBody | null {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.success !== "boolean" || typeof parsed.timestamp !== "string") return null;
    return {
      timestamp: parsed.timestamp,
      ...(typeof parsed.universe === "string" ? { universe: parsed.universe } : {}),
      ...(typeof parsed.sector === "string" ? { sector: parsed.sector } : {}),
      success: parsed.success,
      totalScanned: typeof parsed.totalScanned === "number" ? parsed.totalScanned : 0,
      matchedCount: typeof parsed.matchedCount === "number" ? parsed.matchedCount : 0,
      ...(typeof parsed.filterSummary === "string" ? { filterSummary: parsed.filterSummary } : {}),
      ...(typeof parsed.discoveryMessage === "string" ? { discoveryMessage: parsed.discoveryMessage } : {}),
      ...(typeof parsed.error === "string" ? { error: parsed.error } : {}),
      ...(typeof parsed.pdfKey === "string" ? { pdfKey: parsed.pdfKey } : {}),
      ...(Array.isArray(parsed.rejections)
        ? { rejections: parsed.rejections as Array<{ symbol: string; reason: string }> }
        : {}),
      allStocks: Array.isArray(parsed.allStocks)
        ? (parsed.allStocks as NLQStockScreenRunResult["allStocks"])
        : [],
      opportunities: Array.isArray(parsed.opportunities)
        ? (parsed.opportunities as NLQStockScreenRunResult["opportunities"])
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Read back the canonical screener reports stored at or
 * after the run started (the store seam keys created_at to
 * the run's own timestamp, which follows the workflow
 * start). User-scoped via listScheduledReports (#584
 * EP-003 strict filter when the login is known — it always
 * is here). Bodies stored out-of-line resolve through R2.
 */
async function readStoredScreenBodies(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  userLogin: string,
  startedAtIso: string,
): Promise<StoredScreenBody[]> {
  void execution;
  void universal;
  let hits: ScheduledReportHit[];
  try {
    hits = await listScheduledReports(deps.env, {
      userLogin,
      sourceFilter: "screener",
      limit: 100,
    });
  } catch {
    return [];
  }
  const bodies: StoredScreenBody[] = [];
  for (const hit of hits) {
    if (hit.createdAt < startedAtIso) continue;
    const text = await resolveCanonicalReportBody(deps.env, hit);
    if (!text) continue;
    const body = parseStoredScreenBody(text);
    if (body) bodies.push(body);
  }
  return bodies;
}

function resultFromStoredBody(body: StoredScreenBody): NLQStockScreenRunResult {
  return {
    timestamp: body.timestamp,
    universe: body.universe ?? "",
    sector: body.sector ?? "",
    success: body.success,
    totalScanned: body.totalScanned,
    matchedCount: body.matchedCount,
    ...(body.filterSummary ? { filterSummary: body.filterSummary } : {}),
    discoveryMessage: body.discoveryMessage ?? "",
    ...(body.error ? { error: body.error } : {}),
    ...(body.pdfKey ? { pdfKey: body.pdfKey } : {}),
    ...(body.rejections ? { rejections: body.rejections } : {}),
    allStocks: body.allStocks,
    opportunities: body.opportunities,
  };
}

/**
 * Assemble the port result for a started run: per-shard
 * results read back from mas_reports, aggregated the way
 * the route's ALL path aggregates (success iff at least one
 * shard succeeded; counts sum; rows concatenate in shard
 * order). Stage failures surface as coded failures (#1999):
 * the error is the collation's, the shard outcome's, the
 * stored failure record's, or the projection detail's —
 * in that order — never a fabricated success.
 */
async function assembleChatScreenResult(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    collation: WorkflowCollation | null;
    rows: ShardJobRow[] | null;
    jobId: string;
    terminalNote: string;
  },
): Promise<NLQStockScreenRunResult> {
  void execution;
  void universal;
  const { shards, collation, rows, jobId } = args;
  const bodies = await readStoredScreenBodies(execution, universal, deps, args.userLogin, args.startedAtIso);

  // Match bodies to shards: by the collation's pdfKey first
  // (unique per run), then by universe, then — when exactly
  // one body and one unmatched shard remain — by elimination.
  const used = new Set<number>();
  const perShard = new Map<string, StoredScreenBody>();
  for (const shard of shards) {
    const outcome = collation?.shards.find((s) => s.shardId === shard.shardId);
    if (outcome?.pdfKey) {
      const idx = bodies.findIndex((b, i) => !used.has(i) && b.pdfKey === outcome.pdfKey);
      if (idx >= 0) {
        used.add(idx);
        perShard.set(shard.shardId, bodies[idx]);
      }
    }
  }
  for (const shard of shards) {
    if (perShard.has(shard.shardId)) continue;
    const idx = bodies.findIndex(
      (b, i) => !used.has(i) && shard.universe !== undefined && b.universe === shard.universe,
    );
    if (idx >= 0) {
      used.add(idx);
      perShard.set(shard.shardId, bodies[idx]);
    }
  }
  const unmatchedShards = shards.filter((s) => !perShard.has(s.shardId));
  const unmatchedBodies = bodies.filter((_, i) => !used.has(i));
  if (unmatchedShards.length === 1 && unmatchedBodies.length === 1) {
    perShard.set(unmatchedShards[0].shardId, unmatchedBodies[0]);
  }

  const detailFor = (jobKey: string): string | undefined =>
    rows?.find((r) => r.jobKey === jobKey)?.detail || undefined;
  const shardError = (shardId: string): string | undefined =>
    collation?.shards.find((s) => s.shardId === shardId)?.error ??
    detailFor(`leg:${shardId}`);

  const matched = shards
    .map((s) => perShard.get(s.shardId))
    .filter((b): b is StoredScreenBody => b !== undefined);

  if (matched.length === 0) {
    // #4192: a Failed run projects no collation on the parent
    // row (the final leg lands under leg:parent with only its
    // detail), so the shard outcome's error — the specific
    // cause on the failed leg — comes before the parent's
    // generic detail. The order below is the doc comment's:
    // collation's, shard outcome's, projection detail's.
    const error =
      collation?.error ??
      shards.map((s) => shardError(s.shardId)).find((e) => typeof e === "string") ??
      detailFor("leg:parent") ??
      `Screen workflow run ${jobId} ${args.terminalNote}; it remains tracked at ${workflowStatusUrl(jobId)}.`;
    return {
      timestamp: args.startedAtIso,
      universe: shards.length === 1 ? (shards[0].universe ?? "") : "ALL",
      sector: "",
      success: false,
      totalScanned: collation?.coverage.evaluated ?? 0,
      matchedCount: collation?.shards.reduce((n, s) => n + (s.matchedCount ?? 0), 0) ?? 0,
      discoveryMessage: "",
      error,
      allStocks: [],
      opportunities: [],
    };
  }

  const results = matched.map(resultFromStoredBody);
  const success =
    collation?.lifecycle === "Failed" ? false : results.some((r) => r.success);
  const firstError =
    results.find((r) => !r.success)?.error ??
    collation?.error ??
    shards.map((s) => shardError(s.shardId)).find((e) => typeof e === "string");
  return {
    timestamp: results.reduce((max, r) => (r.timestamp > max ? r.timestamp : max), results[0].timestamp),
    universe: shards.length === 1 ? (results[0].universe ?? "") : "ALL",
    sector:
      results.length === 1
        ? (results[0].sector ?? "")
        : results.every((r) => r.sector === results[0].sector)
          ? (results[0].sector ?? "")
          : "ALL",
    success,
    totalScanned: results.reduce((n, r) => n + r.totalScanned, 0),
    matchedCount: results.reduce((n, r) => n + r.matchedCount, 0),
    ...(results.find((r) => r.filterSummary)?.filterSummary
      ? { filterSummary: results.find((r) => r.filterSummary)!.filterSummary }
      : {}),
    discoveryMessage: results.find((r) => r.discoveryMessage)?.discoveryMessage ?? "",
    ...(!success && firstError ? { error: firstError } : {}),
    ...(results.find((r) => r.pdfKey)?.pdfKey
      ? { pdfKey: results.find((r) => r.pdfKey)!.pdfKey }
      : {}),
    ...(results.some((r) => r.rejections?.length)
      ? { rejections: results.flatMap((r) => r.rejections ?? []) }
      : {}),
    allStocks: results.flatMap((r) => r.allStocks),
    opportunities: results.flatMap((r) => r.opportunities),
  };
}

/**
 * #1077 Phase 5b slice 2: the NLQ social-brief port — binds the
 * durable brief store into the NLQ execution deps, so an explicit
 * "set social brief" request in trusted chat writes the day's brief
 * the social goal will publish. Returns null when no store is
 * available, so callers pass no port and the executor fails honestly
 * instead of writing to nowhere.
 */
export function nlqSocialBriefPort(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: NlqPortsDeps,
): NLQSocialBriefPort | null {
  void execution;
  void universal;
  const store = deps.getSocialBriefStore();
  if (!store) return null;
  return {
    setBrief: async ({ date, text }) => {
      await store.putBrief(date, text);
    },
  };
}
