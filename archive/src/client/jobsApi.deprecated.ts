// superseded-by: src/client/jobsApi.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #2964 — Jobs UI API client. Issue #3121 Phase 2 (#3123):
 * THE schedule client module — the goal wrappers moved here from
 * scheduleApi.ts (now deprecated) so every schedule surface reads
 * through one shared set of wrappers, and the run reads converge
 * onto the one merged ledger read (`listAllRuns`). The `x-environment`
 * / `x-user-login` identity headers the panels carry ride as an
 * optional `headers` argument on the wrappers that need them.
 */
import type { JobRunRecord } from "../services/jobRunRecords";
import type { OpportunityHuntResult } from "../services/opportunityHunt";
import type { UnifiedScheduleRecord } from "../data/unifiedSchedulePorts";
import type { ScheduleProvenance } from "../schedule";
import type { ScheduleSource } from "../config/scheduleSourceModes";
import type { PendingScheduleApproval } from "../services/agentScheduleCapability";
import type { ScheduleListFilter } from "../config/scheduleListModes";
// The one transport for the calls that still use `api()` below:
// apiFetch polls the 202 async-job contract (#3309) — a queued
// list/create/detail call answers 202 with a statusUrl and the
// caller gets the completed body, never the receipt. The schedule
// panels relied on that through the old direct fetch (apiFetch as
// fetch); routing the converged wrappers through raw fetch dropped
// it (the 202 receipt came back as the "list" and the panel
// rendered nothing — caught by the #71 transport test).
// Issue #7390 slice 6: the schedule wrappers themselves now go
// through `apiTyped` + `platformApiClient` — no slice-6 handler
// answers 202 (all Response.json default 200; explicit statuses
// only 400/401/403/404/409/500/502/503), so nothing here needs
// the poll. The 202 polling stays for the calls that still use
// `api()`: triggerResearchRun (/api/research/run, slice-2 area,
// 202 polling), controlJobStage, triggerSystemJob. (Rebase onto
// slice 6: slice 5 moved listAllRuns to the typed client — the
// merged ledger read is synchronous, 200 only, no 202 receipt.)
import { apiFetch as fetch } from "./apiFetch";
import { platformApiClient } from "./v2/apiClient";
import { codedMessage, resolveOutcome } from "../outcomes/outcomeAspects";

export type { JobRunRecord };
export type { UnifiedScheduleRecord };

function tikData<T>(value: unknown): T { const v = value as { data?: T }; return (v && typeof v === "object" && "data" in v ? v.data : value) as T; }

async function tikTyped<T>(call: Promise<unknown>): Promise<T> { return tikData<T>(await apiTyped<unknown>(call as never)); }
function normalizeSchedule<T extends Record<string, unknown>>(row: T): T { const prov = (row.provenance ?? {}) as Record<string, unknown>; return { ...prov, ...row, name: (row.name as string) ?? (prov.name as string) ?? (row.operation as string) ?? row.id, description: (row.description as string) ?? (prov.description as string), scheduleType: (row.scheduleType as string) ?? (prov.scheduleType as string) ?? (row.cron ? "cron" : undefined), callback: (row.callback as string) ?? (prov.callback as string) ?? (row.operation as string), payload: row.payload ?? prov.payload, enabled: typeof row.enabled === "boolean" ? row.enabled : row.state ? row.state === "active" : true, source: (row.source as string) ?? (prov.source as string) ?? (prov.kind as string), kind: (row.kind as string) ?? (prov.kind as string), deleteDisabledReason: (row.deleteDisabledReason as string) ?? (prov.deleteDisabledReason as string), deletable: typeof row.deletable === "boolean" ? row.deletable : typeof prov.deletable === "boolean" ? prov.deletable : !((prov.kind as string) === "internal" || (prov.source as string) === "system" || (prov.kind as string) === "goal"), intervalSeconds: row.intervalSeconds ?? prov.intervalSeconds }; }
export interface ScheduleListItem {
  id: string;
  callback: string;
  type?: string;
  cron?: string;
  intervalSeconds?: number;
  time?: number;
  delayInSeconds?: number;
  payload?: unknown;
  paused?: boolean;
  pausedAt?: string;
  nextRun?: number;
  /** Issue #3121 #3310 — the unified kind, and the workflow + stage a stage-schedule names. */
  /** Issue #3121 #4237 — the ticker-push row's feed facts. */
  kind?: string;
  jobId?: string;
  stageId?: string;
  lastPushAt?: string;
  armed?: boolean;
  health?: "healthy" | "idle" | "stale";
  /** Issue #3121 #4239 — the token-renewal row's last ledger run. */
  lastRunAt?: string;
  lastRunOutcome?: string;
  /** Issue #3121 #4240 — the retention row's last pass summary (dispatch detail, verbatim). */
  lastRunDetail?: string;
  /**
   * Issue #5889 — the row's source (kind + job identity + arming
   * origin, derived once on the server) and the record's creation
   * provenance where present. Absent on legacy rows, which read as
   * Unknown / not recorded, never a fabricated source.
   */
  source?: ScheduleSource;
  provenance?: ScheduleProvenance;
}

