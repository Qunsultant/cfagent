/**
 * Discrete scheduled-job executors (#6798, SupraFlo R2 parity slice A3).
 *
 * The Worker-side bodies of the discrete jobs that move to R2: each executor
 * takes only env (+ params) and reads D1 / fetch, never an agentCtx and never
 * DO storage. The DiscreteJobWorkflow step calls the executor for its job;
 * the "host" residency calls the same executor inline — one body, two
 * residencies, no second implementation.
 *
 * Jobs NOT in this registry (reflection, adaptation, retention, the
 * stale-ledger and stale-async-job sweeps) are stopped, not moved: their
 * bodies read DO SQLite or agent-DO state (see ~/workspace/6798-a3-design.md
 * for the per-job evidence). Research, goal screens, strategy discovery and
 * options analysis ride their own existing workflow submissions, not this
 * registry.
 *
 * Issue #7218 (ADR 0042 D3) — the `resource.*` family joins this registry
 * (its domain services are D1-backed: src/agents/resourceGoals.ts over
 * the D1 resource projection). The other D3 items do NOT join it, for the
 * same stopped-not-moved reason: `index.*` already runs as a SupraFlo
 * job — the feed universe jobs (`wikipedia-universe` /
 * `holdings-universe` / `listings-universe`, one `feed.universe` step
 * each, #6799), and its goals are retired; `chain.execute`,
 * `pipeline:social-daily` and `autopilot.evaluate` have no Worker-side
 * domain-service door — the chain leg executor needs a DO/SQL runtime
 * (src/agentic/chainExecutor.ts, never constructed in production), the
 * social pipeline's stores are SessionQuota DO-backed
 * (src/supra/suprapub/adapters/socialPipeline.ts), and the autopilot evaluate path is
 * an OrchestratorAgent method over DO SQLite state + verdicts
 * (src/agents/orchestrator/autopilot.ts). Those three are open
 * decisions on #7218, not exceptions recorded here.
 */
import type { Env } from "../types";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { createOtelMetrics } from "../observability/otelMetricsProvider";
import { createD1ResourceDb } from "../data/d1ResourceUsageAdapter";
import {
  resourceSlackPost,
  runResourceCapAlert,
  runResourceComparison,
  runResourceRollup,
} from "../agents/resourceGoals";
import type { SlackDeliveryEnv } from "@supra/pub";
import { resolveIaaaTenant } from "@supra/sec/doors/iaaaGithubEndToEnd";
import { resolvePlatformId } from "@supra/sec/audit/attributionEnvelope";
import { getServiceUserLogin } from "@supra/sec/identity/serviceIdentity";
import {
  createJobRunRecordAdapter,
  jobRunRecorderFromEnv,
} from "../data/createJobRunRecordPorts";
import { sanitizeScheduledJobErrorCode } from "../observability/scheduledJobOutcomes";
import {
  buildHuntRunRecordInput,
  executeOpportunityHunt,
  loadHuntCloses,
  type HuntBarsMeta,
  type OpportunityHuntResult,
} from "./opportunityHunt";
import { huntPlatformContextFor } from "@supra/res/doors";
import {
  createD1IndexListDb,
  D1IndexListStore,
} from "../data/d1IndexListAdapter";
import {
  createIndexListRefreshExecutor,
  fetchWikipediaIndexHtml,
  type IndexListJobResult,
} from "./indexListJob";
import { loadFeedJobConfigSnapshotOrDefaults } from "@supra/tap";
import {
  createIndexMembershipService,
  createListingsDerivedIndexMembershipAdapter,
  createWikipediaIndexMembershipAdapter,
} from "../trading";
import { fetchAllUsStockListings } from "./nasdaqListings";
import {
  createLifecycleAdapter,
  ensureLifecycleSchema,
} from "../data/createLifecyclePorts";
import { digestDayKey } from "../data/lifecyclePorts";
import { readReports } from "../data/createAuditReportPorts";
import { createDigestContentProvider } from "@supra/pub";
import {
  createLifecycleEmailSender,
  resolveLifecycleEmailTier,
  sendDueDigests,
} from "@supra/pub";
import {
  REPORTS_BACKFILL_FAILED_CODE,
  runCanonicalIndexBackfillAll,
  shouldFireReportsIndexBackfillTick,
  type CanonicalIndexBackfillOutcome,
} from "./reportSemanticIndex";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "services/discreteJobExecutors",
});

