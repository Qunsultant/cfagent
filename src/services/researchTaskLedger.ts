/**
 * Issue #577 — durable research task ledger (transformation mandate §6;
 * design: docs/agents/agentic-architecture.md §5, §7). Issue #7895 —
 * the ledger's home is D1 under SupraRec's run-ledger contract
 * (suprarec-SW-3 data layer; suprares-SW-7 run-ledger-as-one-record):
 * one `research_tasks` row per delegated research run, written by
 * the D1 adapter in src/data (d1ResearchTaskLedgerAdapter.ts) and
 * validated by the drizzle-zod projections in
 * src/data/drizzleSchemas.ts — one schema drives the adapter, the
 * ledger core, and every door/API/MCP shape derived from them
 * (supravia-SW-2/3).
 *
 * The ledger tracks a run independently of conversation history:
 * explicit state transitions, idempotency deduplication, heartbeat,
 * the execution path actually taken, an immutable report reference
 * (runId), and a deterministic outcome evaluation. A failed run
 * ends in `escalated` — visible to a human — instead of vanishing
 * into an error return.
 *
 * Recovery (#2761 semantics, #7895 mechanism): interrupted-task
 * recovery is a bounded service sweep
 * (researchTaskRecoverySweep.ts) on the SupraTik maintenance
 * dispatch — never wake-triggered. Active records past the stale
 * bound are terminally marked interrupted (failed → escalated,
 * the interruption recorded in history), never auto-rerun (#615
 * doctrine), idempotency slot respected in both directions.
 *
 * SDK-free: storage is the injected async port below; the D1
 * adapter (production) and the in-memory adapter (tests) share
 * this exact core. D1 starts empty (suprarec-SW-3): DO-held
 * records from before the cutover remain frozen history in the
 * DO store superseded by src/data/d1ResearchTaskLedgerAdapter.ts, never merged into this ledger.
 */
import {
  researchTaskRecordSchema,
  type ResearchTaskRecord,
} from "../data/drizzleSchemas";

export type ResearchTaskStatus = ResearchTaskRecord["status"];

/**
 * Issue #6250 — the agent dispatch is the ONLY execution path.
 * The direct-pipeline "fallback" is removed from
 * runResearchAndPublish (OODA runs on j-stack and nowhere else),
 * so the type can never record a fallback run again. The
 * direct-rollback emergency flag in dispatchResearchEngineRun is a
 * different mechanism (an explicit, default-off incident rollback,
 * not a silent second path) and does not ride this type.
 */
export type ResearchExecutionPath = "executor" | "workflow";

export type ResearchTaskTransition = ResearchTaskRecord["history"][number];
export type ResearchTaskEvaluation = NonNullable<
  ResearchTaskRecord["evaluation"]
>;
export type ResearchTaskEvaluationCheck =
  ResearchTaskEvaluation["checks"][number];

/** The ledger record: the drizzle-zod select projection with its
 * JSON columns parsed (src/data/drizzleSchemas.ts). */
export type ResearchTask = ResearchTaskRecord;

/**
 * The ledger's storage port (async — D1 is async). Adapters map
 * rows to validated ResearchTask records; the core never sees a
 * raw row. `findByIdempotencyKey` returns the most recent record
 * for the key (the idempotency slot's current holder).
 */
export interface ResearchTaskLedgerStore {
  get(id: string): Promise<ResearchTask | null>;
  findByIdempotencyKey(idempotencyKey: string): Promise<ResearchTask | null>;
  insert(task: ResearchTask): Promise<void>;
  update(task: ResearchTask): Promise<void>;
  /** Most recent first (createdAt desc), at most `limit`. */
  list(limit: number): Promise<ResearchTask[]>;
  /** Active records (queued/claimed/running), heartbeat oldest
   * first, at most `limit` — the sweep's bounded work queue. */
  listActive(limit: number): Promise<ResearchTask[]>;
  delete(id: string): Promise<void>;
}

export interface ResearchOutcomeFacts {
  reportRunId?: string | null;
  previousRunId?: string | null;
  expectedTrigger: string;
  expectedUserLogin: string;
  reportTrigger?: string | null;
  reportUserLogin?: string | null;
  summary?: string | null;
  ideas?: number | null;
  watchlist?: number | null;
  rejected?: number | null;
}

/** Issue #615 (R4): default staleness threshold — 30 minutes, far
 * above observed research run durations (minutes-scale). */