/** A schedule detail: the raw SDK schedule, or a paused list item. */
export type ScheduleDetail = ScheduleListItem & Record<string, unknown>;

export interface ScheduleSystemInfo {
  id: string;
  name: string;
  owner: string;
  storage: string;
  creation: string;
  execution: string;
}

export interface SystemsResponse {
  systems: ScheduleSystemInfo[];
  cronTriggers: string[];
  /** Issue #3121 Phase 2 (#3123) — worker duties as unified records. */
  workerDuties?: UnifiedScheduleRecord[];
}

/**
 * Issue #159 — a scheduled goal (moved from scheduleApi.ts, #3123).
 */
export interface ScheduledGoal {
  id: string;
  name: string;
  cron: string;
  operation: string;
  budgetCents: number;
  enabled: boolean;
  lastRun?: string;
  timeZone?: string;
  /**
   * Issue #3121 S3 — creation provenance (S1), carried with the
   * goal. Absent on legacy goals whose creation predates stamping
   * ("not recorded", never backfilled).
   */
  provenance?: ScheduleProvenance;
}

export interface CatalogOperation {
  operation: string;
  agent: string;
  blurb: string;
}

export interface ScheduleTick {
  timestamp: string;
  goalsEvaluated: number;
  jobsCreated: number;
  jobsSkipped: number;
  errors: string[];
}

export type PresetGoalResult =
  | { id: string; status: "added" }
  | { id: string; status: "skipped"; reason: string }
  | { id: string; status: "failed"; error: string };