/** The discrete jobs this slice moves to R2 (+ #7218: the `resource.*` family). */
export const DISCRETE_JOB_IDS = [
  "opportunity-hunt",
  "lifecycle-digest",
  "reports-index-backfill",
  "resource.rollup_daily",
  "resource.cap_alert",
  "resource.dashboard_comparison",
] as const;

export type DiscreteJobId = (typeof DISCRETE_JOB_IDS)[number];

export function isDiscreteJobId(value: unknown): value is DiscreteJobId {
  return (
    typeof value === "string" &&
    (DISCRETE_JOB_IDS as readonly string[]).includes(value)
  );
}

/** Params a discrete-job dispatch carries (workflow params are JSON). */
export interface DiscreteJobParams {
  userLogin?: string;
  scheduleId?: string;
  trigger?: "manual" | "scheduled";
  /** Digest pass: operator-supplied items per user (route body passthrough). */
  itemsByUser?: Record<string, string[]>;
  /** Test seam; defaults to Date.now(). */
  nowMs?: number;
}

export interface DiscreteJobOutcome {
  job: DiscreteJobId;
  outcome: "success" | "failure" | "skipped";
  descriptor: string;
  detail?: string;
  error?: string;
}

export type DiscreteJobExecutor = (
  env: Env,
  params: DiscreteJobParams,
) => Promise<DiscreteJobOutcome>;

/**
 * Issue #3652 — the opportunity hunt, moved verbatim from
 * `ScheduledAgent.huntOpportunities`: execute `search.opportunity_hunt` over
 * the live persisted technicals bars. The bar source is the same artifact the
 * screener reads; a missing or stale artifact is a named failure
 * (`opportunity_hunt_no_bars`), never an empty "success".
 *
 * Issue #6734 — the executor owns the hunt's ONE run record, the way the
 * Worker route owns its record: the hunt runs through the one loader
 * (`loadHuntCloses`, #6733) with the required trigger and the
 * structured-logger seam, and the run — success or failure — is
 * written to the D1 run ledger (system "job-pipeline") before the
 * outcome returns. A success whose record write fails throws
 * `opportunity_hunt_record_failed` (fail-closed: a run that cannot
 * be recorded honestly is a failed run). A hunt failure returns a
 * failure outcome, never a throw, so the tick's hunt branch can
 * record the tick error without recording a second row; the
 * failure record itself is best-effort — a record-write failure
 * inside the failure path is logged and never masks the hunt's
 * own failure (the route's rule). When AGENT_DB is unbound the
 * failure record cannot land at all: the outcome still names the
 * failure, the tick error stays visible, and the goal stays due.
 */
