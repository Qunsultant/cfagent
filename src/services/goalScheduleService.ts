/**
 * Issue #6935 slice 5 — the Worker-side goal service (one implementation).
 *
 * The goal lifecycle (list / add / remove / enable + the builtin-goals
 * read) used to run through the ScheduledAgent DO stub: the route built
 * a gateway stub for the ScheduledAgent namespace and called the
 * agent's methods, which read/wrote D1 themselves. The goals already live
 * in D1 (`unified_schedules`, `kind='goal'` rows); the stub was pure
 * indirection. This module is that lifecycle extracted ONCE from
 * `src/agents/scheduled-agent.ts` — the agent's methods delegate to it
 * where they share logic (load / save / CRUD), and keep only the parts
 * that are theirs: the firing engine (`onCron`, `triggerGoal`), the
 * pending-approval queue, the tick history, and the legacy
 * `removedBuiltinGoals` KV read. The route and the `list_scheduled_goals`
 * MCP tool call this service directly; no route, MCP tool, or service
 * calls the agent for goal CRUD anymore (Mars, 2026-12-02 19:36 EST:
 * "only agent would be calling agents... so fix it").
 *
 * Audit correction (verified at build time — the design record's §1.1
 * named the wrong port): the lifecycle events do NOT go through the
 * IAAA canonical store (`createWiredAuditStore` → `iaaa_audit_events`,
 * #7080) — no `schedule.goal.*` writer through it exists. They go to
 * the `mas_events` port (`auditEventPort(env)` →
 * `D1AuditEventStore.create()`, #6102), the same D1 table the
 * orchestrator's `POST /api/audit/event` funnel lands in, with the
 * event built by the same `buildGoalScheduleAuditEvent` builder. The
 * service writes it directly instead of posting through the
 * Orchestrator stub. Best-effort semantics stay: an audit failure never
 * fails the mutation. One shape change, named plainly: the agent wrote
 * `sessionId` as its DO instance id; the service writes the acting
 * login (the Worker audit convention, cf.
 * `src/server/routes/opsAuditWorkerApi.ts` — `sessionId = userLogin`),
 * so the events appear on the Worker audit list (`GET /api/audit`
 * filters `sessionId === userLogin`); the trigger/missed-fire events
 * keep the old shape until the trigger question (§6.3) is settled.
 *
 * Legacy-KV edge (named, not hidden): the seed rule and the
 * removed-builtin list subtract the legacy pre-cutover
 * `removedBuiltinGoals` KV ids, which live in the ScheduledAgent DO
 * storage and cannot be read from the Worker. The service takes them
 * as an explicit parameter (`legacyRemovedBuiltinGoalIds`); the agent
 * passes its KV list, the route passes none. A pre-cutover-removed
 * built-in can therefore be re-seeded by the Worker path when the
 * store is empty, and can re-appear in the builtin-goals read — the
 * D1 `deleted` tombstone is the live record, and it is what the
 * service subtracts.
 *
 * Agentic-loop rule (fail-closed): creating an `agentic-loop` goal
 * needs the owner-managed loop settings + kill switch, which live
 * behind the Orchestrator stub. The service takes a pre-resolved gate
 * (`agenticLoopGate`); the agent resolves it through its DO call and
 * passes it in. A caller that supplies no gate (the Worker route)
 * gets a 400 naming the agent entry instead of a silent downgrade to
 * deterministic. The goals UI never sends `executionMode`, so no UI
 * behavior changes; chat/MCP creates ride the agent's own methods.
 */
