/** supratik schema — opshub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { asc, desc } from "drizzle-orm";
import { foreignKey, index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenants, users } from "../sechub/suprawho";

export const agentSynthesizedSchedules = sqliteTable(
  "agent_synthesized_schedules",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id").notNull(),
    workspaceId: text("workspace_id").notNull(),
    scheduleId: text("schedule_id").notNull(),
    chainId: text("chain_id").notNull(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    kind: text("kind").notNull(),
    cron: text("cron"),
    createdAtMs: integer("created_at_ms").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    provenanceWriter: text("provenance_writer").notNull(),
    provenanceSourceDo: text("provenance_source_do").notNull(),
    provenanceSourceVersion: text("provenance_source_version").notNull(),
  },
  (table) => [
    index("agent_synthesized_schedules_tenant_schedule_idx").on(
      table.tenantId,
      table.scheduleId,
      desc(table.version),
    ),
  ],
);

/**
 * Issue #6503 — the one unified schedule store, now D1-resident.
 * Column names match migration 0092 exactly; the test pins the two
 * together. The table mirrors the DO `unified_schedules` table
 * column-for-column (no rows are copied — D1 starts empty,
 * NO-COPY owner direction 2026-11-25). `definition_json` / `provenance_json` are JSON text;
 * `alarm_id` is the live SDK alarm on the DO alarm plane (alarms
 * are the firing mechanism, not data); `paused_at` is set when a
 * record is paused. `state` carries the port's lifecycle
 * (active / paused / deleted) — the D1 `deleted` state is the
 * tombstone for the consolidation's delete path.
 */