export async function executeOpportunityHuntJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const now = new Date(params.nowMs ?? Date.now());
  const started = now.toISOString();
  const triggeredBy = params.trigger ?? "scheduled";
  const serviceLogin = getServiceUserLogin(env);
  const logger = createStructuredLogger(createObservabilitySink(env), {
    component: "opportunity-hunt",
    ...(serviceLogin ? { actorId: serviceLogin } : {}),
  });
  const recorder = jobRunRecorderFromEnv(env);
  // #7743: scheduled hunt consumes the one PlatformContext/
  // catalogue (SupraRes home); this executor delegates only.
  const huntSelection = huntPlatformContextFor({
    ...(serviceLogin ? { userLogin: serviceLogin } : {}),
  });
  logger.info("opportunity_hunt.platform_context", {
    serviceId: huntSelection.platformContext.identity.serviceId,
    universeId: huntSelection.universeId,
    providerIds: huntSelection.platformContext.providers.map((x) => x.providerId),
  });
  const recordRun = async (input: {
    result: OpportunityHuntResult | null;
    bars: HuntBarsMeta | null;
    error?: string;
  }) =>
    recorder.recordRun({
      ...buildHuntRunRecordInput({
        result: input.result,
        bars: input.bars,
        started,
        finished: new Date().toISOString(),
        triggeredBy,
        ...(params.scheduleId ? { scheduleId: params.scheduleId } : {}),
        ...(input.error !== undefined ? { error: input.error } : {}),
      }),
      system: "job-pipeline",
    });
  let result: OpportunityHuntResult;
  let bars: HuntBarsMeta;
  try {
    ({ result, bars } = await executeOpportunityHunt({
      now: () => now,
      trigger: triggeredBy,
      loadCloses: () => loadHuntCloses(env, now),
      logger,
    }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    try {
      await recordRun({
        result: null,
        bars: (err as { bars?: HuntBarsMeta }).bars ?? null,
        error: message,
      });
    } catch (recordErr) {
      const recordMessage =
        recordErr instanceof Error ? recordErr.message : String(recordErr);
      logger.error(
        "opportunity_hunt.record_failed",
        { trigger: triggeredBy, error: recordMessage },
        { errorCode: "opportunity_hunt_record_failed" },
      );
    }
    return {
      job: "opportunity-hunt",
      outcome: "failure",
      descriptor: message,
      error: message,
    };
  }
  try {
    await recordRun({ result, bars });
  } catch (recordErr) {
    const recordMessage =
      recordErr instanceof Error ? recordErr.message : String(recordErr);
    throw new Error(`opportunity_hunt_record_failed: ${recordMessage}`);
  }
  return {
    job: "opportunity-hunt",
    outcome: "success",
    descriptor: result.summary,
  };
}

/**
 * @deprecated #6799 — the index-list refresh no longer runs as a
 * discrete job: it is the feed job's `feed.universe` step (group
 * universe jobs) + the hydration step. Superseded by
 * src/supra/supratap/feed/pipeline/feedJobs.ts (`resolveUniverseListWithHydration`) and
 * the `feed.universe` step in src/supra/supratap/feed/catalog/feedPipelineJobs.ts. This wrapper stays callable
 * so existing tests keep proving it, but it is deregistered below
 * and no live path dispatches it. See
 * docs/architecture/transition/deprecations.md.
 *
 * Issue #1980 — the Wikipedia index-list refresh, moved verbatim from the
 * onCron production path: D1 store via AGENT_DB + global fetch over the
 * #1852 adapter's own Wikipedia URLs. The holdings operation is NOT wired
 * here (no production fetcher binding exists for it; it stays on the DO
 * branch, failing visibly and staying due), and listings is out of A3 scope.
 */
export async function executeIndexRefreshJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<Omit<DiscreteJobOutcome, "job"> & { job: "index-refresh-wikipedia" }> {
  const operation = "index.refresh_wikipedia" as const;
  const db = (env as unknown as { AGENT_DB?: unknown }).AGENT_DB;
  if (!db) {
    throw new Error("index_refresh_store_unbound: AGENT_DB is not bound on this host");
  }
  const service = createIndexMembershipService({
    wikipedia: createWikipediaIndexMembershipAdapter(fetchWikipediaIndexHtml),
    holdings: {
      getMembers: async () => {
        throw new Error(
          "holdings fetcher not bound — the Wikipedia refresh path never calls it",
        );
      },
    },
    // #5956 — the listings-derived adapter (tech / etf / lev_etf): bound
    // for real, never a stub — the service carries it, the Wikipedia
    // operation never calls it.
    listings: createListingsDerivedIndexMembershipAdapter(
      fetchAllUsStockListings,
    ),
  });
  const result: IndexListJobResult = await createIndexListRefreshExecutor({
    store: new D1IndexListStore(createD1IndexListDb(db as D1Database)),
    service,
    // #7358 — the per-index minimum member counts (resolved
    // config: env > D1 row > file default; a transport failure
    // reading the rows degrades to file defaults, never to no
    // floor). A partial parse lands in `failures`, never stored.
    minMembersByIndex: (
      await loadFeedJobConfigSnapshotOrDefaults(env, (err) =>
        structuredLog.warn("discreteJob.index_refresh_config_load_failed", {
          message: `[discrete-job] feed-job config could not be read — running this refresh on file-default minima: ${err instanceof Error ? err.message : String(err)}`,
        }),
      )
    ).minMembersByIndex(),
  })(operation);
  for (const f of result.failures) {
    structuredLog.error("discreteJob.index_refresh_failure", {
      message: `[discreteJob] index-refresh-wikipedia: ${f.index}: ${f.error}`,
    });
  }
  return {
    job: "index-refresh-wikipedia",
    outcome: "success",
    descriptor:
      result.failures.length > 0
        ? `stored ${result.artifacts.length} index lists; failed: ${result.failures.map((f) => f.index).join(", ")}`
        : `stored ${result.artifacts.length} index lists`,
  };
}

/**
 * Issue #2659 (monetization Phase 2.4) — the scheduled lifecycle digest
 * pass, moved verbatim from the run-due route's core: D1 lifecycle store +
 * cfpay A2A sender (via the shared `createLifecycleEmailSender`) + the
 * tenant-projection content provider. The once-per-UTC-day guard is
 * re-checked here (the route checks it too, before dispatch) so a direct
 * dispatch is idempotent; a store failure in enumeration throws, so no day
 * marker is written and the next tick retries.
 */
export async function executeLifecycleDigestJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const lifecycle = createLifecycleAdapter(env as { AGENT_DB?: unknown });
  if (!lifecycle) {
    throw new Error("lifecycle_digest_store_unbound: AGENT_DB is not bound on this host");
  }
  await ensureLifecycleSchema(lifecycle.db);
  const day = digestDayKey(params.nowMs ?? Date.now());
  if (await lifecycle.hasDigestPassRun(day)) {
    return {
      job: "lifecycle-digest",
      outcome: "skipped",
      descriptor: "already-ran-today",
      detail: day,
    };
  }
  const sender = createLifecycleEmailSender(env);
  if (!sender) {
    throw new Error("lifecycle_digest_sender_unbound: Digest pass unavailable: no email transport configured.");
  }
  const itemsByUser = params.itemsByUser ?? {};
  // Issue #2981: the tick's itemsProvider. An operator/system caller may
  // still supply itemsByUser (including an explicit empty override); when
  // no override exists for a subscriber, the digest content provider reads
  // that subscriber's tenant projection (agent_reports via readReports).
  // The provider never invents content: no windowed reports → [] → the
  // pass honestly skips that subscriber.
  // Issue #6798: the provider's window is as-of the same nowMs as
  // the day key above — without this the window reads wall-clock
  // while the pass runs as-of params.nowMs, so a fixed-time tick
  // (tests, backfill) windows the wrong day and honestly skips.
  const digestContentProvider = createDigestContentProvider(
    (tenantId) => readReports(env as { AGENT_DB?: unknown }, tenantId),
    () => params.nowMs ?? Date.now(),
  );
  const summary = await sendDueDigests({
    store: lifecycle,
    sender,
    tierResolver: (userId) => resolveLifecycleEmailTier(env, userId),
    itemsProvider: async (userId, tenantId) =>
      itemsByUser[userId] !== undefined
        ? itemsByUser[userId]
        : digestContentProvider(userId, tenantId),
    ...(params.nowMs !== undefined ? { nowMs: params.nowMs } : {}),
  });
  await lifecycle.markDigestPassRun(day);
  structuredLog.info("discreteJob.lifecycle_digest_pass", {
    message: `[discreteJob] lifecycle digest pass day=${day} attempted=${summary.attempted} sent=${summary.sent} skipped=${summary.skipped} failed=${summary.failed}`,
  });
  return {
    job: "lifecycle-digest",
    outcome: "success",
    descriptor: `digest pass day=${day} attempted=${summary.attempted} sent=${summary.sent} skipped=${summary.skipped} failed=${summary.failed}`,
    detail: day,
  };
}

