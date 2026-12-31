/**
 * @deprecated Superseded by the generated screener gateway
 * (src/supra/suprares/gateway/screenerRoutes.ts, #7838):
 * mcp_screener_screen_run is generated from the one SupraRes registry
 * and executes the SupraRes service directly — no mesh gateway, no
 * intermediary. Archived path-mirrored per gitops §22; zero callers
 * in src (verified: the only src import was dead in meshGatewayCommands).
 */
/**
 * Issue #2488 — the mesh screen gateway: the chat turn's stock
 * screen execution, owned by the orchestrator's gateway layer and
 * built WITHOUT NLQ.
 *
 * Owner direction (2026-10-30): "just build the entire solution
 * without NLQ. keep NLQ in the turn but don't use it... turn it
 * off with a flag. don't touch NLQ... put it behind a flag."
 * RCA: OpenAIMP/cfagent#2487 — the mesh's chat screen wiring
 * (S8 #2369, S10 #2378) lives in the NLQ stock-screen port, and
 * no model-invoked turn tool ever reached it; the turn's screen
 * path was the pre-mesh listings scan.
 *
 * This module is the gateway layer's own implementation of that
 * execution, composed ONLY from platform primitives:
 *   - createWorkflowPorts / WorkflowPort (src/workflows) — the
 *     JobPipelineWorkflow start + status surface;
 *   - readJobHistory (src/data/createShardJobPorts) — the D1
 *     projection read the await polls;
 *   - listScheduledReports / resolveCanonicalReportBody
 *     (src/services/scheduledReports) — the mas_reports
 *     read-back of the workflow's stored results;
 *   - buildPaidScreenSubmission / resolvePaidScreenAccount
 *     (src/services/paidScreenSubmission) +
 *     startPaymentWorkflowViaBinding
 *     (src/services/paymentWorkflowSubmission) + the S5 budget
 *     gateway (checkPaymentBudgetViaGateway, ./meshGateways) — the paid
 *     path.
 * It imports NOTHING from the NLQ modules (src/agents/nlq.ts,
 * src/agents/nlq/**, src/agents/orchestrator/nlqPorts.ts): the
 * glue (command build, await/collation, result assembly) is
 * re-implemented here against those primitives, at behavior
 * parity with the S8/S10 port — same `screener:chat:…` jobId
 * shape, fail-closed identity, one charge per run-request,
 * canonical read-back. The NLQ port itself is untouched and
 * keeps serving its own callers (the async `nlq.execute`
 * capability, A2A, the chat error fallback); this service is
 * parallel to it, not a replacement inside it.
 *
 * DELIBERATE DIFFERENCES from the NLQ port (recorded here and
 * in the PR body, per the owner's direction):
 *   1. NO direct-ScreenerAgent fallback. The port falls back to
 *      a direct agent call when the workflow port is
 *      unavailable or the start fails (the route precedent).
 *      The gateway refuses instead: a coded `gateway_unavailable`
 *      failure, zero runs started. A mesh screen IS a workflow
 *      run; serving it off-workflow would recreate the #2487
 *      bypass inside the gateway. This module has no ScreenerAgent
 *      seam at all — the fallback is absent, not disabled.
 *   2. The workflow command's source is "mesh-gateway" (the port
 *      uses "nlq-chat"): the trigger source is audit data, and
 *      this run did not come through NLQ.
 *   3. The universe is an explicit structured parameter over
 *      the registry universe set (src/trading/universes.ts),
 *      defaulting to NASDAQ100 — the route default
 *      (parseStockScreenRequest, src/trading/screeningSchemas)
 *      — not inherited from NLQ planning defaults (the port
 *      defaults an absent universe to TECH).
 *   4. The result type is this module's own
 *      MeshScreenRunResult (field-for-field the shape the port
 *      returns); the port's type lives in an NLQ module and is
 *      not imported.
 *
 * Identity is fail-closed (the gateway discipline, #1185):
 * requireActingLogin refuses a missing, blank, or synthetic
 * ("default") acting login BEFORE any workflow start. The
 * login arrives from the tool context's actingLogin carrier —
 * stamped server-side at queue time by the turn adapter,
 * re-supplied by the job executor — never from tool arguments.
 *
 * The paid path's order of operations is the S10 order, each
 * step fail-closed: catalogue price → PaymentsAgent budget
 * check through the S5 gateway → checkout email → fail-closed
 * account resolution → PaymentWorkflow submission (one charge
 * per run-request; the run id IS the screener job id) → awaited
 * read-back. The budget check charges against the guard
 * operation "nlq.execute": the PaymentsAgent GUARD_ALLOWLIST is
 * payments-internal and unchanged by this slice, and that
 * operation names the chat-screen spend category whose limits
 * the operator configured (the S10 chat path charged against
 * it for the same reason). Checkout email (issue #4435): the
 * receipt email is the user-supplied contact for this run —
 * the tool call's `receiptEmail` (asked for in the chat turn
 * when none was known) wins, else the composed seam, when one
 * is composed in. With monetization on and no address at all,
 * the paid path refuses honestly with `checkout_email_required`,
 * naming the missing contact and the action (reply with the
 * receipt email address) — never a bare refusal, never a
 * screen that silently runs free.
 */

import type { AgentContext } from "agents";
import type { Env, StockScreenerFilter } from "../../types";
import { UNIVERSES, type UniverseId } from "../../trading";
import { createWorkflowPorts, workflowPortsUnavailableReason } from "../../workflows/createWorkflowPorts";
import { workflowTenantId } from "../../workflows/screenerWorkflowRoutes";
import {
  buildParentScreenCommand,
  shardsForUniverse,
} from "../../workflows/screenExecutionBroker";
import {
  assertWorkflowJobCommand,
  workflowStatusUrl,
  type WorkflowCollation,
  type WorkflowJobCommand,
  type WorkflowPort,
} from "../../workflows/workflowPorts";
import { readJobHistory } from "../../data/createShardJobPorts";
import type { ShardJobRow } from "../../data/shardJobPorts";
import { meshTraceStoreForEnv } from "../../data/createMeshTracePorts";
import type { MeshTraceStore } from "../../data/meshTracePorts";
import { childContextOfTraceparent } from "../../observability/meshTrace";
import {
  resolveChatAwaitDeadlineMs,
  resolveChatAwaitPollMs,
} from "./chatAwaitBudget";
import { resolvePollingConfigFromEnv } from "../../client/pollingConfig";
import { resolveEnvironmentConfig } from "../../config/environment";
import { CREDITS_TOP_UP_HINT, workflowRunUrl } from "../../services/providerUxLinks";
import { resolveScreenProviderForRun } from "../../services/tenantProviders";
import { resolvePresetFilter } from "../../services/screenerPresetResolution";
import { codedMessage } from "../../outcomes/outcomeAspects";
import { isValidEmailFormat } from "@supra/sec/throttle/webhookReplay";
import type { StockScreenPresetRef } from "../../workflows/stockScreenRunSpec";
import {
  listScheduledReports,
  resolveCanonicalReportBody,
  type ScheduledReportHit,
} from "../../services/scheduledReports";
import { createFeatureFlagPort } from "../../features/createFeatureFlagPort";
import { assertExecutionModeSupported, resolveExecutionMode } from "../../supra/supraflo/config/jobPipelineConfig";
import { resolveScreenerDefaultExecutionMode } from "../../supra/supraflo/config/screenerExecutionMode";
import {
  resolveScreenerNdGateForHost,
  screenerNdConfigErrorEvent,
} from "../../config/screenerModes";
import {
  checkPaymentBudgetViaGateway,
  requireActingLogin,
  MeshGatewayError,
} from "./meshGateways";
import {
  buildPaidScreenSubmission,
  resolvePaidScreenAccount,
  type PaidScreenStorePorts,
} from "../../services/paidScreenSubmission";
import { probePaidScreenCoverage } from "../../services/paidScreenCoverageProbe";
import type { CoverageProbeResult } from "../../services/nativeMonetization";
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
import type { McpToolContext } from "../../patterns/interfaces";
import { createStructuredLogger } from "../../observability/structuredLogger";
import { createObservabilitySink } from "../../observability/createObservabilityPorts";
import {
  bridgeRunComplete,
  bridgeRunFail,
  bridgeRunStart,
  createRunBridgePorts,
} from "./runBridge";
import type { AsyncJobPorts } from "../../data/createAsyncJobPorts";
import type { UniversalEnvContext } from "../../config/environment";
import type { ExecutionContext } from "@supra/sec/gateway/executionContext";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "agents/orchestrator/meshScreenGateway",
});