import { createD1UnifiedSchedulePorts } from "../data/createUnifiedSchedulePorts";
import { auditEventPort } from "../data/createAuditEventPorts";
import type {
  ScheduleStore,
  UnifiedScheduleRecord,
} from "../data/unifiedSchedulePorts";
import {
  getBuiltinScheduledGoals,
  isBuiltinScheduledGoalId,
} from "../config/builtinScheduledGoals";
import type { ScheduledGoal } from "../schedule";
import type { AuditEvent, Env } from "../types";
import type { AgentScheduleLoopSettingsResolution } from "./agentScheduleLoopSettings";
import {
  buildGoalScheduleAuditEvent,
  buildScheduleProvenance,
  isSubDailyCron,
  isValidCron,
  provenanceFromPayload,
  type GoalScheduleAuditEvent,
} from "./consolidatedScheduling";
import {
  goalToRecord,
  isUnchangedGoalRecord,
  recordToGoal,
  requireScheduleSource,
} from "./unifiedScheduleManagement";
import { resolvePlatformId } from "../security/attributionEnvelope";
import { resolveIaaaTenant } from "../security/iaaaGithubEndToEnd";

/** The writer identity recorded when a mutation carries no actor. */
const GOAL_SERVICE_AUDIT_SESSION_ID = "goal-schedule-service";

/** The fail-closed refusal for an agentic-loop create with no gate. */
const AGENTIC_LOOP_NO_GATE_MESSAGE =
  "Agentic-loop goals are created through the agent entry: the route cannot read the owner-managed loop settings.";

/** The input shape `ScheduledAgent.addGoal` accepts (verbatim). */
export interface AddGoalInput {
  id: string;
  name: string;
  cron: string;
  operation: string;
  budgetCents: number;
  enabled?: boolean;
  executionMode?: "deterministic" | "agentic-loop";
  timeZone?: string;
  provenance?: unknown;
  /**
   * Issue #4235 — explicit owner opt-in to a sub-daily cadence
   * for this goal. Without it a sub-daily cron is refused (the
   * default is at most once per day); with it the opt-in is
   * recorded on the goal and the tick's per-tick guard applies.
   */
  subDailyOptIn?: boolean;
  /**
   * Issue #3121 S3 (#3312) — the acting principal for the
   * lifecycle audit event, threaded by the entry path (the
   * session login on the route path, the edge-authenticated
   * caller on the A2A path). Validated, never trusted raw: a
   * non-string actor is dropped, never recorded.
   */
  actor?: unknown;
}

export interface GoalScheduleServiceDeps {
  env: Env;
  /**
   * The D1 schedule store. Defaults to
   * `createD1UnifiedSchedulePorts({ d1: env.AGENT_DB })` — which
   * THROWS when AGENT_DB is unbound (fail-closed, #6503); there is
   * no DO fallback, ever.
   */
  store?: ScheduleStore;
  /**
   * Legacy pre-cutover removal ids the caller can still read (the
   * ScheduledAgent's DO `removedBuiltinGoals` KV list). The Worker
   * route passes none; the agent passes its KV list. The D1
   * `deleted` tombstones are always subtracted, with or without
   * this list.
   */
  legacyRemovedBuiltinGoalIds?: string[];
  /**
   * Pre-resolved agentic-loop gate for this caller. `undefined` =
   * the caller cannot read the owner-managed settings (the Worker
   * route): agentic-loop creates fail closed. `null` = resolved,
   * no settings (the agent's resolution failed). The ScheduledAgent
   * passes its DO resolution.
   */
  agenticLoopGate?: AgentScheduleLoopSettingsResolution | null;
}

export interface GoalScheduleService {
  listGoals(): Promise<ScheduledGoal[]>;
  addGoal(goal: AddGoalInput): Promise<ScheduledGoal>;
  removeGoal(id: string, actor?: string | null): Promise<boolean>;
  setGoalEnabled(
    id: string,
    enabled: boolean,
    actor?: string | null,
  ): Promise<boolean>;
  listRemovedBuiltinGoalIds(): Promise<string[]>;
}