/**
 * Issue #3527 S4/S5 — the reports canonical-index backfill sweep.
 *
 * The guard is re-expressed on the D1 run ledger (the A1 `latestByJob`
 * precedent): the sweep fires when no SUCCESSFUL backfill run landed in the
 * last 7 days. The DO `mas_settings` marker
 * (`reports_index_backfill_last_run`) is retired — left, unread. The work
 * reads D1 when AGENT_DB is bound (`runCanonicalIndexBackfillAll`); the
 * outcome folds onto the D1 ledger in `foldReportsBackfillRunOutcome`
 * below (same id shape, kind, origin the route's deleted
 * `recordReportsBackfillRun` used — the fold moved here with the work).
 */
export const REPORTS_INDEX_BACKFILL_JOB_ID = "reports-index-backfill";
export const REPORTS_INDEX_BACKFILL_ORIGIN = "reports-index-backfill";

/** Last successful backfill run's start, from the D1 run ledger (null = never). */
export async function latestSuccessfulBackfillRunAt(
  env: Env | null | undefined,
): Promise<string | null> {
  const ledger = createJobRunRecordAdapter(env ?? {});
  if (!ledger) return null;
  const recent = await ledger.listRecent(50);
  const successful = recent.filter(
    (r) =>
      (r as { origin?: unknown }).origin === REPORTS_INDEX_BACKFILL_ORIGIN &&
      r.outcome === "success",
  );
  if (successful.length === 0) return null;
  let latest = successful[0].started;
  for (const row of successful) {
    if (Date.parse(row.started) > Date.parse(latest)) latest = row.started;
  }
  return latest;
}