/* ------------------------------------------------------------------ */
/* Result shape                                                        */
/* ------------------------------------------------------------------ */

/**
 * The gateway's screen-run result: the fields of the ScreenerAgent
 * run result a chat caller consumes (structural parity with the
 * NLQ port's return shape — see the header, difference 4).
 */
export interface MeshScreenRunResult {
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
   * from: "in-turn" (the user supplied it in the chat turn,
   * via the tool call) or "seam" (a composed checkout-email
   * seam). Absent on free runs and on paid runs that never
   * reached the email step. The address itself rides the
   * PaymentWorkflow submission (the run's durable record),
   * never this read-back.
   */
  receiptEmailSource?: "in-turn" | "seam";
  /**
   * Issue #5921 — async dispatch receipt: present ONLY when
   * the caller explicitly asked for delivery:"async" and the
   * gateway returned early with the run id instead of awaiting.
   * jobId is the run id; statusUrl is the Workflow Runs UX
   * URL for it (`?tab=workflow-runs&run=<jobId>`). Absent on
   * every awaited (sync/default) run.
   */
  jobId?: string;
  statusUrl?: string;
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

/** The gateway command's structured input (never an identity field). */
export interface MeshScreenGatewayInput {
  /**
   * The universe to screen — one of the registry universe ids
   * (src/trading/universes.ts), or "ALL" for every shardable
   * universe. Absent → NASDAQ100 (the route default).
   */
  universe?: string;
  /** Structured screener filters, passed through to the workflow command. */
  filters?: StockScreenerFilter;
  /**
   * Issue #4434 (S6/N5) — a stored screener preset id, resolved
   * at run time against the acting login's own presets via the
   * existing resolvePresetFilter (user-scoped; missing/foreign
   * refuses coded preset_not_found, never a silent unfiltered
   * run). The resolved criteria are the screen's base filters —
   * explicit `filters` win over the preset field by field — and
   * the resolution is stamped as presetRef on the run record.
   * An options preset on this stock screen refuses coded.
   */
  presetId?: string;
  /**
   * Issue #4363 — the run's execution mode (all four axes), chosen at
   * start. Validated here before any run; absent = the family default
   * from configuration. Partial: an omitted axis takes the default.
   */
  executionMode?: Partial<import("../../data/jobPipelinePorts").JobExecutionMode>;
  /**
   * Issue #2530 — the per-run mode selection. Absent or
   * "deterministic" → today's deterministic run, unaffected
   * by the flag. "non-deterministic" → the dual-mode run:
   * admissible only while SCREENER_ND_MODE is on (else a
   * coded nd_mode_unavailable refusal before any start —
   * never a silent downgrade), and only with a screenIntent.
   */
  screenMode?: "deterministic" | "non-deterministic";
  /**
   * Issue #2530 — the free-form screening intent the ND
   * run's interpretation step proposes criteria from.
   * Required with screenMode "non-deterministic"; refused
   * without it (an intent on a deterministic run would be
   * silently ignored, so the gateway refuses instead).
   */
  screenIntent?: string;
  /**
   * Issue #4435 — the receipt (checkout) email for a paid
   * screen, supplied by the user in the chat turn. The agent
   * asks for it when monetization is on and no receipt email
   * is known, and passes the address the user replies with.
   * Only the paid path reads it; a free screen ignores it.
   * A supplied address that is not a well-formed email
   * refuses coded before any start.
   */
  receiptEmail?: string;
}

/* ------------------------------------------------------------------ */
/* Context                                                             */
/* ------------------------------------------------------------------ */

/**
 * Binding-seam overrides for the gateway service. Production
 * contexts supply NONE of these: every seam then derives from
 * `env` exactly as the platform composition roots derive
 * theirs. Tests (and only tests) populate them through the
 * executor-shaped tool context (McpToolContext's
 * meshScreenGatewaySeams carrier) to fake the binding seams — the
 * programme's acceptance rule (fakes only at binding seams).
 */
export interface MeshScreenGatewaySeams {
  /**
   * Workflow port override. Absent → createWorkflowPorts(env)
   * per call; explicit null → the workflow path is unavailable
   * and the gateway refuses (`gateway_unavailable`) — there is no
   * fallback.
   */
  workflowPort?: WorkflowPort | null;
  /** D1 job-history reader override. Absent → readJobHistory(env, …). */
  readWorkflowJobHistory?: (tenantId: string, chainId: string) => Promise<ShardJobRow[] | null>;
  /** Await cadence/bound overrides. Absent → the production defaults below. */
  workflowPollIntervalMs?: number;
  workflowAwaitDeadlineMs?: number;
  sleep?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  /** Trace hop store override. Absent → meshTraceStoreForEnv(env); explicit null → hop recording off. */
  traceStore?: MeshTraceStore | null;
  /* Paid-path seams (the S10 set, same production defaults). */
  /** Monetization flag read. Absent → createFeatureFlagPort(env).isEnabled("monetization"). */
  monetizationOn?: () => Promise<boolean>;
  /** Stored catalogue price (USD) for the stock family. Absent → the price-catalogue adapter. */
  paidScreenPriceUSD?: () => Promise<number | null>;
  /** Budget check. Absent → checkPaymentBudgetViaGateway(env, actingLogin, input). */
  paidBudgetCheck?: (
    actingLogin: string,
    input: { operation: string; amountCents: number },
  ) => Promise<{ allowed: boolean; reason?: string }>;
  /**
   * Checkout email source. NO production default exists (see
   * the header). Issue #4435: the tool call's `receiptEmail`
   * is consulted before this seam — the seam is the fallback
   * for a composed source, never the in-turn address.
   */
  checkoutEmail?: () => string | null | Promise<string | null>;
  /** Commercial + subscription stores. Absent → the env adapters; store-less resolution refuses. */
  paidScreenStores?: PaidScreenStorePorts | null;
  /** PAYMENT_WORKFLOW binding seam. Absent → env.PAYMENT_WORKFLOW. */
  paymentWorkflowBinding?: PaymentWorkflowBinding | null;
  /** PaymentWorkflow instance status read. Absent → the binding's get(id).status(). */
  paymentWorkflowStatus?: (
    workflowId: string,
  ) => Promise<{ status: string; output?: unknown } | null>;
}

/** Everything runStockScreenViaGateway receives from its context owner. */
export interface MeshScreenGatewayDeps extends MeshScreenGatewaySeams {
  /** The worker env — workflow composition, tenant resolution, canonical-body R2 resolution. */
  env: Env;
  /**
   * The executing instance's SQL storage — the mas_reports
   * read-back (the canonical copies live in the orchestrator
   * instance's own store; chat jobs execute on that instance,
   * whose storage the async-job executor's tool context
   * carries). A context without one cannot read results back
   * and the gateway refuses (`gateway_unavailable`) rather than
   * fabricating a result.
   */
  ensureTables: () => AgentContext["storage"]["sql"];
  /**
   * The in-flight turn's mesh traceparent resolver — the
   * workflow command is stamped with it so the run joins the
   * turn's trace. Absent → the run is untraced (the registry's
   * recorded break), never stamped after the fact.
   */
  traceparent?: () => string | undefined;
  /**
   * Issue #3922: the hosting instance's per-login settings
   * reader — the ND gate then resolves through the one
   * resolver's stored layer (`screener_nd_mode:<class>`, then
   * the bare key) ahead of the env flag. Absent → the gate is
   * env-only, exactly as before this wiring.
   */
  readSettingRaw?: (key: string) => string | null;
}

/**
 * Build the production gateway context out of a tool context: env,
 * the instance storage the executor carries, the traceparent
 * carrier, and whatever binding seams the context carries
 * (production contexts carry none).
 */
export function meshScreenGatewayContextFromMcp(context: McpToolContext): MeshScreenGatewayDeps {
  const storage = context.storage as unknown as
    | { sql?: AgentContext["storage"]["sql"] }
    | undefined;
  return {
    env: context.env,
    // #6983: asyncJobSessionId / asyncJobId are no longer on the
    // bag — they ride as explicit args on runStockScreenViaGateway
    // (Issue #3787: the tool context's session id IS the
    // orchestrator instance id, the bridge row's session; Issue
    // #4357: the executing async job id links the wrapper row).
    ensureTables: () => {
      const sql = storage?.sql;
      if (!sql) {
        throw new MeshGatewayError(
          "gateway_unavailable",
          "mcp_screener_screen_run cannot read results back: the executing context carries no instance SQL storage " +
            "(chat jobs execute on the orchestrator instance, whose storage carries the canonical reports). " +
            "Refusing — the gateway has no off-store result path and no direct-agent fallback.",
        );
      }
      return sql;
    },
    traceparent: context.traceparent,
    // Issue #4782 S3 — wire the await-cadence override
    // channel: the gateway's await poll resolves from env here, so
    // an operator's CHAT_AWAIT_POLL_MS takes effect; a seam
    // override below still wins (test seams).
    workflowPollIntervalMs: resolveChatAwaitPollMs(context.env),
    // Issue #3922: forward the tool context's settings reader
    // (populated by the execution-context owners on the
    // orchestrator instance) so the ND gate's stored layer
    // serves at this gateway.
    ...(context.readSettingRaw ? { readSettingRaw: context.readSettingRaw } : {}),
    ...(context.meshScreenGatewaySeams ?? {}),
  };
}

/* ------------------------------------------------------------------ */
/* The gateway operation                                                  */
/* ------------------------------------------------------------------ */

// Issue #4202 — the gateway's await budget was a fifteen-minute
// literal. A pending request is a resident Durable Object, so that
// window was billed per run (see ./chatAwaitBudget.ts). The budget
// is shared with the NLQ port now. Issue #4782 S3 — the cadences
// are externalized, not constants: the gateway's own await poll
// resolves through resolveChatAwaitPollMs(env), and the parent
// workflow's child-poll cadence through
// resolvePollingConfigFromEnv(env).screenGatewayParentPollMs.

/** The budget-guard operation a chat screen is charged against (see the header for why this name). */
const SCREEN_GATEWAY_BUDGET_OPERATION = "nlq.execute";

/**
 * Run one chat stock screen through the mesh gateway: identity
 * gate → monetization branch → workflow start → awaited
 * canonical read-back. Throws MeshGatewayError (coded, honest)
 * for every pre-start refusal; once a run exists, every
 * outcome returns as a result.
 */
export async function runStockScreenViaGateway(
  // #6983: the composed pair leads every handler signature. This
  // function reads no mode values and no identity, so the pair is
  // unused here.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  actingLogin: string | undefined | null,
  input: MeshScreenGatewayInput,
  asyncJobSessionId?: string | undefined,
  asyncJobId?: string | undefined,
): Promise<MeshScreenRunResult> {
  void execution;
  void universal;
  const login = requireActingLogin(actingLogin);
  // The read-back is this gateway's result path; a context that
  // cannot supply the instance store fails here, before any
  // start, not after a run nobody can read.
  const sql = deps.ensureTables();

  // Issue #2530 — mode selection at the seam, before any
  // start. An ND request is admissible only with the gate
  // open and an intent present; every other ND shape refuses
  // coded, and an intent without ND mode refuses rather than
  // being silently ignored. Deterministic requests (the
  // default) never read the gate.
  const ndRequested = input.screenMode === "non-deterministic";
  if (
    input.screenMode !== undefined &&
    !ndRequested &&
    input.screenMode !== "deterministic"
  ) {
    throw new MeshGatewayError(
      "gateway_unavailable",
      `mcp_screener_screen_run: unknown screenMode "${String(input.screenMode)}" — the gateway takes "deterministic" or "non-deterministic"; refusing rather than guessing.`,
    );
  }
  if (input.screenIntent !== undefined && !ndRequested) {
    throw new MeshGatewayError(
      "screen_intent_required",
      "mcp_screener_screen_run refused: a screenIntent was supplied without screenMode \"non-deterministic\" — the intent would be silently ignored by a deterministic run, so the gateway refuses instead. No workflow was started.",
    );
  }
  let screenIntent: string | undefined;
  if (ndRequested) {
    const gate = await resolveScreenerNdGateForHost({ env: deps.env, readSettingRaw: deps.readSettingRaw });
    if (gate.invalid) {
      structuredLog.warn("meshScreenGateway.nd_mode_invalid_value", {
        message: `[mesh-screen-gateway] ${screenerNdConfigErrorEvent()}: SCREENER_ND_MODE value ${JSON.stringify(gate.raw)} is not "on"/"off" — failing closed to off.`,
        rawValue: gate.raw,
      });
    }
    if (!gate.enabled) {
      throw new MeshGatewayError(
        "nd_mode_unavailable",
        "mcp_screener_screen_run refused: the non-deterministic screener mode is disabled in this deployment (SCREENER_ND_MODE is off). " +
          "No workflow was started and no screen ran — an ND request is never silently downgraded to a deterministic screen.",
      );
    }
    screenIntent = typeof input.screenIntent === "string" ? input.screenIntent.trim() : "";
    if (!screenIntent) {
      throw new MeshGatewayError(
        "screen_intent_required",
        "mcp_screener_screen_run refused: screenMode \"non-deterministic\" requires a non-blank screenIntent (the free-form intent the run's interpretation step proposes criteria from). No workflow was started.",
      );
    }
  }

  const rawUniverse = typeof input.universe === "string" ? input.universe.trim() : "";
  let universeId: UniverseId = "NASDAQ100";
  if (rawUniverse) {
    if (!(rawUniverse in UNIVERSES)) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        `mcp_screener_screen_run: unknown universe "${rawUniverse}" — the gateway takes the registry universe set ` +
          `(${Object.keys(UNIVERSES).join(", ")}); refusing rather than guessing.`,
      );
    }
    universeId = rawUniverse as UniverseId;
  }