export const DEFAULT_STALE_AFTER_MS = 30 * 60 * 1000;

/** Issue #635: retention tiers for terminal task records — 90 days
 * for completed/cancelled, 365 days for failed/escalated (human-review
 * items). Active records are never pruned. */
export const DEFAULT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
export const DEFAULT_ESCALATED_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;

/** The recovery sweep's per-run bound (#7895): at most this many
 * stale records are closed per sweep; the remainder is reported
 * and closed by the next scheduled sweep. */
export const DEFAULT_SWEEP_LIMIT = 100;

const ACTIVE: ReadonlySet<ResearchTaskStatus> = new Set(["queued", "claimed", "running"]);

/**
 * Deterministic outcome evaluation for a finished research run.
 * Every check is independently verifiable from the report's own
 * fields — this is the slice's evaluator, and it is deliberately not
 * a model call (mandate §9/§14).
 */
export function evaluateResearchOutcome(
  facts: ResearchOutcomeFacts,
  evaluatedAt: string
): ResearchTaskEvaluation {
  const counts = [facts.ideas, facts.watchlist, facts.rejected];
  const checks: ResearchTaskEvaluationCheck[] = [
    {
      name: "report_present",
      ok: typeof facts.reportRunId === "string" && facts.reportRunId.length > 0,
      detail: facts.reportRunId ? `runId ${facts.reportRunId}` : "no report runId",
    },
    {
      name: "run_id_fresh",
      ok:
        typeof facts.reportRunId === "string" &&
        facts.reportRunId.length > 0 &&
        facts.reportRunId !== (facts.previousRunId ?? null),
      detail:
        facts.reportRunId && facts.reportRunId === facts.previousRunId
          ? `runId ${facts.reportRunId} is the previous run's, not a fresh report`
          : "runId differs from the previous run",
    },
    {
      name: "trigger_match",
      ok: facts.reportTrigger === facts.expectedTrigger,
      detail: `report trigger ${facts.reportTrigger ?? "none"} vs expected ${facts.expectedTrigger}`,
    },
    {
      name: "login_match",
      ok: facts.reportUserLogin === facts.expectedUserLogin,
      detail: `report login ${facts.reportUserLogin ?? "none"} vs expected ${facts.expectedUserLogin}`,
    },
    {
      name: "summary_present",
      ok: typeof facts.summary === "string" && facts.summary.trim().length > 0,
      detail: facts.summary ? "summary is non-empty" : "summary missing or empty",
    },
    {
      name: "counts_sane",
      ok: counts.every((c) => typeof c === "number" && Number.isFinite(c) && c >= 0),
      detail: `ideas=${facts.ideas ?? "?"} watchlist=${facts.watchlist ?? "?"} rejected=${facts.rejected ?? "?"}`,
    },
  ];
  return {
    verdict: checks.every((c) => c.ok) ? "pass" : "fail",
    evaluatedAt,
    checks,
  };
}

export class ResearchTaskLedger {
  private readonly now: () => string;
  private readonly newId: () => string;

  constructor(
    private readonly store: ResearchTaskLedgerStore,
    opts?: { now?: () => string; newId?: () => string }
  ) {
    this.now = opts?.now ?? (() => new Date().toISOString());
    this.newId =
      opts?.newId ??
      (() =>
        `task-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`);
  }

  /**
   * Create a task, or return the existing *active* task for the same
   * idempotency key (created: false) so duplicate dispatches to
   * produce the successor of the same report share one record.
   */
  async create(input: {
    trigger: "manual" | "scheduled";
    userLogin: string;
    idempotencyKey: string;
  }): Promise<{ task: ResearchTask; created: boolean }> {
    const existing = await this.store.findByIdempotencyKey(input.idempotencyKey);
    if (existing && ACTIVE.has(existing.status)) {
      return { task: existing, created: false };
    }
    const at = this.now();
    const task = researchTaskRecordSchema.parse({
      id: this.newId(),
      idempotencyKey: input.idempotencyKey,
      trigger: input.trigger,
      userLogin: input.userLogin,
      status: "queued",
      createdAt: at,
      updatedAt: at,
      heartbeatAt: at,
      path: null,
      reportRunId: null,
      error: null,
      history: [{ status: "queued", at }],
    });
    await this.store.insert(task);
    return { task, created: true };
  }

  async get(id: string): Promise<ResearchTask | null> {
    return this.store.get(id);
  }