export async function foldReportsBackfillRunOutcome(
  env: Env,
  args: {
    ranAt: string;
    status: "completed" | "failed";
    trigger: "scheduled" | "manual";
    codedError?: string;
    outcome?: CanonicalIndexBackfillOutcome;
  },
): Promise<void> {
  try {
    // Issue #6101 — the outcome folds directly onto D1 (no DO row,
    // no projection); best-effort, never fails the backfill. An
    // unbound ledger is the named error, logged below.
    const ledgerStore = createJobRunRecordAdapter(env ?? {});
    if (!ledgerStore) {
      throw new Error("[run-ledger] D1 run-ledger binding unbound (AGENT_DB) (#6101).");
    }
    await ledgerStore.foldJobOutcome(
      {
        id: `${REPORTS_INDEX_BACKFILL_JOB_ID}:${args.ranAt}`,
        kind: "reports",
        trigger: args.trigger,
        status: args.status,
        scanned: args.outcome?.rows,
        matched: args.outcome?.upserted,
        codedError: args.codedError,
        deliveryStates: args.outcome
          ? {
              pages: String(args.outcome.pages),
              upserted: String(args.outcome.upserted),
              skippedRetention: String(args.outcome.skippedRetention),
            }
          : undefined,
        origin: REPORTS_INDEX_BACKFILL_ORIGIN,
        createdAt: args.ranAt,
      },
      resolveIaaaTenant(env),
      resolvePlatformId(env.PLATFORM_ID),
      Date.now(),
    );
  } catch (err) {
    structuredLog.warn("scheduled_job_outcome.run_record_failed", {
      message: "[discreteJob] reports-index-backfill run record failed",
      job: REPORTS_INDEX_BACKFILL_JOB_ID,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function executeReportsIndexBackfillJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const now = new Date(params.nowMs ?? Date.now());
  const ranAt = now.toISOString();
  const trigger = params.trigger ?? "scheduled";
  if (!env.AGENT_DB) {
    throw new Error("reports_backfill_store_unbound: AGENT_DB is not bound on this host");
  }
  const lastFiredAt = await latestSuccessfulBackfillRunAt(env);
  const decision = shouldFireReportsIndexBackfillTick(now, lastFiredAt);
  if (!decision.fire) {
    return {
      job: "reports-index-backfill",
      outcome: "skipped",
      descriptor: `too-soon (last fired ${decision.lastFiredAt})`,
      detail: decision.lastFiredAt,
    };
  }
  try {
    // A bound AGENT_DB reads D1 (the #6103 D1-only read); the sql param
    // is the legacy DO-port fallback and is never touched on this path.
    const outcome = await runCanonicalIndexBackfillAll(
      env,
      null as unknown as Parameters<typeof runCanonicalIndexBackfillAll>[1],
    );
    await foldReportsBackfillRunOutcome(env, {
      ranAt,
      status: "completed",
      trigger,
      outcome,
    });
    return {
      job: "reports-index-backfill",
      outcome: "success",
      descriptor: `backfilled ${outcome.upserted} rows across ${outcome.pages} pages (${outcome.rows} rows)`,
      detail: ranAt,
    };
  } catch (err) {
    const fromErr = sanitizeScheduledJobErrorCode(
      (err as { code?: unknown } | null)?.code,
    );
    const code =
      fromErr !== "unknown" ? fromErr : REPORTS_BACKFILL_FAILED_CODE;
    await foldReportsBackfillRunOutcome(env, {
      ranAt,
      status: "failed",
      trigger,
      codedError: code,
    });
    throw err;
  }
}

/**
 * Issue #7218 (ADR 0042 D3) — `resource.rollup_daily` as a SupraFlo
 * discrete job: the tick branch (`ScheduledAgent.onCron`,
 * `src/agents/scheduled-agent.ts`, the `resource.rollup_daily` branch)
 * moved verbatim into the executor — D1 resource db via AGENT_DB, the
 * rollup for the previous UTC day, the same rows handed to the OTEL
 * metrics recorder (best-effort, never fails the rollup), flush +
 * shutdown exactly like the branch. An unbound AGENT_DB throws the
 * named error (the branch's fail-visible rule: goal stays due, never
 * a stamped success). The tick still owns the run record until #7215
 * re-points the branch at this job: the executor returns the outcome
 * and writes no record of its own.
 */
export async function executeResourceRollupJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const rawDb = (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!rawDb) {
    throw new Error("resource_store_unbound: AGENT_DB is not bound on this host");
  }
  const db = createD1ResourceDb(rawDb);
  const otelMetrics = createOtelMetrics(env);
  try {
    const result = await runResourceRollup({
      db,
      nowMs: params.nowMs ?? Date.now(),
      metrics: otelMetrics.recorder,
    });
    await otelMetrics.flush();
    return {
      job: "resource.rollup_daily",
      outcome: "success",
      descriptor: "rollup complete",
      detail: result.day,
    };
  } finally {
    await otelMetrics.shutdown().catch(() => {
      // Best-effort teardown.
    });
  }
}

/**
 * Issue #7218 (ADR 0042 D3) — `resource.cap_alert` as a SupraFlo
 * discrete job: the tick branch moved verbatim — D1 resource db via
 * AGENT_DB, the hourly 70% evaluation with the production Slack
 * poster, delivery dedup in alert state. Outcome mapping mirrors the
 * branch exactly: a failed delivery is a `skipped` outcome (state
 * unmarked, so the next tick retries; the per-budget errors ride the
 * `error` field, the way the branch records them as tick errors), a
 * missing Slack destination is a `success` outcome whose descriptor
 * names the undeliverable budgets (the branch marks them and records
 * one tick error per breach-day), anything else is `success` with
 * "alert evaluated". Tier delivery failures behave exactly as the
 * branch treats them today: they are not the skip trigger (only the
 * 70% `undelivered` list is) — #7215's re-point preserves that, it
 * does not change it here.
 */
export async function executeResourceCapAlertJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const rawDb = (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!rawDb) {
    throw new Error("resource_store_unbound: AGENT_DB is not bound on this host");
  }
  const result = await runResourceCapAlert({
    db: createD1ResourceDb(rawDb),
    nowMs: params.nowMs ?? Date.now(),
    post: resourceSlackPost,
    env: env as unknown as SlackDeliveryEnv,
  });
  if (result.undelivered.length > 0) {
    const detail = result.undelivered
      .map((u) => `${u.budget}: ${u.error}`)
      .join("; ");
    return {
      job: "resource.cap_alert",
      outcome: "skipped",
      descriptor: `alert delivery failed (${result.undelivered.map((u) => u.budget).join(", ")})`,
      detail: result.day,
      error: detail,
    };
  }
  const undeliverable = [...result.noDestination, ...result.tierNoDestination].map(
    (n) => n.budget,
  );
  return {
    job: "resource.cap_alert",
    outcome: "success",
    descriptor:
      undeliverable.length > 0
        ? `alert evaluated; undeliverable — no Slack destination configured (${undeliverable.join(", ")}); recorded in alert state`
        : "alert evaluated",
    detail: result.day,
  };
}

/**
 * Issue #7218 (ADR 0042 D3) — `resource.dashboard_comparison` as a
 * SupraFlo discrete job: the tick branch moved verbatim — D1 resource
 * db via AGENT_DB, the comparison report for the latest completed
 * rollup day, so a forced evaluation reproduces the scheduled run
 * exactly (same rows, same report JSON). No completed rollup yet is
 * a `skipped` outcome (the branch's expected transient state: goal
 * stays due, retries tomorrow, no tick error). The tick still owns
 * the run record until #7215 re-points the branch at this job.
 */
export async function executeResourceComparisonJob(
  env: Env,
  params: DiscreteJobParams,
): Promise<DiscreteJobOutcome> {
  const rawDb = (env as unknown as { AGENT_DB?: D1Database }).AGENT_DB;
  if (!rawDb) {
    throw new Error("resource_store_unbound: AGENT_DB is not bound on this host");
  }
  const result = await runResourceComparison({ db: createD1ResourceDb(rawDb) });
  if ("skipped" in result) {
    return {
      job: "resource.dashboard_comparison",
      outcome: "skipped",
      descriptor: "no completed rollup yet",
    };
  }
  return {
    job: "resource.dashboard_comparison",
    outcome: "success",
    descriptor: "comparison complete",
    detail: result.day,
  };
}

/** The registry: one Worker-side body per moved discrete job. */
export const DISCRETE_JOB_EXECUTORS: Record<DiscreteJobId, DiscreteJobExecutor> = {
  "opportunity-hunt": executeOpportunityHuntJob,
  "lifecycle-digest": executeLifecycleDigestJob,
  "reports-index-backfill": executeReportsIndexBackfillJob,
  "resource.rollup_daily": executeResourceRollupJob,
  "resource.cap_alert": executeResourceCapAlertJob,
  "resource.dashboard_comparison": executeResourceComparisonJob,
};

/** Run one discrete job's executor by id (unknown id refuses by name). */
export async function runDiscreteJobExecutor(
  env: Env,
  job: string,
  params: DiscreteJobParams = {},
): Promise<DiscreteJobOutcome> {
  if (!isDiscreteJobId(job)) {
    throw new Error(
      `discrete_job_unknown: no discrete job "${job}" is registered for R2 dispatch; known jobs: ${DISCRETE_JOB_IDS.join(", ")}.`,
    );
  }
  return DISCRETE_JOB_EXECUTORS[job](env, params);
}