  // Issue #4434 (S6/N5) — preset resolution, before any start:
  // a presetId resolves against the acting login's own presets
  // at run time (edits apply to future runs without re-arming).
  // A missing or foreign preset refuses coded preset_not_found;
  // an unreadable preset, an unknown asset class, or an options
  // preset on this stock screen refuses coded gateway_unavailable.
  // Nothing here ever falls back to an unfiltered run.
  let presetCriteria: StockScreenerFilter | undefined;
  let presetRef: StockScreenPresetRef | undefined;
  if (input.presetId !== undefined) {
    const presetId = input.presetId.trim();
    if (!presetId) {
      throw new MeshGatewayError(
        "preset_not_found",
        "mcp_screener_screen_run refused: presetId was supplied blank — a preset run names a stored preset id. No workflow was started.",
      );
    }
    const resolved = resolvePresetFilter(sql, login, presetId);
    if (!resolved.ok) {
      throw new MeshGatewayError(
        resolved.error === "Preset not found." ? "preset_not_found" : "gateway_unavailable",
        `mcp_screener_screen_run refused: preset "${presetId}" cannot be used (${resolved.error}) No workflow was started and no screen ran unfiltered.`,
      );
    }
    if (resolved.assetClass !== "stocks") {
      throw new MeshGatewayError(
        "gateway_unavailable",
        `mcp_screener_screen_run refused: preset "${presetId}" is an options preset and cannot filter a stock screen. No workflow was started.`,
      );
    }
    presetCriteria = resolved.criteria as StockScreenerFilter;
    presetRef = {
      presetId,
      resolvedAt: new Date((deps.nowMs ?? Date.now)()).toISOString(),
    };
  }