/**
 * Issue #6293 — one-time reconciliation of the stale
 * opportunity-hunt cron (user decision 2026-11-23: run it daily).
 * The deployed stored goal still carries the cron it shipped with,
 * "0 *\/6 * * *" (every 6 hours; see src/config/builtinScheduledGoals.ts),
 * while the config says "0 7 * * *" (daily 07:00). The seed only
 * runs on an empty store and never backfills, so the stale value
 * persists indefinitely — and the no-timeZone isDue branch can
 * never fire a step-hour cron, so the goal effectively never runs
 * on schedule.
 *
 * Resets ONLY the known stale value to the config value (the
 * config is the source of truth for the target cron). Any other
 * stored cron — including an owner edit via the goals UI — is
 * left untouched, so this never clobbers an owner edit. Once
 * corrected the stored value equals the config value and this
 * never fires again: a one-time reconciliation, not a blanket
 * overwrite-on-load. Returns true when a goal was corrected; the
 * caller persists the correction through the store the goals were
 * read from.
 */
function reconcileStaleOpportunityHuntCron(goals: ScheduledGoal[]): boolean {
  const stored = goals.find((goal) => goal.id === "opportunity-hunt");
  if (!stored || stored.cron !== "0 */6 * * *") return false;
  const config = getBuiltinScheduledGoals().find(
    (goal) => goal.id === "opportunity-hunt",
  );
  if (!config || stored.cron === config.cron) return false;
  // Issue #6293 — the id alone does not identify the shipped
  // opportunity-hunt goal: a stored goal that reuses the id with a
  // different operation keeps its cron (a fixture running
  // "search.query" must not be rewritten to daily 07:00).
  if (stored.operation !== config.operation) return false;
  stored.cron = config.cron;
  return true;
}

/** The config's built-in goals minus the owner-removed ones: what a seed may plant. */
function seedableBuiltinGoals(
  deletedIds: Set<string>,
  legacyRemovedBuiltinGoalIds: string[],
): ScheduledGoal[] {
  const removed = new Set([...legacyRemovedBuiltinGoalIds, ...deletedIds]);
  return getBuiltinScheduledGoals().filter((goal) => !removed.has(goal.id));
}

/**
 * Issue #3121 Phase 2 (#3124) — single evaluation scan: the one
 * load behind `getGoals`, returning the goals AND the full loaded
 * record list. The records snapshot is what the save step reuses
 * for removal sync and createdAt preservation, so an evaluation
 * that loads then saves costs one store scan instead of two. The
 * snapshot is the FULL loaded list — including rows that do not
 * map to a goal — so the save behaves exactly like the re-list it
 * replaces in the sequential flow.
 */
export async function loadGoalRecordsFromStore(
  store: ScheduleStore,
  legacyRemovedBuiltinGoalIds: string[] = [],
): Promise<{
  goals: ScheduledGoal[];
  records: UnifiedScheduleRecord[];
}> {
  // Issue #6503 — D1 ONLY: the DO `"goals"` KV key is never read and
  // the one-way KV → store import is deleted (NO-COPY: D1 starts
  // empty; user goals are recreatable through the goals UX).
  const stored = await store.listByKind("goal");
  // A `deleted`-state row is a tombstone, not a goal: it never
  // appears in the goals list and never counts toward the seed rule.
  const goals = stored
    .filter((record) => record.state !== "deleted")
    .map((record) => recordToGoal(record))
    .filter((goal): goal is ScheduledGoal => goal !== undefined);
  const records = [...stored];
  if (goals.length === 0) {
    // Seed rule: the built-in goals config, only when no live goal
    // exists — minus goals the owner removed. The removal record is
    // the D1 `deleted` row (written by saveGoals on removal) plus
    // the legacy `#4253` KV list (read-only: pre-cutover removals,
    // whose ids have no D1 row yet) when the caller can supply it.
    // Distinct created_at values (one second apart) preserve the
    // seed order under the store's created_at ordering.
    const deletedIds = new Set(
      stored
        .filter((record) => record.state === "deleted")
        .map((record) => record.id),
    );
    const seedable = seedableBuiltinGoals(deletedIds, legacyRemovedBuiltinGoalIds);
    const baseMs = Date.now();
    const seeded: UnifiedScheduleRecord[] = [];
    for (let i = 0; i < seedable.length; i++) {
      const goal = seedable[i];
      try {
        const record = goalToRecord(goal);
        record.createdAt = new Date(baseMs + i * 1000).toISOString();
        record.updatedAt = record.createdAt;
        await store.save(record);
        seeded.push(record);
      } catch {
        // Seed best-effort; the return below still serves the goals.
      }
    }
    return { goals: [...seedable], records: seeded };
  }
  // Issue #6293 — one-time reconciliation of the stale
  // opportunity-hunt cron (see reconcileStaleOpportunityHuntCron):
  // the corrected record is written back to the store with its
  // createdAt preserved, and the returned snapshot updated so a
  // later saveGoals never re-introduces the stale value.
  if (reconcileStaleOpportunityHuntCron(goals)) {
    const fixed = goals.find((goal) => goal.id === "opportunity-hunt");
    if (fixed) {
      const prev = records.find((record) => record.id === fixed.id);
      const record = goalToRecord(fixed);
      if (prev) {
        record.createdAt = prev.createdAt;
        records[records.indexOf(prev)] = record;
      } else {
        records.push(record);
      }
      record.updatedAt = new Date().toISOString();
      await store.save(record);
    }
  }
  return { goals, records };
}