/** The error `api` throws: the message plus the HTTP status and the parsed body, so a caller can classify the outcome structurally (issue #6293 — the hunt panel renders the catalog message for a 408/500 via `asyncJobErrorCode`, never the raw transport text). Same shape as the dataProvidersApi pattern. */
export type ApiFailure = Error & { status?: number; data?: unknown; code?: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || data.ok === false || data.success === false) {
    const err = new Error(data.error || `HTTP ${res.status}`) as ApiFailure;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

/**
 * Issue #7390 (slice 1) — the typed-call twin of `api<T>`: the same
 * throw contract (`ApiFailure` with `status` + parsed body on `!ok`
 * or `ok === false` or `success === false`), but the request goes
 * through `createPlatformApiClient`, so the path, body and response
 * are typed against the generated OpenAPI spec. The two
 * opportunity-hunt calls are the first users; the remaining `api<T>`
 * callers migrate one area slice at a time. No 202 polling here: the
 * typed client does not poll, and the hunt routes answer
 * synchronously (async is refused 501) — a 202 from a migrated route
 * would surface as an `ApiFailure`, never a silent wait.
 *
 * Slice 6 widens the parameter to `data?: unknown` (the slice-3
 * `callTyped` precedent in firstRunApi.ts): the generated response
 * types mark the `ok` / `success` flags optional — the handlers
 * omit them on some paths — while this module's local contracts
 * require them, so the generated data is not assignable to `T`
 * as-is. The path, body, query and path parameters stay fully
 * typed at the `platformApiClient` call site; only the response
 * body is cast to the caller's local type, exactly as `api<T>`
 * already casts its parsed JSON.
 */
export async function apiTyped<T>(
  call: Promise<{ data?: unknown; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await call;
  const body: unknown = response.ok ? (data ?? {}) : error;
  const bodyFailed =
    body !== null &&
    typeof body === "object" &&
    ((body as { ok?: unknown }).ok === false ||
      (body as { success?: unknown }).success === false);
  if (!response.ok || bodyFailed) {
    const message =
      body !== null &&
      typeof body === "object" &&
      typeof (body as { error?: unknown }).error === "string"
        ? (body as { error: string }).error
        : typeof body === "string" && body.trimStart().startsWith("<")
          ? // #7523 — preserve the send() contract (#2624): a non-JSON
            // edge/error-boundary page is named, never a bare status.
            `Request failed (${response.status}) (HTML error page from the edge — see Worker logs)`
          : typeof body === "string" && body.trim() !== ""
            ? `Request failed (${response.status}): ${body.replace(/\s+/g, " ").trim().slice(0, 200)}`
            : `HTTP ${response.status}`;
    const err = new Error(message) as ApiFailure;
    err.status = response.status;
    err.data = body;
    // Issue #7523 — carry the server's stable refusal code (the
    // `send()` contract in dataProvidersApi.ts): callers branch on
    // it (e.g. `auth_required` → the sign-in affordance).
    if (
      body !== null &&
      typeof body === "object" &&
      typeof (body as { code?: unknown }).code === "string"
    ) {
      err.code = (body as { code: string }).code;
    }
    throw err;
  }
  return body as T;
}

/**
 * Issue #7491 — the coded message for a failed call, or `null`
 * when the failure carries no resolvable catalog code. The rule is
 * structural, never textual: a code counts only when the thrown
 * failure carries a response body with a string `code` that
 * resolves in the outcome catalog (the same shape rule as
 * `asyncJobErrorCode` in apiFetch.ts). Callers fall back to their
 * existing message when this returns `null`, so the helper is
 * purely additive — it never changes what a non-coded failure
 * renders.
 */
export function serviceCodedMessage(err: unknown): string | null {
  if (err !== null && typeof err === "object") {
    const data = (err as ApiFailure).data;
    if (data !== null && typeof data === "object") {
      const code = (data as { code?: unknown }).code;
      if (typeof code === "string" && resolveOutcome(code).entry) {
        return codedMessage(code);
      }
    }
  }
  return null;
}

/**
 * Issue #7320 — the service's message for a failed call, or `null`
 * when the call never reached the service. The rule is structural,
 * never textual: a message counts as the service's only when the
 * thrown failure carries a response body with a string `message` or
 * `error` — a transport failure (`Failed to fetch`, a JSON parse
 * error) and a client-composed throw carry no body, so they never
 * reach the page as if the service had said them. Callers render the
 * returned message verbatim and log the raw error to OTEL instead.
 */
export function serviceMessage(err: unknown): string | null {
  if (err !== null && typeof err === "object") {
    const data = (err as ApiFailure).data;
    if (data !== null && typeof data === "object") {
      const message = (data as { message?: unknown }).message;
      if (typeof message === "string" && message.length > 0) return message;
      const error = (data as { error?: unknown }).error;
      if (typeof error === "string" && error.length > 0) return error;
    }
  }
  return null;
}

/**
 * Issue #7320 — the one fixed sentence a panel shows when a call
 * never reached the service (`serviceMessage` returned `null`): a
 * transport notice, not an outcome — the service said nothing, so
 * nothing of the service's is claimed.
 */
export const SERVICE_UNREACHABLE_MESSAGE = "The service could not be reached. Try again.";

/* =================================================================
 * Goals (moved verbatim from scheduleApi.ts, #3123 — the one client
 * module for every schedule surface).
 * ================================================================= */

export async function listGoals() { const data = await tikTyped<unknown>(platformApiClient.GET("/api/v2/tik/api_tik_goal_list")); const goals = Array.isArray(data) ? data : ((data as {goals?: unknown[]})?.goals ?? []); return { ok: true, goals: goals as ScheduledGoal[] }; }

export function getTickHistory(limit = 20) {
  return tikTyped<{ ok: boolean; ticks: ScheduleTick[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_schedule_tick_list", {
      params: { query: { limit: String(limit) } } as never,
    }),
  );
}

export function addGoal(goal: {
  id: string;
  name: string;
  cron: string;
  operation: string;
  budgetCents: number;
  enabled?: boolean;
  timeZone?: string;
}) {
  return tikTyped<{ ok: boolean; goal: ScheduledGoal }>(
    platformApiClient.POST("/api/v2/tik/api_tik_goal_create", {
      headers: { "Content-Type": "application/json" },
      body: { id: goal.id, title: goal.name, objective: goal.operation, cron: goal.cron, timezone: goal.timeZone, budgetCents: goal.budgetCents, enabled: goal.enabled } as never,
    }),
  );
}

export function listOperations() {
  return tikTyped<{ ok: boolean; operations: CatalogOperation[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_schedule_operation_list"),
  );
}

/**
 * Issue #3996 — built-in scheduled goals, the single source of
 * truth for the goals UI dropdown and the seed-all button. The
 * canonical definitions live in the built-in goals config
 * (`config/builtin-scheduled-goals.json`) and are read from this
 * server endpoint at load time — the client carries no second copy
 * of the values. Issue #4253 — the endpoint subtracts goals the
 * owner removed, and reports their ids so the UI can say what was
 * skipped.
 */
export function listBuiltinGoals() {
  return tikTyped<{
    ok: boolean;
    goals: ScheduledGoal[];
    removedBuiltinGoalIds: string[];
  }>(platformApiClient.GET("/api/v2/tik/api_tik_goal_builtin_list"));
}

/**
 * Issue #3996 — posts each built-in goal in order and reports
 * per-goal results. A goal the loaded list already contains is
 * SKIPPED without posting, and one the server reports as already
 * existing is SKIPPED too — the batch never fails wholesale and
 * never duplicates. The goal's own `enabled` value is posted
 * as-is, so the disabled-by-design goals seed as disabled.
 */
export async function addBuiltinGoals(
  goals: ScheduledGoal[],
  existingIds: string[],
): Promise<PresetGoalResult[]> {
  const existing = new Set(existingIds);
  const results: PresetGoalResult[] = [];
  for (const goal of goals) {
    if (existing.has(goal.id)) {
      results.push({ id: goal.id, status: "skipped", reason: "already exists" });
      continue;
    }
    try {
      await addGoal({
        id: goal.id,
        name: goal.name,
        cron: goal.cron,
        operation: goal.operation,
        budgetCents: goal.budgetCents, enabled: goal.enabled,
        ...(goal.timeZone ? { timeZone: goal.timeZone } : {}),
      });
      results.push({ id: goal.id, status: "added" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not add goal.";
      if (message.toLowerCase().includes("already exists")) {
        results.push({ id: goal.id, status: "skipped", reason: message });
      } else {
        results.push({ id: goal.id, status: "failed", error: message });
      }
    }
  }
  return results;
}

/**
 * Issue #1922 — D1 resource goals preset. Values are exactly
 * the activation payloads in
 * docs/architecture/security/todo/measurements/sessionstore-resource-rollup-alert-1819.md
 * (issue #1819): all three carry budgetCents 1, enabled true, and
 * timeZone "UTC" explicitly — the rollup day is a UTC day and an
 * absent timeZone would fall back to America/New_York firing.
 */
export const RESOURCE_GOALS_PRESET: {
  id: string;
  name: string;
  cron: string;
  operation: string;
  budgetCents: number;
  enabled: boolean;
  timeZone: string;
}[] = [
  {
    id: "resource-daily-rollup",
    name: "D1 daily resource rollup",
    cron: "30 1 * * *",
    operation: "resource.rollup_daily",
    budgetCents: 1,
    enabled: true,
    timeZone: "UTC",
  },
  {
    id: "resource-cap-alert",
    name: "D1 70% cap alert",
    cron: "0 * * * *",
    operation: "resource.cap_alert",
    budgetCents: 1,
    enabled: true,
    timeZone: "UTC",
  },
  {
    id: "resource-dashboard-comparison",
    name: "D1 dashboard comparison",
    cron: "0 2 * * *",
    operation: "resource.dashboard_comparison",
    budgetCents: 1,
    enabled: true,
    timeZone: "UTC",
  },
];

/**
 * Posts each preset goal in order and reports per-goal results.
 * A goal the server reports as already existing is SKIPPED, not
 * failed — the batch never fails wholesale and never duplicates.
 */
export async function addResourceGoals(): Promise<PresetGoalResult[]> {
  const results: PresetGoalResult[] = [];
  for (const goal of RESOURCE_GOALS_PRESET) {
    try {
      await addGoal(goal);
      results.push({ id: goal.id, status: "added" });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not add goal.";
      if (message.toLowerCase().includes("already exists")) {
        results.push({ id: goal.id, status: "skipped", reason: message });
      } else {
        results.push({ id: goal.id, status: "failed", error: message });
      }
    }
  }
  return results;
}

export function setGoalEnabled(id: string, enabled: boolean) {
  return tikTyped<{ ok: boolean }>(
    platformApiClient.POST(
      (enabled ? "/api/v2/tik/api_tik_goal_resume" : "/api/v2/tik/api_tik_goal_pause") as never,
      { body: { id }, headers: { "Content-Type": "application/json" } } as never,
    ),
  );
}

export function triggerGoal(id: string) {
  return tikTyped<{ ok: boolean; tick: ScheduleTick }>(
    platformApiClient.POST("/api/v2/tik/api_tik_goal_run_now", { body: { id },
    }),
  );
}

/**
 * Issue #6157 — start the OODA research run from the ledger. Reuses the
 * existing manual gateway (`POST /api/research/run`): one trigger path, and
 * the run lands in this ledger like any other. The response is the run's
 * identity, never a fabricated one.
 */
export async function triggerResearchRun(): Promise<{ runId: string | null }> {
  const data = await api<{ success?: boolean; engineJobId?: string; reportId?: string }>(
    "/api/research/run",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
  );
  return { runId: data.engineJobId ?? data.reportId ?? null };
}

/**
 * Issue 6273 — run the Opportunity Hunt on demand and return the full
 * result (setups per symbol/strategy, scanned/skipped counts, asOf).
 * The synchronous seam (POST /api/opportunity-hunt/run) reuses the hunt
 * as-is; the scheduled goal and its trigger stay the single scheduled
 * path, and this on-demand run writes no ledger row — its result is
 * shown immediately by the caller.
 */
export function runOpportunityHuntNow() {
  return apiTyped<{ ok: boolean } & OpportunityHuntResult>(
    platformApiClient.POST("/api/opportunity-hunt/run", {}),
  );
}

/**
 * Issue 6403 — generate the hunt's downloadable report (PDF) from the
 * panel's current result. The result rides in the body so the PDF
 * renders the exact output the panel shows. Returns the storage key
 * and the download URL; a generation failure throws (the panel shows
 * the error, never a fabricated link).
 */
export function generateOpportunityHuntReport(result: OpportunityHuntResult) {
  return apiTyped<{ ok: boolean; pdfKey: string; generationId: string; reportUrl: string }>(
    platformApiClient.POST("/api/opportunity-hunt/report", {
      headers: { "Content-Type": "application/json" },
      // The generated body type takes mutable series, while the
      // panel's result carries readonly series; the copy keeps the
      // wire bytes identical (the serializer only reads them).
      body: {
        result: {
          ...result,
          seriesBySymbol: Object.fromEntries(
            Object.entries(result.seriesBySymbol).map(([symbol, series]) => [
              symbol,
              [...series],
            ]),
          ),
        },
      },
    }),
  );
}

export function removeGoal(id: string) {
  return tikTyped<{ ok: boolean }>(
    platformApiClient.DELETE("/api/v2/tik/api_tik_goal_delete", { params: { query: { id } } as never,
    }),
  );
}

/* =================================================================
 * The one merged ledger read (issue #3121 Phase 2, #3123).
 * Replaces listGoalRuns + listScheduleRuns: one call, both halves
 * (orchestrator DO-SQLite + ScheduledAgent KV), merged newest-first
 * server-side. `partial` is true when a half failed — the runs that
 * did arrive are still returned, never a bare failure.
 * ================================================================= */

export async function listAllRuns(
  jobId?: string,
  limit = 50,
): Promise<{ runs: JobRunRecord[]; partial: boolean }> {
  // #7390 slice 5: the merged ledger read is synchronous (Worker
  // + D1, 200 only) — no 202 receipt to poll — so it goes through
  // the typed client via apiTyped, the same throw contract as api.
  // Rebase onto slice 6: slice 6 widened apiTyped's call parameter
  // to `data?: unknown` (generated ok/success flags are optional),
  // so T no longer infers from the GET call — the caller's local
  // type is given explicitly, the slice-6 call-site pattern.
  const data = await apiTyped<{ runs: JobRunRecord[]; partial?: boolean }>(
    platformApiClient.GET("/api/ledger/runs", {
      params: { query: { jobId, limit: String(limit) } },
    }),
  );
  return { runs: data.runs || [], partial: data.partial === true };
}

/* =================================================================
 * Systems inventory + orchestrator schedules.
 * ================================================================= */

/** The schedule-systems inventory + Worker cron triggers (read-only). */
export async function listSystems(): Promise<SystemsResponse> {
  return tikTyped<SystemsResponse>(
    platformApiClient.GET("/api/v2/tik/api_tik_system_list"),
  );
}

/** Orchestrator durable schedules (existing list endpoint). */
export async function listSchedules(
  headers?: Record<string, string>,
): Promise<ScheduleListItem[]> {
  const data = await tikTyped<{ schedules?: ScheduleListItem[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_schedule_list", { headers }),
  );
  // #3837: a payload that is not an array (and carries no schedules
  // array) is malformed — the vite SPA fallback answers /api/schedules
  // with index.html (200), the JSON parse fails to {}, and returning
  // that as the "list" crashed SchedulesPanel on `schedules.filter`
  // instead of showing its error state. Throw, so the caller renders
  // its error state. apiTyped casts the parsed JSON; it does not
  // validate the shape (SW-58: the wrapper validates).
  const raw = tikData<unknown>(data); const list = (raw as { schedules?: unknown } | null)?.schedules ?? raw;
  if (!Array.isArray(list)) throw new Error("malformed schedules response");
  return (list as unknown[]).filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null && typeof (row as Record<string, unknown>).id === "string").map((row) => normalizeSchedule(row)) as unknown as ScheduleListItem[];
}

/** Pending approvals for schedules owned by this OrchestratorAgent instance. */
export async function listPendingScheduleApprovals(
  userLogin: string,
): Promise<PendingScheduleApproval[]> {
  const data = await tikTyped<{ approvals?: PendingScheduleApproval[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_approval_list", {
      headers: { "x-user-login": userLogin },
    }),
  );
  return Array.isArray(data) ? data : (data.approvals ?? []);
}

/** Pending goal approvals owned by the current ScheduledAgent instance. */
export async function listPendingGoalScheduleApprovals(): Promise<PendingScheduleApproval[]> {
  const data = await tikTyped<{ approvals?: PendingScheduleApproval[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_approval_list"),
  );
  return Array.isArray(data) ? data : (data.approvals ?? []);
}

export async function decideScheduleApproval(
  id: string,
  decision: "approve" | "reject",
  userLogin: string,
): Promise<void> {
  // The decision selects the literal route — the typed client cannot
  // express a dynamic `/${decision}` path, and the two operations
  // are distinct in the spec.
  const headers = { "x-user-login": userLogin };
  if (decision === "approve") {
    await tikTyped<{ approvalId?: string; status?: string; scheduleId?: string }>(
      platformApiClient.POST("/api/v2/tik/api_tik_approval_approve", { body: { id },
        headers,
      }),
    );
  } else {
    await tikTyped<{ approvalId?: string; status?: string; scheduleId?: string }>(
      platformApiClient.POST("/api/v2/tik/api_tik_approval_reject", { body: { id },
        headers,
      }),
    );
  }
}

export async function decideGoalScheduleApproval(
  id: string,
  decision: "approve" | "reject",
): Promise<void> {
  // The decision selects the literal route — the typed client cannot
  // express a dynamic `/${decision}` path, and the two operations
  // are distinct in the spec.
  if (decision === "approve") {
    await tikTyped<{ ok?: boolean; approval?: PendingScheduleApproval; scheduleId?: string }>(
      platformApiClient.POST("/api/v2/tik/api_tik_approval_approve", { body: { id },
      }),
    );
  } else {
    await tikTyped<{ ok?: boolean; approval?: PendingScheduleApproval; scheduleId?: string }>(
      platformApiClient.POST("/api/v2/tik/api_tik_approval_reject", { body: { id },
      }),
    );
  }
}

/** One schedule's detail (the raw SDK schedule, or a paused list item). */
export async function getSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<ScheduleDetail> {
  const data = tikData<ScheduleDetail>(await tikTyped<unknown>(
    platformApiClient.GET("/api/v2/tik/api_tik_schedule_get", { params: { query: { id } } as never,
      headers,
    }),
  ));
  if (!data || typeof data.id !== "string") {
    // A 200 without a schedule id carries the service's error when
    // it has one (as the old fetch branch surfaced it), else the
    // fixed not-found sentence — never a fabricated id.
    const serviceError = (data as { error?: unknown } | null)?.error;
    throw new Error(
      typeof serviceError === "string" && serviceError
        ? serviceError
        : "Schedule not found.",
    );
  }
  return data;
}

/** The gated creatable-callback allow-list for the create form. */
export async function listScheduleCallbacks(): Promise<string[]> {
  const data = await tikTyped<{ callbacks?: string[] }>(
    platformApiClient.GET("/api/v2/tik/api_tik_callback_list"),
  );
  return data.callbacks ?? [];
}

/**
 * Issue #7320 — a single-row trigger answer: the service-composed
 * outcome (`code` + `message`) rides with the schedule id and the
 * callback the service triggered. The caller toasts `message`
 * verbatim, never `Triggered ${callback}` of its own.
 */
export interface TriggerScheduleResult {
  success: boolean;
  scheduleId: string;
  callback: string;
  code: string;
  message: string;
}

export async function triggerSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<TriggerScheduleResult> {
  return tikTyped<TriggerScheduleResult>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_run_now", { body: { id },
      headers,
    }),
  );
}

export async function pauseSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<void> {
  await tikTyped<{ success?: boolean; schedule?: ScheduleListItem }>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_pause", { body: { id },
      headers,
    }),
  );
}