  /** The idempotency slot's current holder (most recent record
   * for the key), or null. */
  async findByIdempotencyKey(
    idempotencyKey: string
  ): Promise<ResearchTask | null> {
    return this.store.findByIdempotencyKey(idempotencyKey);
  }

  /** Most recent first. */
  async list(limit = 50): Promise<ResearchTask[]> {
    return this.store.list(limit);
  }

  async claim(id: string): Promise<ResearchTask> {
    return this.transition(id, ["queued"], "claimed");
  }

  async start(id: string): Promise<ResearchTask> {
    return this.transition(id, ["claimed"], "running");
  }

  async heartbeat(id: string): Promise<ResearchTask> {
    const task = await this.load(id);
    if (task.status !== "claimed" && task.status !== "running") {
      throw new Error(`Research task ${id} cannot heartbeat from status ${task.status}`);
    }
    task.heartbeatAt = this.now();
    task.updatedAt = task.heartbeatAt;
    await this.store.update(task);
    return task;
  }

  async complete(
    id: string,
    outcome: {
      path: ResearchExecutionPath;
      reportRunId: string;
      evaluation: ResearchTaskEvaluation;
    }
  ): Promise<ResearchTask> {
    const task = await this.transition(id, ["running"], "completed");
    task.path = outcome.path;
    task.reportRunId = outcome.reportRunId;
    task.evaluation = outcome.evaluation;
    await this.store.update(task);
    return task;
  }

  async fail(id: string, error: string): Promise<ResearchTask> {
    const task = await this.transition(id, ["claimed", "running"], "failed", error);
    task.error = error;
    await this.store.update(task);
    return task;
  }

  async escalate(id: string, reason: string): Promise<ResearchTask> {
    const task = await this.transition(id, ["failed"], "escalated", reason);
    task.error = task.error ? `${task.error} | escalated: ${reason}` : reason;
    await this.store.update(task);
    return task;
  }

  async cancel(id: string): Promise<ResearchTask> {
    return this.transition(id, ["queued", "claimed"], "cancelled");
  }

  /**
   * Issue #615 (R4): active tasks whose heartbeat is older than
   * staleAfterMs at `at` (default: now), oldest heartbeat first,
   * at most `limit`. Read-only — a stale verdict is a pure
   * function of stored state; terminal tasks never stale.
   */
  async findStale(
    staleAfterMs: number,
    opts?: { at?: string; limit?: number }
  ): Promise<ResearchTask[]> {
    const nowMs = Date.parse(opts?.at ?? this.now());
    const active = await this.store.listActive(opts?.limit ?? DEFAULT_SWEEP_LIMIT);
    return active.filter(
      (t) => nowMs - Date.parse(t.heartbeatAt) > staleAfterMs
    );
  }

  /**
   * Issue #7895 (recovery as service sweep; #2761 disposition):
   * close stale active tasks as interrupted — failed → escalated
   * with the interruption recorded. Bounded: at most `limit`
   * records per call; `remaining` counts stale records beyond
   * the bound (the next scheduled sweep closes them). No
   * auto-rerun: the work may have partially happened, and the
   * report may already be published, so a human reviews the
   * escalation (#615 doctrine). The idempotency slot is
   * respected in both directions — recovery writes only through
   * the ledger's guarded transitions, so an active record still
   * dedupes a duplicate create and a recovered (terminal) record
   * frees its key for a genuinely new run.
   */
  async sweepStale(
    staleAfterMs: number,
    opts?: { at?: string; limit?: number }
  ): Promise<{ recovered: ResearchTask[]; remaining: number }> {
    const limit = opts?.limit ?? DEFAULT_SWEEP_LIMIT;
    const nowMs = Date.parse(opts?.at ?? this.now());
    // Examine one past the bound so `remaining` is honest.
    const stale = await this.findStale(staleAfterMs, {
      at: opts?.at,
      limit: limit + 1,
    });
    const batch = stale.slice(0, limit);
    const recovered: ResearchTask[] = [];
    for (const t of batch) {
      const ageMs = nowMs - Date.parse(t.heartbeatAt);
      recovered.push(
        await this.markInterrupted(
          t.id,
          `interrupted: no heartbeat for ${ageMs}ms (threshold ${staleAfterMs}ms); recovery sweep`
        )
      );
    }
    return { recovered, remaining: stale.length - batch.length };
  }