/**
 * Issue #3121 Phase 2 (#3124) — single evaluation scan: `existing`
 * is the already-loaded record list from `loadGoalRecordsFromStore`
 * (or `onCron`'s preloaded snapshot). When a caller passes it, the
 * save reuses it for removal sync and createdAt preservation
 * instead of re-listing the store — one scan per evaluation. When
 * no snapshot is passed, the save re-lists as before (the fallback
 * for any caller without one). The snapshot must be the FULL loaded
 * list, including rows that do not map to a goal, so a malformed
 * row is still pruned exactly as the re-list pruned it.
 *
 * Issue #4205 — dirty-check saves: the re-save loop below writes
 * only goals whose persisted fields changed since load
 * (`isUnchangedGoalRecord`, ignoring the write stamp). Removal
 * sync and the no-snapshot fallback are unchanged.
 */
export async function saveGoalsToStore(
  store: ScheduleStore,
  goals: ScheduledGoal[],
  existing?: UnifiedScheduleRecord[],
): Promise<void> {
  const nowIso = new Date().toISOString();
  const existingRecords = existing ?? (await store.listByKind("goal"));
  const existingById = new Map(existingRecords.map((record) => [record.id, record]));
  const wanted = new Set(goals.map((goal) => goal.id));
  for (const record of existingRecords) {
    if (wanted.has(record.id)) continue;
    // Issue #6503 — a `deleted` row is a tombstone: never hard-remove
    // it in the sync loop, or the re-seed would resurrect the goal.
    if (record.state === "deleted") continue;
    // Issue #6503 — removing a built-in goal writes a `deleted`
    // tombstone instead of a hard remove, so the seed rule (which
    // subtracts `deleted` ids) never resurrects it. A user goal has
    // no seed to resurrect it, so its row is removed as before.
    if (isBuiltinScheduledGoalId(record.id)) {
      try {
        await store.save({ ...record, state: "deleted", updatedAt: nowIso });
      } catch {
        // A failed tombstone leaves the live row in place; the goal
        // stays visible, so the failure is not silent.
      }
      continue;
    }
    try {
      await store.remove(record.id);
    } catch {
      // A failed remove leaves a stale row the next read still serves;
      // the goal is gone from the wanted set, so it is not re-added.
    }
  }
  for (const goal of goals) {
    const record = goalToRecord(goal);
    // Preserve the stored created_at: re-saving every goal must
    // not reshuffle the list order under created_at ordering.
    const prev = existingById.get(goal.id);
    if (prev) record.createdAt = prev.createdAt;
    // Issue #4205 — dirty-check saves: a goal whose persisted
    // fields are unchanged since load is not re-written. The
    // comparison ignores updatedAt (bumped below on a real
    // write); a goal with no loaded row is always written, and
    // removal sync above is unchanged — only the re-save loop
    // skips. The write stamp is set only when the save happens,
    // so an unchanged goal keeps its stored updatedAt.
    if (prev && isUnchangedGoalRecord(prev, record)) continue;
    record.updatedAt = nowIso;
    try {
      await store.save(record);
      // Issue #4205 — the snapshot is the store's picture, so a
      // write refreshes it: a second save in the same flow (the
      // triggerGoal restore) compares against what the first save
      // wrote, not the pre-flow load. Without this the restore
      // would compare the reset lastRun against the stale
      // pre-stamp snapshot, conclude "unchanged", and skip the
      // write the store actually needs. A failed write leaves
      // the snapshot (and the store) at the old row.
      existingById.set(goal.id, record);
      if (existing) {
        const idx = existing.findIndex((r) => r.id === goal.id);
        if (idx >= 0) existing[idx] = record;
      }
    } catch {
      // A failed store write leaves the goal unsaved; the next
      // read re-lists the store and serves what is actually there.
    }
  }
}