/** Schedule settings (#7894 decision b): D1 unified_schedule_settings, no-copy — starts empty. */
export const unifiedScheduleSettings = sqliteTable("unified_schedule_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const unifiedSchedules = sqliteTable(
  "unified_schedules",
  {
    // #7827 item 5: SupraSet smart-seeding provenance columns lead
    // (migration 20261225235900_supraset_seed_provenance_7827), one table.
    seedHash: text("seed_hash"),
    seedVersion: integer("seed_version"),
    operatorModified: integer("operator_modified").default(0).notNull(),
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    state: text("state").notNull(),
    callback: text("callback"),
    operation: text("operation"),
    definitionJson: text("definition_json").notNull(),
    ownerLogin: text("owner_login"),
    provenanceJson: text("provenance_json"),
    alarmId: text("alarm_id"),
    pausedAt: text("paused_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_unified_schedules_owner_login",
      columns: [table.tenantId, table.ownerLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("unified_schedules_kind_idx").on(table.kind, asc(table.createdAt), asc(table.id)),
    index("unified_schedules_state_idx").on(table.state, asc(table.createdAt), asc(table.id)),
    index("unified_schedules_created_idx").on(asc(table.createdAt), asc(table.id)),
    index("idx_unified_schedules_tenant_id").on(table.tenantId),
    index("idx_unified_schedules_tenant_owner_login").on(table.tenantId, table.ownerLogin),
  ],
);

/**
 * Issue #7481 (#6861) — the D1 home for the agentic-loop settings
 * (`agentScheduleLoopSettings`). One row per owner login holding the
 * stored four-field JSON (`enabled`, `maxTurns`, `maxDurationMs`,
 * `maxModelTokens`) exactly as the DO `mas_settings` key
 * `agent_schedule_loop_settings` held it. A dedicated per-login
 * table — not `mas_settings`, which has no login column: the DO
 * store was per-login-instance, so a shared key would collide
 * across logins. D1 starts empty (NO-COPY): pre-cutover DO rows
 * are not copied; owners re-enter their settings through the
 * `/api/copilot-channels/config` gateway after cutover. There are no
 * code defaults: absent, malformed, or unreadable settings fail
 * closed, exactly as the DO home behaved.
 */
export const agentScheduleLoopSettings = sqliteTable("agent_schedule_loop_settings", {
  login: text("login").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const pausedSchedules = sqliteTable("paused_schedules", {
  id: text("id").primaryKey(),
  callback: text("callback").notNull(),
  payloadJson: text("payload_json"),
  schedType: text("sched_type").notNull(),
  cron: text("cron"),
  intervalSeconds: integer("interval_seconds"),
  time: integer("time"),
  delaySeconds: integer("delay_seconds"),
  pausedAt: text("paused_at").notNull(),
});

export const pendingScheduleApprovals = sqliteTable(
  "pending_schedule_approvals",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    requestedBy: text("requested_by").notNull(),
    agentId: text("agent_id").notNull(),
    requestedAt: text("requested_at").notNull(),
    definitionJson: text("definition_json").notNull(),
    approvalReasonsJson: text("approval_reasons_json").notNull(),
    status: text("status").notNull(),
    decidedBy: text("decided_by"),
    decidedAt: text("decided_at"),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_pending_schedule_approvals_requested_by",
      columns: [table.tenantId, table.requestedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    foreignKey({
      name: "fk_pending_schedule_approvals_decided_by",
      columns: [table.tenantId, table.decidedBy],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_pending_schedule_approvals_tenant_id").on(table.tenantId),
    index("idx_pending_schedule_approvals_tenant_requested_by").on(
      table.tenantId,
      table.requestedBy,
    ),
    index("idx_pending_schedule_approvals_tenant_decided_by").on(table.tenantId, table.decidedBy),
  ],
);

/**
 * Issue #7320 slice 2 — the D1 home of the ScheduledAgent tick
 * history: one row per alarm-tick aggregate (timestamp, goals
 * evaluated, jobs created/skipped, errors). Replaces the DO
 * `tickHistory` KV list (capped 50-entry ScheduleTick[] in
 * ScheduledAgent storage): the cap moves to the read (LIMIT 50),
 * the table is append-only — no DELETE, no sweep in this slice;
 * at the 30-minute default heartbeat cadence that is ~48 rows/day.
 * D1 starts empty (NO-COPY, owner direction): no rows are copied
 * from the DO list.
 */
export const scheduleTickHistory = sqliteTable(
  "schedule_tick_history",
  {
    id: text("id").primaryKey(),
    recordedAt: text("recorded_at").notNull(),
    goalsEvaluated: integer("goals_evaluated").notNull(),
    jobsCreated: integer("jobs_created").notNull(),
    jobsSkipped: integer("jobs_skipped").notNull(),
    errorsJson: text("errors_json").notNull(),
  },
  (table) => [index("idx_schedule_tick_history_recorded_at").on(desc(table.recordedAt))],
);

/**
 * Issue #7424 — the watchdog first-seen map in D1. Was one map in the
 * ScheduledAgent DO storage under SCHEDULE_WATCHDOG_FIRST_SEEN_KEY
 * (goal/schedule id → ISO first-seen stamp); now one row per id.
 * Starts empty (no rows copied from DO storage): a fresh home reads
 * every schedule as first seen now, which fails closed to "unseen"
 * for one sweep — no finding can be attributed until the next sweep
 * stamps it, exactly like a first-seen read failure.
 */
export const scheduleWatchdogFirstSeen = sqliteTable("schedule_watchdog_first_seen", {
  id: text("id").primaryKey(),
  firstSeenAt: text("first_seen_at").notNull(),
});

/**
 * Issue #7424 — the goal-firing markers in D1. Was one key per goal
 * in the ScheduledAgent DO storage (`goalFiring:<goalId>`); now one
 * row per goal. Status "running" blocks a later claim, "completed"
 * never does; a stale "running" marker (older than
 * GOAL_FIRING_STALE_MS) is takeover-eligible. Starts empty (no rows
 * copied from DO storage): a firing in flight across the cutover
 * holds its marker only in the orphaned DO storage, so a second
 * submitter after the cutover would not see it — the in-memory
 * layer on the same isolate still decides same-isolate concurrency,
 * and the window is one firing's remaining run. Reported exactly;
 * see the #7424 PR body cutover note.
 */
export const goalFiringMarkers = sqliteTable("goal_firing_markers", {
  goalId: text("goal_id").primaryKey(),
  runId: text("run_id").notNull(),
  startedMs: integer("started_ms").notNull(),
  triggeredBy: text("triggered_by").notNull(),
  status: text("status").notNull(),
});

/**
 * SupraTik goals (#7853): goal is a job, not a schedule. Separate 3NF
 * store; schedule remains when-only and is referenced for timing.
 * No row copy from unified_schedules kind=goal (#6861): this table
 * starts empty and is seeded from the builtin catalogue at cutover.
 * DDL is externalized: drizzle-kit generate derives migrations.
 */
export const tikGoals = sqliteTable(
  "tik_goals",
  {
    id: text("id").primaryKey(),
    tenantId: text("tenant_id"),
    ownerLogin: text("owner_login"),
    scheduleId: text("schedule_id").references(() => unifiedSchedules.id),
    title: text("title").notNull(),
    objective: text("objective").notNull(),
    operation: text("operation").notNull(),
    budgetCents: integer("budget_cents"),
    executionMode: text("execution_mode").notNull().default("approval_required"),
    subDailyOptIn: integer("sub_daily_opt_in", { mode: "boolean" }).notNull().default(false),
    builtinSeed: integer("builtin_seed", { mode: "boolean" }).notNull().default(false),
    state: text("state").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("tik_goals_owner_idx").on(t.ownerLogin, t.state),
    index("tik_goals_schedule_idx").on(t.scheduleId),
  ],
);

export const tikGoalProvenance = sqliteTable(
  "tik_goal_provenance",
  {
    goalId: text("goal_id")
      .notNull()
      .references(() => tikGoals.id),
    key: text("key").notNull(),
    valueJson: text("value_json").notNull(),
  },
  (t) => [primaryKey({ columns: [t.goalId, t.key] })],
);