export async function resumeSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<void> {
  await tikTyped<{ success?: boolean; previousId?: string; schedule?: ScheduleListItem }>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_resume", { body: { id },
      headers,
    }),
  );
}

/** One row's outcome in a bulk pause / resume / run-now summary. */
export interface BulkScheduleRowResult {
  id: string;
  kind: string;
  outcome: "paused" | "already-paused" | "resumed" | "already-active" | "triggered" | "refused";
  reason?: string;
}

/** A bulk pause / resume / run-now summary: counts plus one result per in-scope row. */
export interface BulkScheduleResult {
  verb: "pause" | "resume" | "trigger";
  scope: string;
  total: number;
  applied: number;
  already: number;
  refused: number;
  results: BulkScheduleRowResult[];
  /**
   * Issue #7320 — the service-composed outcome, carried by the API:
   * `code` is the stable outcome class (`bulk.<verb>.complete |
   * partial | none | empty`) and `message` is the one sentence the
   * UI renders verbatim.
   */
  code: string;
  message: string;
}

/**
 * Issue #5878 — one bulk verb over a scope (`all` or one schedule
 * kind): POST /api/schedules/<verb> with `{ scope }`. The server
 * answers 200 with the per-row summary — refusals are rows in the
 * summary, never an HTTP error — so this resolves (never throws)
 * whenever the server answers.
 */