  const filters: StockScreenerFilter = {
    // Issue #4434 (S6/N5) — the preset's criteria are the base;
    // explicit filters win over the preset field by field, and
    // the run's universe always wins over any universe the
    // preset row carries.
    ...(presetCriteria ?? {}),
    ...(input.filters ?? {}),
    universe: universeId,
  } as StockScreenerFilter;

  const modeFields = ndRequested
    ? { screenMode: "non-deterministic" as const, screenIntent }
    : {};
  // Issue #4363 — the execution mode is validated BEFORE any run starts
  // (fail closed, never a silent fallback to the family default).
  let executionMode: import("../../data/jobPipelinePorts").JobExecutionMode | undefined;
  if (input.executionMode !== undefined) {
    try {
      executionMode = resolveExecutionMode(input.executionMode);
      assertExecutionModeSupported(executionMode);
    } catch (err) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        `mcp_screener_screen_run refused: ${err instanceof Error ? err.message : String(err)} No workflow was started.`,
      );
    }
  } else {
    // The mode is ALWAYS explicit: absent means the family default from
    // configuration (a malformed knob fails closed, never a silent value).
    try {
      executionMode = resolveScreenerDefaultExecutionMode(
        deps.env as unknown as { SCREENER_DEFAULT_EXECUTION_MODE?: string },
      );
    } catch (err) {
      throw new MeshGatewayError(
        "gateway_unavailable",
        `mcp_screener_screen_run refused: ${err instanceof Error ? err.message : String(err)} No workflow was started.`,
      );
    }
  }
  const execFields = executionMode ? { executionMode } : {};
  const presetFields = presetRef ? { presetRef } : {};
  // Issue #5921 — the async dispatch leg keys on the
  // CALLER-EXPLICIT delivery only
  // (input.executionMode?.delivery === "async"). The family
  // default delivery is "async" (screener catalog spec /
  // DEFAULT_JOB_EXECUTION_MODE), so keying on the RESOLVED
  // mode would flip every default chat screen to an early
  // return — a sync-leg change this slice explicitly
  // excludes. Explicit async → early return with the run id;
  // explicit sync or default → await, byte-identical. The
  // resolved mode is still threaded to the command unchanged.
  const asyncDispatch = input.executionMode?.delivery === "async";
  const dispatchFields = asyncDispatch ? { asyncDispatch: true as const } : {};
  // Issue #4435 — the in-turn receipt email rides only the
  // paid path (the free path never reads it).
  const receiptFields = input.receiptEmail !== undefined ? { receiptEmail: input.receiptEmail } : {};
  if (await screenMonetizationOn(execution, universal, deps)) {
    // Issue #7146 (Gap 3) — the gateway probes free-run coverage
    // BEFORE the paid path, exactly as the UI seam does, through
    // the one shared probe. A covered-free request routes to the
    // free path (no checkout minted, no email demanded); a run
    // refused at the approved-free quota cap refuses coded with
    // the gate's outcome (no email may be demanded for it
    // either); only an uncovered request takes the paid path,
    // which demands the receipt email / mints the checkout.
    const probe = await probeGatewayFreeCoverage(deps, login, input.receiptEmail);
    if (probe?.covered) {
      return runFreeScreen(execution, universal, deps, { filters, userLogin: login, universeId, ...modeFields, ...execFields, ...presetFields, ...dispatchFields }, asyncJobSessionId, asyncJobId);
    }
    if (probe?.refusedAtLimit) {
      throw new MeshGatewayError(
        "approved_free_quota_exhausted",
        `mcp_screener_screen_run refused: ${probe.reason} No workflow was started and no checkout was minted.`,
      );
    }
    return runPaidScreen(execution, universal, deps, { filters, userLogin: login, universeId, ...modeFields, ...execFields, ...presetFields, ...receiptFields, ...dispatchFields }, asyncJobSessionId, asyncJobId);
  }
  return runFreeScreen(execution, universal, deps, { filters, userLogin: login, universeId, ...modeFields, ...execFields, ...presetFields, ...dispatchFields }, asyncJobSessionId, asyncJobId);
}

/** The pieces of one gateway screen run, shared by the free and paid paths. */
interface ScreenCommandParts {
  command: WorkflowJobCommand;
  jobId: string;
  tenantId: string;
  shards: WorkflowJobCommand["shards"];
  startedAtIso: string;
}

/**
 * Build the parent JobPipelineWorkflow command for one gateway
 * screen (the S8 command shape under the gateway's own source —
 * header difference 2). Job id: the manual scheme
 * (screener:<source>:<universe>:<timestamp>) plus a random
 * suffix, so two screens in one millisecond never adopt each
 * other's run.
 */