  /**
   * Issue #635: delete terminal records older than their retention
   * tier (by updatedAt). Active records are never pruned — the
   * stale sweep owns those. Bounded by `limit` deletions per
   * call. Returns the pruned task ids.
   */
  async pruneExpired(
    opts?: { retentionMs?: number; escalatedRetentionMs?: number; limit?: number },
    at?: string
  ): Promise<string[]> {
    const retentionMs = opts?.retentionMs ?? DEFAULT_RETENTION_MS;
    const escalatedRetentionMs =
      opts?.escalatedRetentionMs ?? DEFAULT_ESCALATED_RETENTION_MS;
    const limit = opts?.limit ?? DEFAULT_SWEEP_LIMIT;
    const nowMs = Date.parse(at ?? this.now());
    const pruned: string[] = [];
    for (const task of await this.store.list(Number.MAX_SAFE_INTEGER)) {
      if (pruned.length >= limit) break;
      if (ACTIVE.has(task.status)) continue;
      const tierMs =
        task.status === "failed" || task.status === "escalated"
          ? escalatedRetentionMs
          : retentionMs;
      if (nowMs - Date.parse(task.updatedAt) <= tierMs) continue;
      await this.store.delete(task.id);
      pruned.push(task.id);
    }
    return pruned;
  }

  /** Fail + escalate a task abandoned in any active state. */
  async markStale(id: string, reason: string): Promise<ResearchTask> {
    const task = await this.transition(id, ["queued", "claimed", "running"], "failed", reason);
    task.error = reason;
    await this.store.update(task);
    return this.escalate(id, "stale task sweep");
  }

  /**
   * Issue #2761 (tracker #2708 A10): fail + escalate a task whose
   * execution was interrupted — the execution that owned it is
   * gone, so no live execution will ever resolve the record. The
   * disposition is the stale sweep's (#615: never auto-rerun —
   * the run may have partially happened, and persistRun may
   * already have published its report, so a human reviews the
   * escalation), and the history note names the interruption:
   * the record's history is the audit trail.
   */
  async markInterrupted(id: string, reason: string): Promise<ResearchTask> {
    const task = await this.transition(id, ["queued", "claimed", "running"], "failed", reason);
    task.error = reason;
    await this.store.update(task);
    return this.escalate(id, "interrupted run recovery; awaiting human review");
  }

  private async load(id: string): Promise<ResearchTask> {
    const task = await this.store.get(id);
    if (!task) throw new Error(`Research task ${id} not found`);
    return task;
  }

  private async transition(
    id: string,
    from: ResearchTaskStatus[],
    to: ResearchTaskStatus,
    note?: string
  ): Promise<ResearchTask> {
    const task = await this.load(id);
    if (!from.includes(task.status)) {
      throw new Error(`Research task ${id} cannot move from ${task.status} to ${to}`);
    }
    const at = this.now();
    task.status = to;
    task.updatedAt = at;
    task.heartbeatAt = at;
    task.history.push(note ? { status: to, at, note } : { status: to, at });
    await this.store.update(task);
    return task;
  }
}

/**
 * Issue #5121 (#5109 Data layer) — Reconcile a `ResearchTask` ledger entry with
 * the single `workflowRuns` / engine job recorder (`research:<runId>`).
 * Ensures the task ledger acts strictly as an execution-status projection over
 * the engine job rather than a silent second run recorder.
 */
export interface ResearchTaskReconciliation {
  engineJobId: string;
  taskId: string;
  userLogin: string;
  trigger: ResearchTask["trigger"];
  engineStatus: "queued" | "running" | "completed" | "failed" | "cancelled";
  reportRunId: string | null;
  executionPath: ResearchExecutionPath | null;
  evaluationVerdict: "pass" | "fail" | null;
  updatedAt: string;
}

export function reconcileResearchTaskWithRunRecord(
  task: ResearchTask,
  engineJobId: string,
): ResearchTaskReconciliation {
  const statusMap: Record<ResearchTaskStatus, ResearchTaskReconciliation["engineStatus"]> = {
    queued: "queued",
    claimed: "running",
    running: "running",
    completed: "completed",
    failed: "failed",
    escalated: "failed",
    cancelled: "cancelled",
  };
  return {
    engineJobId,
    taskId: task.id,
    userLogin: task.userLogin,
    trigger: task.trigger,
    engineStatus: statusMap[task.status],
    reportRunId: task.reportRunId ?? null,
    executionPath: task.path ?? null,
    evaluationVerdict: task.evaluation?.verdict ?? null,
    updatedAt: task.updatedAt,
  };
}