export async function bulkScheduleAction(
  verb: "pause" | "resume" | "trigger",
  scope: ScheduleListFilter,
  headers?: Record<string, string>,
): Promise<BulkScheduleResult> {
  // The verb selects the literal route — the typed client cannot
  // express a dynamic `/${verb}` path, and the three operations are
  // distinct in the spec. `scope` is the shared list-filter
  // vocabulary (src/config/scheduleListModes.ts), which is exactly
  // the spec's bulk-scope enum.
  const body = { verb, scope: scope as unknown as Record<string, unknown> };
  if (verb === "pause") {
    return tikTyped<BulkScheduleResult>(
      platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action", { headers, body }),
    );
  }
  if (verb === "resume") {
    return tikTyped<BulkScheduleResult>(
      platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action", { headers, body }),
    );
  }
  return tikTyped<BulkScheduleResult>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_bulk_action", { headers, body }),
  );
}

/**
 * Issue #5891 — the client checks `cancelled`: a 200 that answers
 * cancelled:false is a failed delete, never a success. The server
 * now refuses those rows with a named error, but a stale or foreign
 * 200 + cancelled:false must still never read as deleted.
 */
export async function deleteSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<{ scheduleId: string; cancelled: boolean }> {
  const res = tikData<{ scheduleId: string; cancelled: boolean }>(await tikTyped<unknown>(
    platformApiClient.DELETE("/api/v2/tik/api_tik_schedule_delete", { params: { query: { id } } as never,
      headers,
    }),
  ));
  if (res && typeof res === "object" && "cancelled" in res && !res.cancelled) {
    throw new Error(`Schedule '${id}' was not deleted.`);
  }
  return res;
}