async function buildScreenCommand(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  req: {
    filters: StockScreenerFilter;
    userLogin: string;
    universeId: UniverseId;
    /** Issue #2530: present only on an admitted ND run (gate + intent checked at the seam). */
    screenMode?: "non-deterministic";
    screenIntent?: string;
    /** Issue #4363 — the validated execution mode, when the caller chose one. */
    executionMode?: import("../../data/jobPipelinePorts").JobExecutionMode;
    /** Issue #4434 (S6/N5): the resolved preset reference, stamped on the run record. */
    presetRef?: StockScreenPresetRef;
  },
): Promise<ScreenCommandParts> {
  void execution;
  void universal;
  // Issue #2867: shard derivation is the broker's one policy.
  const shards: WorkflowJobCommand["shards"] = shardsForUniverse(req.universeId);
  const nowMs = deps.nowMs ?? (() => Date.now());
  const startedAtIso = new Date(nowMs()).toISOString();
  const jobId = `screener:chat:${req.universeId}:${startedAtIso}:${crypto.randomUUID().slice(0, 8)}`;
  const tenantId = workflowTenantId(deps.env);
  const traceparent = deps.traceparent?.();
  // Issue #2914 (G7): the command comes from the broker's
  // one builder — the literal lived here before, now shared.
  // Issue #2908 (G1): the mesh trigger rides the command
  // instead of collapsing to "manual" in provenance.
  // Issue #4431 (S5/N3): the command carries the tenant's
  // effective data-provider selection (resolveScreenProviderForRun)
  // so the planner's required provider is met — the gateway screen
  // is a provider-carrying run, never a silent default.
  // Issue #4434 (S6/N5): a selection that is not a stock-screen
  // provider refuses HERE, before any workflow starts, with the
  // planner's coded refusal in the message (the MCP wire carries
  // only the message text, so the code rides in it): starting a
  // workflow the planner is guaranteed to refuse would surface
  // only the catalog's bare business message — or the generic
  // "ended before its outcome was projected" fallback when no
  // collation projects. The planner keeps refusing direct
  // starts; this is the chat path's surfacing, not a second fill.
  const provider = await resolveScreenProviderForRun(deps.env);
  if (provider === null) {
    throw new MeshGatewayError(
      "gateway_unavailable",
      `mcp_screener_screen_run refused: ${codedMessage("FAILURE_NO_SCREENING_PROVIDER")} No workflow was started — the run cannot screen without a provider, and no other provider's data is substituted.`,
    );
  }
  const command: WorkflowJobCommand = buildParentScreenCommand({
    jobId,
    source: "mesh-gateway",
    // Issue #5053: the workflow COMMAND stays manual (the port accepts only
    // manual|scheduled); the copilot dispatch travels on specTrigger (mesh)
    // and on the bridge row, which is where the run trigger is recorded.
    trigger: "manual",
    specTrigger: "mesh",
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
    ).screenGatewayParentPollMs,
    ...(req.screenMode
      ? { screenMode: req.screenMode, screenIntent: req.screenIntent }
      : {}),
    ...(req.executionMode ? { executionMode: req.executionMode } : {}),
    // Issue #4434 (S6/N5): the resolved preset reference rides the
    // command so the run record names the preset that filtered it.
    ...(req.presetRef ? { presetRef: req.presetRef } : {}),
    // Issue #4434: provider is never null here — the refusal above
    // throws first — so the command always carries one.
    provider,
    ...(traceparent ? { traceparent } : {}),
  });
  return { command, jobId, tenantId, shards, startedAtIso };
}

/**
 * Record the workflow-start hop for a gateway screen run, under
 * the command's traceparent (the S17 discipline the port
 * keeps: best-effort, never blocks or fails the run; no
 * traceparent → no hop, the recorded break).
 */