/**
 * Issue #3121 S3 (#3312) — the goal-lifecycle audit sink, Worker-side.
 * Builds the same `schedule.goal.*` event the agent's sink built
 * (`buildGoalScheduleAuditEvent`) and writes it straight to the D1
 * `mas_events` port — no Orchestrator stub in the path. Best-effort:
 * a missing binding or a failed write never fails the mutation it
 * records (the `this.audit` swallow rule).
 */
async function writeGoalLifecycleAudit(
  env: Env,
  event: GoalScheduleAuditEvent,
  goalId: string,
  extra: { operation?: string; enabled?: boolean },
  actor?: string | null,
): Promise<void> {
  if (!goalId) return;
  try {
    const port = await auditEventPort(env);
    if (!port) return;
    const built = buildGoalScheduleAuditEvent({
      event,
      goalId,
      actor: actor ?? undefined,
      ...extra,
    });
    const actingLogin =
      typeof actor === "string" && actor.trim() ? actor : null;
    await port.create({
      id: crypto.randomUUID(),
      sessionId: actingLogin ?? GOAL_SERVICE_AUDIT_SESSION_ID,
      type: built.type,
      agent: built.agent as AuditEvent["agent"],
      payload: built.payload,
      createdAt: new Date().toISOString(),
      platformId: resolvePlatformId(env.PLATFORM_ID),
      tenantId: resolveIaaaTenant(env),
      principalId: actingLogin,
      correlationId: null,
      traceId: null,
    });
  } catch {
    // Best-effort audit: a failed write must never fail the action
    // it records.
  }
}

/**
 * The Worker-side goal service over the D1 schedule store. The agent's
 * goal methods delegate to this same implementation (same store, same
 * validation, same audit) — the logic lives once, here.
 */