/**
 * Issue #4362 — drive one stage of one engine run (run / rerun / stop /
 * resume / cancel). The stage is addressed by its stage id (`job:root`),
 * kind (`feed`) or node path; the server refuses an unknown stage by name.
 */
export async function controlJobStage(
  jobId: string,
  stage: string,
  operation: "run" | "rerun" | "stop" | "resume" | "cancel",
  headers?: Record<string, string>,
): Promise<void> {
  await api(
    `/api/jobs/${encodeURIComponent(jobId)}/stages/${encodeURIComponent(stage)}/${operation}`,
    { method: "POST", headers },
  );
}

/** Cancel through the POST /api/v2/tik/api_tik_schedule_cancel endpoint. */
export async function cancelSchedule(
  id: string,
  headers?: Record<string, string>,
): Promise<{ scheduleId: string; cancelled: boolean }> {
  return tikTyped<{ scheduleId: string; cancelled: boolean }>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_cancel", {
      headers: { ...headers, "Content-Type": "application/json" },
      body: { id },
    }),
  );
}

export interface CreateScheduleBody {
  scheduleType: "cron" | "interval";
  callback: string;
  payload: Record<string, unknown>;
  cron?: string;
  intervalSeconds?: number;
}

/** Create through the EXISTING endpoint (gated callbacks only). */
export async function createSchedule(
  body: CreateScheduleBody,
  headers?: Record<string, string>,
): Promise<{ success?: boolean; schedule?: ScheduleListItem; error?: string }> {
  return tikTyped<{ success?: boolean; schedule?: ScheduleListItem; error?: string }>(
    platformApiClient.POST("/api/v2/tik/api_tik_schedule_create", {
      headers: { ...headers, "Content-Type": "application/json" },
      body: { operation: body.callback, cron: body.cron, provenance: { ...body } } as never,
    }),
  );
}