async function recordScreenStartHop(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  parts: ScreenCommandParts,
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
 * Issue #3787: the gateway's bridge handle — the ports + job id of
 * the mas_async_jobs row tracking this screen run. Null when
 * the context carries no async-job session (no bridge row).
 */
interface ScreenBridge {
  ports: AsyncJobPorts;
  jobId: string;
}

/**
 * Issue #3787: start the bridge row for a screen run (insert +
 * claim to `running`) so the #3784 sweep owns stuck detection
 * for it. Best-effort: a bridge that cannot write returns null
 * and the run proceeds without stuck coverage — never failing
 * the screen.
 */
async function startScreenBridge(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  input: {
    jobId: string;
    displayName: string;
    workflowId: string;
    userLogin: string;
    nowIso: string;
  },
  asyncJobSessionId?: string | undefined,
  asyncJobId?: string | undefined,
): Promise<ScreenBridge | null> {
  void execution;
  void universal;
  const sessionId = asyncJobSessionId;
  if (!sessionId) return null;
  try {
    const ports = createRunBridgePorts(deps.env);
    const started = await bridgeRunStart(ports, {
      jobId: input.jobId,
      sessionId,
      capability: "screener.run",
      displayName: input.displayName,
      userLogin: input.userLogin,
      // Issue #5053: the bridge row is the run's own row in the
      // jobs table — it stamps "copilot" like the command, or
      // the mesh run renders "manual" from its payload evidence.
      trigger: "copilot",
      workflowId: input.workflowId,
      // Issue #4357 — the join key: the wrapper row that dispatched
      // this screen. Null for sync/direct calls (no wrapper).
      parentJobId: asyncJobId ?? null,
      nowIso: input.nowIso,
    });
    return started ? { ports, jobId: input.jobId } : null;
  } catch {
    return null;
  }
}

/**
 * Issue #3787: settle the bridge row from the gateway's own
 * verdict — completed when the assembled result succeeded,
 * failed with the result's error otherwise. Called ONLY at
 * return points that observed a terminal state (collation or
 * terminal workflow status): the await-deadline return never
 * settles, so a still-running run keeps its `running` row for
 * the sweep. Best-effort, never throwing.
 */
async function settleScreenBridge(
  bridge: ScreenBridge | null,
  result: MeshScreenRunResult,
): Promise<void> {
  if (!bridge) return;
  try {
    if (result.success) {
      await bridgeRunComplete(
        bridge.ports,
        bridge.jobId,
        JSON.stringify({
          status: "completed",
          matchedCount: result.matchedCount,
          totalScanned: result.totalScanned,
          ...(result.pdfKey ? { pdfKey: result.pdfKey } : {}),
        }),
      );
    } else {
      await bridgeRunFail(
        bridge.ports,
        bridge.jobId,
        result.error ?? `Screen workflow run ${bridge.jobId} ended without a readable result.`,
      );
    }
  } catch {
    // Best-effort by design (see startScreenBridge).
  }
}

/**
 * Issue #5921 — the async dispatch receipt: the result a caller
 * with delivery:"async" gets back promptly instead of an awaited
 * run. The run is started (same command, same bridge row as the
 * sync leg) and completes on the workflow; the caller watches it
 * at statusUrl. success:true names the DISPATCH, not a completed
 * screen — totalScanned/matchedCount are 0 and allStocks/
 * opportunities are empty because nothing has been read back yet.
 */
function asyncDispatchReceipt(args: {
  jobId: string;
  universeId: UniverseId;
  startedAtIso: string;
  receiptEmailSource?: "in-turn" | "seam";
}): MeshScreenRunResult {
  const statusUrl = workflowRunUrl(args.jobId);
  return {
    timestamp: args.startedAtIso,
    universe: args.universeId,
    sector: "",
    success: true,
    totalScanned: 0,
    matchedCount: 0,
    discoveryMessage: `Screen dispatched as async run ${args.jobId} — watch it at ${statusUrl}.`,
    jobId: args.jobId,
    statusUrl,
    ...(args.receiptEmailSource ? { receiptEmailSource: args.receiptEmailSource } : {}),
    allStocks: [],
    opportunities: [],
  };
}

/**
 * The free path: start the run and await its outcome. Unlike
 * the NLQ port there is NO fallback: an unavailable port or a
 * failed start is a coded refusal (header difference 1). Once
 * a run exists, every outcome returns as a result — starting
 * anything else would run the screen twice.
 */
async function runFreeScreen(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  req: {
    filters: StockScreenerFilter;
    userLogin: string;
    universeId: UniverseId;
    screenMode?: "non-deterministic";
    screenIntent?: string;
    /** Issue #4363 — the validated execution mode, when the caller chose one. */
    executionMode?: import("../../data/jobPipelinePorts").JobExecutionMode;
    /** Issue #4434 (S6/N5): the resolved preset reference, stamped on the run record. */
    presetRef?: StockScreenPresetRef;
    /** Issue #5921 — caller-explicit async dispatch (see runStockScreenViaGateway). */
    asyncDispatch?: boolean;
  },
  asyncJobSessionId?: string | undefined,
  asyncJobId?: string | undefined,
): Promise<MeshScreenRunResult> {
  void execution;
  void universal;
  const ports: WorkflowPort | null =
    deps.workflowPort !== undefined ? deps.workflowPort : createWorkflowPorts(deps.env);
  if (!ports) {
    const reason =
      deps.workflowPort === null
        ? "the workflow port was explicitly unavailable in this context"
        : `the workflow composition root returned no port (${workflowPortsUnavailableReason(deps.env) ?? "unavailable"})`;
    throw new MeshGatewayError(
      "gateway_unavailable",
      `mcp_screener_screen_run refused: ${reason}. A mesh screen is a JobPipelineWorkflow run, and this gateway has ` +
        "no direct-agent fallback — nothing was started and no screen ran off-workflow.",
    );
  }

  const parts = await buildScreenCommand(execution, universal, deps, req);
  let handle;
  try {
    handle = await ports.start(assertWorkflowJobCommand(parts.command));
  } catch (err) {
    throw new MeshGatewayError(
      "gateway_unavailable",
      `mcp_screener_screen_run refused: the JobPipelineWorkflow start failed (${err instanceof Error ? err.message : String(err)}). ` +
        "No fallback run was started — a mesh screen is a workflow run or it does not run.",
    );
  }

  await recordScreenStartHop(execution, universal, deps, parts, "screener.start");
  // Issue #3787: bridge the run into mas_async_jobs BEFORE
  // awaiting it — a run that stalls mid-await must already
  // have its `running` row when the sweep next ticks.
  const bridge = await startScreenBridge(execution, universal, deps, {
    jobId: parts.jobId,
    displayName: `Stock screen — ${req.universeId}`,
    workflowId: handle.workflowId,
    userLogin: req.userLogin,
    nowIso: parts.startedAtIso,
  }, asyncJobSessionId, asyncJobId);
  // Issue #5921 — explicit async dispatch returns early with
  // the run id instead of awaiting. The bridge row was started
  // BEFORE this return, and is deliberately NEVER settled here
  // — same rule as the await-deadline return: the still-running
  // run keeps its `running` row for the #3784 sweep.
  if (req.asyncDispatch) {
    return asyncDispatchReceipt({
      jobId: parts.jobId,
      universeId: req.universeId,
      startedAtIso: parts.startedAtIso,
    });
  }
  return awaitScreenOutcome(execution, universal, deps, {
    shards: parts.shards,
    userLogin: req.userLogin,
    startedAtIso: parts.startedAtIso,
    jobId: parts.jobId,
    tenantId: parts.tenantId,
    bridge,
    statusOf: async () => {
      const status = await ports.status(handle.workflowId).catch(() => null);
      return status?.status ?? null;
    },
  });
}

/**
 * Await a started screener run on its own surfaces: the D1
 * parent-row collation first, the workflow instance status for
 * terminal detection (the free path's await; the paid path has
 * its own await below, as in the port).
 */
async function awaitScreenOutcome(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    jobId: string;
    tenantId: string;
    /** Issue #3787: settled only on terminal observation, never on deadline expiry. */
    bridge: ScreenBridge | null;
    statusOf: () => Promise<string | null>;
  },
): Promise<MeshScreenRunResult> {
  void execution;
  void universal;
  const readHistory =
    deps.readWorkflowJobHistory ?? ((t: string, c: string) => readJobHistory(deps.env, t, c));
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const nowMs = deps.nowMs ?? (() => Date.now());
  const pollIntervalMs = deps.workflowPollIntervalMs ?? resolveChatAwaitPollMs(deps.env);
  const deadline = nowMs() + (deps.workflowAwaitDeadlineMs ?? resolveChatAwaitDeadlineMs(deps.env));
  // A terminal instance whose collation has not projected yet
  // gets a few extra polls — projection lag is not a failure.
  let terminalPolls = 0;
  // Issue #3787: assemble + settle the bridge row from the
  // observed terminal state (the deadline return below does
  // NOT settle — the run may still be going, and its `running`
  // row is what the sweep alerts on).
  const finish = async (assembleArgs: {
    collation: WorkflowCollation | null;
    rows: ShardJobRow[] | null;
    terminalNote: string;
  }): Promise<MeshScreenRunResult> => {
    const result = await assembleScreenResult(execution, universal, deps, {
      shards: args.shards,
      userLogin: args.userLogin,
      startedAtIso: args.startedAtIso,
      collation: assembleArgs.collation,
      rows: assembleArgs.rows,
      jobId: args.jobId,
      terminalNote: assembleArgs.terminalNote,
    });
    await settleScreenBridge(args.bridge, result);
    return result;
  };
  for (;;) {
    const rows = await readHistory(args.tenantId, args.jobId).catch(() => null);
    const collation = collationFromRows(rows, args.jobId);
    if (collation) {
      return finish({
        collation,
        rows,
        terminalNote: "completed",
      });
    }
    const status = await args.statusOf().catch(() => null);
    const terminal =
      status !== null &&
      (status === "complete" || status === "errored" || status === "terminated");
    if (terminal) {
      terminalPolls += 1;
      if (terminalPolls >= 3) {
        return finish({
          collation: null,
          rows,
          terminalNote: `ended with workflow status "${status}" before its outcome was projected`,
        });
      }
    }
    if (nowMs() >= deadline) {
      return assembleScreenResult(execution, universal, deps, {
        shards: args.shards,
        userLogin: args.userLogin,
        startedAtIso: args.startedAtIso,
        collation: null,
        rows,
        jobId: args.jobId,
        terminalNote: "did not complete within the chat await window",
      });
    }
    await sleep(pollIntervalMs);
  }
}

/* ------------------------------------------------------------------ */
/* The paid path (S10 order, gateway-owned)                               */
/*                                                                     */
/* Order of operations (each step fail-closed, in this order):         */
/*   1. catalogue price (no stored price → refuse; never invent)       */
/*   2. PaymentsAgent budget check via the S5 gateway (refusal →          */
/*      refuse; zero workflow starts, no free fallback)                */
/*   3. checkout email (none resolvable → refuse)                      */
/*   4. fail-closed account resolution (tenant-checked stores)         */
/*   5. submit through the caller seam → one PaymentWorkflow run;      */
/*      the run id IS the screener job id (one charge per              */
/*      run-request; a retry adopts the same instance)                 */
/*   6. await the run on its own status surface + the D1               */
/*      collation; the result is the screener run's stored             */
/*      read-back, exactly as the free path assembles it.              */
/* The monetization gate's disposition inside the workflow governs     */
/* as configured; this path neither bypasses nor re-interprets it.     */
/* ------------------------------------------------------------------ */