export function createGoalScheduleService(
  deps: GoalScheduleServiceDeps,
): GoalScheduleService {
  const store =
    deps.store ??
    createD1UnifiedSchedulePorts({ d1: deps.env.AGENT_DB }).unifiedSchedules;
  const legacyRemovedBuiltinGoalIds = deps.legacyRemovedBuiltinGoalIds ?? [];
  const agenticLoopGate = deps.agenticLoopGate;

  async function listGoals(): Promise<ScheduledGoal[]> {
    return (await loadGoalRecordsFromStore(store, legacyRemovedBuiltinGoalIds))
      .goals;
  }

  async function addGoal(goal: AddGoalInput): Promise<ScheduledGoal> {
    const id = goal.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    if (!id) throw new Error("Goal id is required.");
    if (!goal.name.trim()) throw new Error("Goal name is required.");
    if (!isValidCron(goal.cron.trim())) {
      throw new Error("Cron must be a valid 5-field cron expression (e.g. '0 6 * * *').");
    }
    let timeZone: string | undefined;
    if (goal.timeZone !== undefined && goal.timeZone !== "") {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: goal.timeZone });
        timeZone = goal.timeZone;
      } catch {
        throw new Error(`Invalid timeZone: ${goal.timeZone}`);
      }
    }
    if (!Number.isFinite(goal.budgetCents) || goal.budgetCents <= 0) {
      throw new Error("budgetCents must be a positive number.");
    }
    // Issue #3121 Phase 2 (#3124) — single evaluation scan: the
    // save below reuses this load's snapshot.
    const { goals, records } = await loadGoalRecordsFromStore(
      store,
      legacyRemovedBuiltinGoalIds,
    );
    if (goals.some((g) => g.id === id)) throw new Error(`Goal already exists: ${id}`);
    const { OPERATION_CATALOG } = await import("../orchestrate");
    const known = OPERATION_CATALOG.some((e) => e.operations.includes(goal.operation));
    if (!known) throw new Error(`Unknown operation: ${goal.operation}`);
    // Issue #4235 — granularity first: the default is at most once
    // per day. A sub-daily cron needs the explicit per-schedule
    // opt-in, recorded on the goal below. Checked after the
    // operation check so an unknown operation still reports as such.
    const subDailyOptIn = goal.subDailyOptIn === true;
    if (isSubDailyCron(goal.cron.trim()) && !subDailyOptIn) {
      throw new Error(
        `Sub-daily cron '${goal.cron.trim()}' runs more than once per day: pass subDailyOptIn: true to opt-in explicitly.`,
      );
    }
    // Issue #3121 S1 — creation provenance travels with the goal.
    // Validated, never trusted raw: a malformed stamp is dropped.
    // Issue #6861 slice 1 — one schedule-creation path: the
    // agentic-loop owner read below still takes the caller's stamp
    // only (an unstamped actor is not a recorded owner for a loop);
    // the actor-derived stamp after it covers deterministic creates.
    const provenance = provenanceFromPayload(goal);
    if (goal.executionMode === "agentic-loop") {
      const ownerLogin = provenance?.createdBy;
      if (typeof ownerLogin !== "string" || !ownerLogin.trim()) {
        throw new Error("Agentic-loop schedules require a recorded owner login.");
      }
      // The gate is pre-resolved by the caller (the ScheduledAgent
      // reads the owner-managed settings through its Orchestrator
      // stub). A caller that supplies no gate — the Worker route —
      // fails closed: an agentic-loop goal is created through the
      // agent entry, never silently as deterministic. Null is
      // treated the same way (no caller passes it today: the
      // resolver returns a resolution object, never null).
      if (agenticLoopGate == null) {
        throw new Error(AGENTIC_LOOP_NO_GATE_MESSAGE);
      }
      if (!agenticLoopGate.settings?.enabled) {
        throw new Error(
          agenticLoopGate.settings
            ? "Agentic-loop scheduling is disabled by the owner-managed kill switch."
            : agenticLoopGate.issues.join("; ") ||
                "Agentic-loop scheduling requires valid owner-managed bounds.",
        );
      }
    }
    const actor =
      typeof goal.actor === "string" && goal.actor.trim()
        ? goal.actor
        : undefined;
    // Issue #6861 slice 1 — one schedule-creation path, enforced at
    // the unified creator: a goal is created only with a recorded
    // source. The caller's stamp wins when valid; otherwise the
    // acting principal (actor) is the source — a user stamp naming
    // the login, exactly what the Worker route stamps itself. A
    // goal with neither is refused by requireScheduleSource: a row
    // with no source cannot be created. A seeded built-in goal id
    // resolves through the seeded rule even without a stamp.
    const effectiveProvenance =
      provenance ??
      (actor !== undefined
        ? buildScheduleProvenance({ origin: "user", createdBy: actor.trim() })
        : undefined);
    requireScheduleSource({
      id,
      kind: "goal",
      operation: goal.operation,
      provenance: effectiveProvenance,
    });
    const created: ScheduledGoal = {
      id,
      name: goal.name.trim(),
      cron: goal.cron.trim(),
      operation: goal.operation,
      budgetCents: Math.floor(goal.budgetCents),
      enabled: goal.enabled !== false,
      executionMode: goal.executionMode ?? "deterministic",
      ...(timeZone ? { timeZone } : {}),
      ...(effectiveProvenance ? { provenance: effectiveProvenance } : {}),
      // Issue #4235 — the opt-in is recorded only when it was
      // needed (a sub-daily cron): a daily goal never carries it.
      ...(subDailyOptIn && isSubDailyCron(goal.cron.trim()) ? { subDailyOptIn: true } : {}),
    };
    goals.push(created);
    await saveGoalsToStore(store, goals, records);
    // Issue #3121 S3 (#3312) — the lifecycle event is emitted by
    // the mutation, not the route: every entry path (route, A2A,
    // mesh door) flows through here. Best-effort; a failed audit
    // never fails the add (the goal is already saved).
    await writeGoalLifecycleAudit(
      deps.env,
      "schedule.goal.added",
      created.id,
      { operation: created.operation },
      actor,
    );
    return created;
  }

  async function removeGoal(
    id: string,
    actor?: string | null,
  ): Promise<boolean> {
    // Issue #3121 Phase 2 (#3124) — single evaluation scan: the
    // snapshot is taken before the splice, so the save still finds
    // the removed row and deletes it — one scan, same removal.
    const { goals, records } = await loadGoalRecordsFromStore(
      store,
      legacyRemovedBuiltinGoalIds,
    );
    const idx = goals.findIndex((g: ScheduledGoal) => g.id === id);
    if (idx < 0) return false;
    goals.splice(idx, 1);
    await saveGoalsToStore(store, goals, records);
    // Issue #6503 — removing a built-in goal is a durable owner
    // decision, recorded as a D1 `deleted` tombstone by saveGoals
    // above — the seed rule subtracts `deleted` ids, so the goal never
    // resurrects. The `#4253` KV list is legacy-read-only (pre-cutover
    // removals); nothing writes it anymore. Removing a user goal
    // records nothing.
    // Issue #3121 S3 (#3312) — only an actual removal is a
    // lifecycle event; a miss is a state answer, not an event.
    await writeGoalLifecycleAudit(
      deps.env,
      "schedule.goal.removed",
      id,
      {},
      actor,
    );
    return true;
  }

  async function setGoalEnabled(
    id: string,
    enabled: boolean,
    actor?: string | null,
  ): Promise<boolean> {
    // Issue #3121 Phase 2 (#3124) — single evaluation scan: the
    // save below reuses this load's snapshot.
    const { goals, records } = await loadGoalRecordsFromStore(
      store,
      legacyRemovedBuiltinGoalIds,
    );
    const goal = goals.find((g: ScheduledGoal) => g.id === id);
    if (!goal) return false;
    goal.enabled = enabled;
    await saveGoalsToStore(store, goals, records);
    // Issue #3121 S3 (#3312) — only an actual state change is a
    // lifecycle event; a miss is a state answer, not an event.
    await writeGoalLifecycleAudit(
      deps.env,
      "schedule.goal.enabled",
      id,
      { enabled },
      actor,
    );
    return true;
  }

  async function listRemovedBuiltinGoalIds(): Promise<string[]> {
    // Issue #6503 — the D1 `deleted` rows are the live removal
    // record; the legacy KV list (when the caller supplies it) is
    // pre-cutover removals, read-only.
    const deleted = await store.listByState("deleted");
    const ids = [...legacyRemovedBuiltinGoalIds];
    for (const record of deleted) {
      if (record.kind === "goal" && !ids.includes(record.id)) ids.push(record.id);
    }
    return ids;
  }

  return {
    listGoals,
    addGoal,
    removeGoal,
    setGoalEnabled,
    listRemovedBuiltinGoalIds,
  };
}