/**
 * Create a stage-schedule (POST /api/v2/tik/api_tik_workflow_stage_create, #3310). No
 * create form exists on the Schedules home (#2329) — creation is API + agent
 * channels. Scope is ENGINE job stages: a legacy shard chain's stages are not
 * engine nodes, so they are refused by the host's registry check rather than
 * shown as schedulable — the gap closes with the chain's cutover onto the
 * workflow host (ADR 0031, #4426, #4471).
 */
export async function createStageSchedule(
  body: { jobId: string; nodePath: string; scheduleType: "cron" | "interval"; cron?: string; intervalSeconds?: number; reason?: string },
  headers?: Record<string, string>,
): Promise<{ success?: boolean; schedule?: ScheduleListItem; error?: string }> {
  return tikTyped<{ success?: boolean; schedule?: ScheduleListItem; error?: string }>(
    platformApiClient.POST("/api/v2/tik/api_tik_workflow_stage_create", {
      headers: { ...headers, "Content-Type": "application/json" },
      body,
    }),
  );
}

/** Update a schedule's timing and/or payload (PUT /api/schedules/:id). */
export async function updateSchedule(
  id: string,
  // Slice 6: the body is the spec's update shape, not an open
  // record — the typed client cannot accept a Record<string,
  // unknown> where the spec declares per-field optionals. The one
  // caller passes exactly this shape (the cadence body).
  body: {
    scheduleType?: "cron" | "interval";
    cron?: string;
    intervalSeconds?: number;
    delayInSeconds?: number;
    date?: string;
    payload?: Record<string, unknown>;
    callback?: string;
    idempotent?: boolean;
    subDailyOptIn?: boolean;
  },
  headers?: Record<string, string>,
): Promise<{
    success?: boolean;
    schedule?: ScheduleDetail;
    error?: string;
    /** Issue #7320 — the service-composed outcome, carried by the API: `code` is `schedule.updated` and `message` is the one sentence the UI toasts verbatim. */
    code?: string;
    message?: string;
  }> {
  return apiTyped<{
    success?: boolean;
    schedule?: ScheduleDetail;
    error?: string;
    code?: string;
    message?: string;
  }>(
    platformApiClient.PUT("/api/v2/tik/api_tik_schedule_update", {
      headers: { ...headers, "Content-Type": "application/json" },
      body: { id, operation: body.callback ?? id, cron: body.cron, subDailyOptIn: body.subDailyOptIn, provenance: { ...body } } as never,
    }),
  );
}

/**
 * Run one system job on demand through its trigger route (e.g.
 * /api/v2/tik/api_tik_schedule_bulk_action-options-analysis). Returns the trigger
 * route's own body — the caller classifies success from
 * `data.success` / `data.error`, as before.
 */
export async function triggerSystemJob(
  route: string,
  body: Record<string, unknown>,
  headers?: Record<string, string>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const res = await tikTyped(platformApiClient.POST("/api/v2/tik/api_tik_system_trigger" as never, { headers: { ...headers, "Content-Type": "application/json" }, body: { route, body } } as never));
  return res && typeof res === "object" && "success" in res ? res : { success: true, data: res };
}