/** The monetization flag read for the paid branch (the routes' composition). */
async function screenMonetizationOn(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
): Promise<boolean> {
  void execution;
  void universal;
  if (deps.monetizationOn) return deps.monetizationOn();
  return createFeatureFlagPort(deps.env).isEnabled("monetization");
}

/**
 * Issue #7146 (Gap 3) — the gateway's free-run coverage probe: resolve
 * the acting login's commercial account (the same resolution the
 * paid path uses, with the in-turn receipt email when one was
 * supplied, "" when none was) and run the ONE shared coverage
 * probe. Returns null when the account cannot be resolved (the
 * stores are unavailable): the caller falls through to the paid
 * path, which fails closed on the same cause — a probe that
 * cannot run never grants a free run and never changes a refusal.
 */
async function probeGatewayFreeCoverage(
  deps: MeshScreenGatewayDeps,
  userLogin: string,
  receiptEmail: string | undefined,
): Promise<CoverageProbeResult | null> {
  try {
    const stores =
      deps.paidScreenStores !== undefined
        ? deps.paidScreenStores
        : await defaultPaidScreenStores(deps.env);
    const { account } = await resolvePaidScreenAccount(
      stores ?? { commercial: null, subscriptions: null },
      {
        userId: userLogin,
        email: typeof receiptEmail === "string" ? receiptEmail.trim() : "",
        tenantId: workflowTenantId(deps.env),
        nowMs: (deps.nowMs ?? Date.now)(),
      },
    );
    return probePaidScreenCoverage(deps.env, account);
  } catch {
    return null;
  }
}

/** Production price source: the operator price catalogue (schema ensured, as the routes ensure). */
async function defaultPaidScreenPriceUSD(env: Env): Promise<number | null> {
  const adapter = createPriceCatalogueAdapter(env as { AGENT_DB?: unknown });
  if (!adapter) return null;
  await ensurePriceCatalogueSchema(adapter.db);
  return adapter.getPrice("stock");
}

/** Production budget check: the S5 gateway (check_payment_budget's machinery, in-process). */
async function defaultPaidBudgetCheck(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  actingLogin: string,
  input: { operation: string; amountCents: number },
): Promise<{ allowed: boolean; reason?: string }> {
  void execution;
  void universal;
  const verdict = await checkPaymentBudgetViaGateway(deps.env, actingLogin, input);
  return {
    allowed: verdict.allowed,
    ...(verdict.reason !== undefined ? { reason: verdict.reason } : {}),
  };
}

/** Production account stores: the env adapters (null when AGENT_DB is unbound). */
async function defaultPaidScreenStores(env: Env): Promise<PaidScreenStorePorts | null> {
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
  env: Env,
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
 * One gateway paid request: budget check → seam → PaymentWorkflow
 * run → awaited read-back. Throws (fail-closed, before any
 * start) on every pre-submission refusal; after submission,
 * every outcome returns as an honest result.
 */
async function runPaidScreen(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  req: {
    filters: StockScreenerFilter;
    userLogin: string;
    universeId: UniverseId;
    screenMode?: "non-deterministic";
    screenIntent?: string;
    executionMode?: import("../../data/jobPipelinePorts").JobExecutionMode;
    /** Issue #4434 (S6/N5): the resolved preset reference, stamped on the run record. */
    presetRef?: StockScreenPresetRef;
    /** Issue #4435: the receipt email the user supplied in the chat turn for this paid run. */
    receiptEmail?: string;
    /** Issue #5921 — caller-explicit async dispatch (see runStockScreenViaGateway). */
    asyncDispatch?: boolean;
  },
  asyncJobSessionId?: string | undefined,
  asyncJobId?: string | undefined,
): Promise<MeshScreenRunResult> {
  void execution;
  void universal;
  const parts = await buildScreenCommand(execution, universal, deps, req);
  const { jobId, tenantId, shards, startedAtIso } = parts;

  // 1. Price from the operator catalogue — fail closed before
  // the budget check when no valid stored price exists.
  const priceUSD = await (deps.paidScreenPriceUSD
    ? deps.paidScreenPriceUSD()
    : defaultPaidScreenPriceUSD(deps.env));
  if (typeof priceUSD !== "number" || !Number.isFinite(priceUSD) || priceUSD <= 0) {
    throw new MeshGatewayError(
      "price_unavailable",
      "Paid screen cannot proceed: no valid stored price for family \"stock\" in the operator price catalogue " +
        "(fail-closed — prices are operator-set, never invented). No budget check ran, no workflow was started, and no screen ran.",
    );
  }

  // 2. PaymentsAgent budget check FIRST, through the S5 gateway.
  // A refusal ends the request here: no workflow start, and
  // no free fallback — monetization on never runs a screen
  // for free.
  const amountCents = Math.round(priceUSD * 100);
  const budgetInput = { operation: SCREEN_GATEWAY_BUDGET_OPERATION, amountCents };
  const verdict = await (deps.paidBudgetCheck
    ? deps.paidBudgetCheck(req.userLogin, budgetInput)
    : defaultPaidBudgetCheck(execution, universal, deps, req.userLogin, budgetInput));
  if (!verdict.allowed) {
    throw new MeshGatewayError(
      "budget_denied",
      `Paid screen refused by the PaymentsAgent budget check: ${verdict.reason ?? "no reason given"} ` +
        `(operation "${SCREEN_GATEWAY_BUDGET_OPERATION}", amount ${amountCents} cents). No workflow was started and no screen ran.`,
    );
  }

  // 3. Checkout contact (issue #4435). The receipt email is
  // the user-supplied contact for this run: the tool call's
  // receiptEmail (asked for in the chat turn when none was
  // known) wins; else the composed seam, when one is composed
  // in. A supplied address that is not a well-formed email
  // refuses coded before any start — never a checkout minted
  // to a malformed contact. With no address at all the gateway
  // refuses coded checkout_email_required, naming the missing
  // contact and the action (reply with the receipt email
  // address) — never a bare refusal, never a screen that
  // silently runs free.
  const inTurnEmail = typeof req.receiptEmail === "string" ? req.receiptEmail.trim() : "";
  let email = "";
  let receiptEmailSource: "in-turn" | "seam" | undefined;
  if (inTurnEmail) {
    if (!isValidEmailFormat(inTurnEmail)) {
      throw new MeshGatewayError(
        "checkout_email_required",
        "Paid screen refused: the receipt email supplied in the chat turn is not a well-formed email address " +
          "(reply with a valid receipt email address for this paid screen). No workflow was started and no screen ran.",
      );
    }
    email = inTurnEmail;
    receiptEmailSource = "in-turn";
  } else {
    email = ((await deps.checkoutEmail?.()) ?? "").trim();
    if (email) {
      if (!isValidEmailFormat(email)) {
        throw new MeshGatewayError(
          "checkout_email_required",
          "Paid screen refused: the composed checkout email source returned an address that is not a well-formed email. " +
            "No workflow was started and no screen ran.",
        );
      }
      receiptEmailSource = "seam";
    }
  }
  if (!email) {
    throw new MeshGatewayError(
      "checkout_email_required",
      "Paid screen requires a receipt email when monetization is on, and none was supplied for this chat turn: " +
        "reply with the receipt email address for this paid screen and the run will proceed. " +
        "No workflow was started and no screen ran.",
    );
  }

  // 4. Fail-closed account resolution (tenant-checked).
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
    screenerCommand: parts.command,
  });
  const binding =
    deps.paymentWorkflowBinding !== undefined
      ? (deps.paymentWorkflowBinding ?? undefined)
      : (deps.env.PAYMENT_WORKFLOW as unknown as PaymentWorkflowBinding | undefined);
  const started = await startPaymentWorkflowViaBinding(binding, params);

  await recordScreenStartHop(execution, universal, deps, parts, "payment.start");

  // 6. Await: the payment run starts the screener under the
  // same job id once coverage/payment lands. Issue #3787: the
  // bridge row tracks the awaited payment run (its workflow
  // id), so a payment run that stalls is sweep-visible too.
  const bridge = await startScreenBridge(execution, universal, deps, {
    jobId,
    displayName: `Stock screen — ${req.universeId}`,
    workflowId: started.workflowId,
    userLogin: req.userLogin,
    nowIso: startedAtIso,
  }, asyncJobSessionId, asyncJobId);
  // Issue #5921 — same early return as the free path: the
  // payment run was submitted and the bridge row started; the
  // receipt carries the receipt-email source like every paid
  // outcome. The bridge is deliberately NEVER settled here —
  // same rule as the await-deadline return.
  if (req.asyncDispatch) {
    return asyncDispatchReceipt({
      jobId,
      universeId: req.universeId,
      startedAtIso,
      receiptEmailSource,
    });
  }
  return awaitPaidScreenOutcome(execution, universal, deps, {
    shards,
    userLogin: req.userLogin,
    startedAtIso,
    jobId,
    tenantId,
    workflowId: started.workflowId,
    bridge,
    // Issue #4435: the run record names where its receipt
    // email came from (in-turn vs seam).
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
      return `payment run ${runRequestId} is still awaiting payment (checkout outstanding) — no screen was started and no charge was confirmed. ${CREDITS_TOP_UP_HINT}`;
    case "coverage_required":
      return `payment run ${runRequestId} requires subscription or credit coverage before it can start — no screen was started. ${CREDITS_TOP_UP_HINT}`;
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
 * Await a submitted gateway payment run: poll the D1 collation
 * for the screener job id (the read-back the free path uses)
 * and the payment instance's own status surface. A terminal
 * payment outcome other than "started" returns promptly with
 * its honest note; "started" keeps polling the collation —
 * the screen runs under its own workflow from there.
 */
async function awaitPaidScreenOutcome(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    jobId: string;
    tenantId: string;
    workflowId: string;
    /** Issue #3787: settled only on terminal observation, never on deadline expiry. */
    bridge: ScreenBridge | null;
    /** Issue #4435: where the paid run's receipt email came from — stamped on every outcome. */
    receiptEmailSource?: "in-turn" | "seam";
  },
): Promise<MeshScreenRunResult> {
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
  // Issue #3787: same settle rule as the free path — the
  // deadline return below does NOT settle the bridge row.
  // Issue #4435: every outcome carries the receipt-email
  // source, so the run record names it even on deadline.
  const withSource = (result: MeshScreenRunResult): MeshScreenRunResult =>
    args.receiptEmailSource ? { ...result, receiptEmailSource: args.receiptEmailSource } : result;
  const finish = async (assembleArgs: {
    collation: WorkflowCollation | null;
    rows: ShardJobRow[] | null;
    terminalNote: string;
  }): Promise<MeshScreenRunResult> => {
    const result = withSource(
      await assembleScreenResult(execution, universal, deps, {
        shards: args.shards,
        userLogin: args.userLogin,
        startedAtIso: args.startedAtIso,
        collation: assembleArgs.collation,
        rows: assembleArgs.rows,
        jobId: args.jobId,
        terminalNote: assembleArgs.terminalNote,
      }),
    );
    await settleScreenBridge(args.bridge, result);
    return result;
  };
  for (;;) {
    const rows = await readHistory(args.tenantId, args.jobId).catch(() => null);
    const collation = collationFromRows(rows, args.jobId);
    if (collation) {
      return finish({
        collation,
        rows,
        terminalNote: "completed",
      });
    }
    const pStatus = await readPaymentStatus(args.workflowId).catch(() => null);
    if (
      pStatus &&
      (pStatus.status === "complete" || pStatus.status === "errored" || pStatus.status === "terminated")
    ) {
      const outcome = paymentOutcomeStatus(pStatus.output);
      if (outcome !== "started") {
        return finish({
          collation: null,
          rows,
          terminalNote: paymentTerminalNote(outcome, pStatus.status, args.jobId),
        });
      }
      // Outcome "started": the screener is running under its
      // own workflow; keep polling the collation until the
      // deadline, exactly as the free path awaits its run.
    }
    if (nowMs() >= deadline) {
      return withSource(
        await assembleScreenResult(execution, universal, deps, {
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

/* ------------------------------------------------------------------ */
/* Collation + canonical read-back + assembly                          */
/* ------------------------------------------------------------------ */

/**
 * The collation out of a chain's projection rows: the parent
 * row (keyed by the job id) carries it as its resultJson once
 * project-final lands. The announce row's {jobId, detail}
 * shape has no lifecycle — not terminal, keep polling.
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
  allStocks: MeshScreenRunResult["allStocks"];
  opportunities: MeshScreenRunResult["opportunities"];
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
        ? (parsed.allStocks as MeshScreenRunResult["allStocks"])
        : [],
      opportunities: Array.isArray(parsed.opportunities)
        ? (parsed.opportunities as MeshScreenRunResult["opportunities"])
        : [],
    };
  } catch {
    return null;
  }
}

/**
 * Read back the canonical screener reports stored at or after
 * the run started (the store seam keys created_at to the run's
 * own timestamp, which follows the workflow start). User-scoped
 * via listScheduledReports (strict filter when the login is
 * known — it always is here). Bodies stored out-of-line resolve
 * through R2.
 */
async function readStoredScreenBodies(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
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

function resultFromStoredBody(body: StoredScreenBody): MeshScreenRunResult {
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
 * Assemble the gateway result for a started run: per-shard
 * results read back from mas_reports, aggregated the way the
 * route's ALL path aggregates (success iff at least one shard
 * succeeded unless the collation lifecycle is Failed; counts
 * sum; rows concatenate in shard order). Stage failures
 * surface as coded failures: the error is the collation's, the
 * shard outcome's, the stored failure record's, or the
 * projection detail's — in that order — never a fabricated
 * success.
 */
async function assembleScreenResult(
  // #6983: the composed pair leads every handler signature (see runStockScreenViaGateway).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: MeshScreenGatewayDeps,
  args: {
    shards: WorkflowJobCommand["shards"];
    userLogin: string;
    startedAtIso: string;
    collation: WorkflowCollation | null;
    rows: ShardJobRow[] | null;
    jobId: string;
    terminalNote: string;
  },
): Promise<MeshScreenRunResult> {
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
      (b, i) => !used.has(i) && b.universe !== undefined && b.universe === shard.universe,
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
    const error =
      collation?.error ??
      detailFor("leg:parent") ??
      shards.map((s) => shardError(s.shardId)).find((e) => typeof e === "string") ??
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
