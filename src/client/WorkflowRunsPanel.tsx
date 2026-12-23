/**
 * Workflow Runs — the operational ledger of every workflow execution
 * the platform recorded: one row per run (a job chain, a standalone
 * job, or an outcome with no job twin), and one expandable detail per
 * run showing what really happened.
 *
 * The page is deliberately a read surface. It fetches
 * `GET /api/workflow-runs` and renders only what the server recorded:
 *  - the trigger and the evidence for it ("Scheduled — recorded by
 *    job-tree"), or "Not recorded" when no store carries one;
 *  - every stage in execution order, its status, timing, the reason a
 *    skipped/held/failed stage ended that way, and whether the stage
 *    came from a job row or a recorded stage transition;
 *  - the normalized inputs/outputs the stage persisted, artifacts, and
 *    per-channel delivery states;
 *  - the run's first coded error, verbatim.
 *  - for a run backed by a canonical row, the Docs RunDetail sections
 *    (request, provenance, lineage, stages, reasons) from the same
 *    /api/runs/details payload the Docs tab renders (issue #2786
 *    losslessness fix) — additive only; every section above stays.
 *
 * Issue #4262 (S2): the Workflow Runs ADDRESS (?tab=workflow-runs) now
 * redirects to the one run ledger with kind=workflow, so there is one run
 * list. This module is no longer mounted as a page; it remains the source of
 * the shared `RunDetail` the ledger renders for a folded run, so the detail
 * (stages, inputs/outputs, artifacts, delivery) has one implementation.
 *
 * Compliance (docs/architecture/UX/ux-architecture.md §20): ui/ primitives only,
 * semantic tokens only, server state is authoritative, and a field the
 * stores do not record renders as absent/not recorded — never invented.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { controlJobStage, triggerGoal, triggerResearchRun } from "./jobsApi";
import { apiFetch } from "./apiFetch";
import { WorkflowJobsPanel } from "./WorkflowJobsPanel";
import { AsyncJobResultViewer } from "./AsyncJobResultViewer";
import { formatRecordBindingLabel } from "./ActiveBindingBadge";
import {
  optionsDetailForStart,
  optionsRunDetailsByStart,
  type OptionsRunDetail,
} from "./runLedgerOptionsRuns";
import type { OptionsRunSummary } from "./scheduledOptionsManager/types";
import { platformApiClientArchived } from "./v2/apiClient";
import { Badge, Button, Card, CardHeader, Disclosure, SmallHeader, EmptyState, Grid, Modal, Notice, PageSection, PageShell, PillGroup, Stack, Table, type TableColumn, TextInput } from "./components/ui";
import type {
  ShardStrategyEvidence,
  WorkflowRun,
  WorkflowRunStage,
  WorkflowRunStatus,
  WorkflowRunTrigger,
} from "../services/workflowRuns";
import type {
  WorkflowLifecycleState,
  WorkflowScheduleMechanism,
} from "../services/workflowLifecycle";
import {
  WORKFLOW_RUN_SORT_DEFAULT,
  nextWorkflowRunSort,
  sortWorkflowRuns,
  type WorkflowRunSort,
  type WorkflowRunSortKey,
} from "./workflowRunSort";
import { isAdBeaconsPaused, setAdBeaconsPaused } from "./adBeacons";
import { RunDetailSections } from "./components/RunDetailsModal";
import type { RunDetail } from "./runDetails";
import {
  isMissingIdLiteral,
  normalizeJobRunRecord,
  type JobRunRecord,
} from "../services/jobRunRecords";

/**
 * A null linkage id is a recorded fact: rendered, never dropped.
 * Issue #3650 — the literal "undefined"/"null" is a missing id
 * stringified upstream, so it reads as missing here too, never as
 * an id. One definition for every layer: `isMissingIdLiteral`.
 * (Moved from the archived ScheduleRunLedgerPanel; this panel is
 * the one ledger, #7523.)
 */
export function ledgerLinkageCell(value: string | null | undefined): string {
  if (typeof value !== "string" || !value.trim() || isMissingIdLiteral(value)) return "—";
  return value;
}

export function ledgerLinkageTitle(value: string | null | undefined): string {
  if (typeof value !== "string" || !value.trim() || isMissingIdLiteral(value)) {
    return "not applicable";
  }
  return value;
}

/** A linkage id is clickable only when it is a real id (#3650). */
function usableLinkageId(value: string | null | undefined): value is string {
  return typeof value === "string" && !!value.trim() && !isMissingIdLiteral(value);
}

/**
 * Merge the two ledger read streams into one newest-first list. Both
 * streams are already newest-first; the merge re-sorts by start time
 * so a goal run and a schedule run interleave correctly.
 */
export function mergeLedgerRuns(
  scheduleRuns: JobRunRecord[],
  goalRuns: JobRunRecord[],
): JobRunRecord[] {
  const merged = [...scheduleRuns, ...goalRuns].map(normalizeJobRunRecord);
  merged.sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
  return merged;
}

/** Apply the home's deep-link filter: a run id is a job id. */
export function filterLedgerRuns(
  runs: JobRunRecord[],
  scheduleId: string | null | undefined,
  runId: string | null | undefined,
): JobRunRecord[] {
  if (runId) return runs.filter((r) => r.jobId === runId);
  if (scheduleId) {
    return runs.filter((r) => r.scheduleId === scheduleId || r.jobId === scheduleId);
  }
  return runs;
}

interface WorkflowRunsResponse {
  count?: number;
  runs?: WorkflowRun[];
  summary?: {
    total: number;
    completed: number;
    partial: number;
    failed: number;
    active: number;
    /** Issue #3021: runs in the scheduled lifecycle state. */
    scheduled?: number;
    byTrigger: Record<WorkflowRunTrigger, number>;
  };
  storeErrors?: Record<string, string>;
  generatedAt?: string;
  error?: string;
  /** Read traces hidden from this window when the toggle hides them. */
  hiddenTraceCount?: number;
  /** Runs matching the server filters, before paging. */
  totalMatched?: number;
  offset?: number;
  limit?: number;
}

type TriggerFilter = "all" | WorkflowRunTrigger;
type StatusFilter = "all" | "completed" | "partial" | "failed" | "active";
type ReportsFilter = "all" | "reports";
// Issue #3021: lifecycle + schedule-type filters are server-side
// (like Reports) so scheduled rows past the fetched window still
// show; the client window filter below mirrors them for
// mock-backed servers that ignore the params.
type LifecycleFilter = "all" | WorkflowLifecycleState;
type ScheduleFilter = "all" | WorkflowScheduleMechanism;

const TRIGGER_LABEL: Record<WorkflowRunTrigger, string> = {
  manual: "Manual",
  scheduled: "Scheduled",
  triggered: "Triggered",
  copilot: "Copilot",
  autopilot: "Autopilot",
  webhook: "Webhook",
  agent: "Agent",
  unknown: "Not recorded",
};

const TRIGGER_TONE: Record<WorkflowRunTrigger, "neutral" | "info" | "purple" | "accent"> = {
  manual: "neutral",
  scheduled: "info",
  triggered: "info",
  copilot: "accent",
  autopilot: "purple",
  webhook: "accent",
  agent: "accent",
  unknown: "neutral",
};

const TRIGGER_OPTIONS: Array<{ id: TriggerFilter; label: string }> = [
  { id: "all", label: "All triggers" },
  { id: "scheduled", label: "Scheduled" },
  { id: "manual", label: "Manual" },
  { id: "triggered", label: "Triggered" },
  { id: "copilot", label: "Copilot" },
  { id: "autopilot", label: "Autopilot" },
  { id: "webhook", label: "Webhook" },
  // Issue #7009: the agent mode was missing from the filter — a
  // run the agent dispatched could display but never be filtered to.
  { id: "agent", label: "Agent" },
  { id: "unknown", label: "Not recorded" },
];

const STATUS_OPTIONS: Array<{ id: StatusFilter; label: string }> = [
  { id: "all", label: "All statuses" },
  { id: "completed", label: "Completed" },
  { id: "partial", label: "Partial" },
  { id: "failed", label: "Failed" },
  { id: "active", label: "In flight" },
];

// Issue #2786 Part 3: the Reports filter is server-side (unlike
// Trigger/Status, which filter the fetched window client-side) —
// selecting it refetches with reports=only so report runs past the
// 50-window still show.
// Issue #7523 — the family filter: feeds are a filter on the one
// ledger, not a page. Server-side (family=) before paging, mirrored
// client-side for mock-backed servers like the other filters.
const FAMILY_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All families" },
  { id: "feed", label: "Feeds" },
  { id: "stock", label: "Stock" },
  { id: "options", label: "Options" },
  { id: "goal", label: "Goal" },
  { id: "discovery", label: "Discovery" },
  { id: "delivery", label: "Delivery" },
  { id: "research", label: "Research" },
  { id: "tool", label: "Tool" },
  { id: "nlq", label: "NLQ" },
  { id: "other", label: "Other" },
];

const REPORTS_OPTIONS: Array<{ id: ReportsFilter; label: string }> = [
  { id: "all", label: "All runs" },
  { id: "reports", label: "Reports only" },
];

const LIFECYCLE_LABEL: Record<WorkflowLifecycleState, string> = {
  scheduled: "Scheduled",
  "in-progress": "In progress",
  done: "Done",
  cancelled: "Cancelled",
};

const LIFECYCLE_OPTIONS: Array<{ id: LifecycleFilter; label: string }> = [
  { id: "all", label: "All lifecycles" },
  { id: "scheduled", label: "Scheduled" },
  { id: "in-progress", label: "In progress" },
  { id: "done", label: "Done" },
  { id: "cancelled", label: "Cancelled" },
];

const SCHEDULE_MECHANISM_LABEL: Record<WorkflowScheduleMechanism, string> = {
  "workflow-binding": "Workflow binding",
  "agent-scheduler": "Agent scheduler",
  "cron-trigger": "Cron trigger",
  queue: "Delayed queue",
  manual: "Manual",
  unknown: "Not recorded",
};

const SCHEDULE_OPTIONS: Array<{ id: ScheduleFilter; label: string }> = [
  { id: "all", label: "All schedule types" },
  { id: "workflow-binding", label: "Workflow binding" },
  { id: "agent-scheduler", label: "Agent scheduler" },
  { id: "cron-trigger", label: "Cron trigger" },
  { id: "queue", label: "Delayed queue" },
  { id: "manual", label: "Manual" },
  { id: "unknown", label: "Not recorded" },
];

// Issue #2786 Part 3: the Docs-tab Source column. A run with
// canonical documents shows the canonical family (a discovery-kind
// row reads "Strategy", exactly as Docs labels it); every other run
// shows its engine family.
const SOURCE_LABEL: Record<string, string> = {
  stock: "Stock",
  options: "Options",
  goal: "Goal",
  strategy: "Strategy",
  discovery: "Strategy",
  delivery: "Delivery",
  feed: "Feed",
  tool: "Tool",
  nlq: "NLQ",
  other: "Other",
};

const STATUS_TONE: Record<WorkflowRunStatus, "success" | "warning" | "danger" | "info" | "neutral"> = {
  completed: "success",
  partial: "warning",
  awaiting: "warning",
  failed: "danger",
  running: "info",
  queued: "info",
  skipped: "neutral",
  unknown: "neutral",
};

const STAGE_TONE: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  completed: "success",
  partial: "warning",
  held: "warning",
  failed: "danger",
  running: "info",
  queued: "info",
  skipped: "neutral",
  unknown: "neutral",
};

function statusLabel(status: WorkflowRunStatus): string {
  if (status === "completed") return "Completed";
  if (status === "partial") return "Partial";
  if (status === "failed") return "Failed";
  if (status === "running") return "Running";
  if (status === "queued") return "Queued";
  if (status === "awaiting") return "Awaiting decision";
  if (status === "skipped") return "Skipped";
  return "Unknown";
}

/**
 * Issue #3784: the run-level status display. "Stuck" is a display
 * derivation on running + flagged (`run.stuck`, derived in
 * src/services/workflowRuns.ts runFromJobs from the stuck-alert
 * claim) — NOT a new WorkflowRunStatus and NOT a lifecycle state,
 * so the recorded status and the STATUS_TONE map stay untouched.
 * A stuck run renders with the warning tone: it needs operator
 * attention, unlike a healthy running run.
 */
function runStatusLabel(run: WorkflowRun): string {
  if (run.stuck === true && run.status === "running") return "Stuck";
  return statusLabel(run.status);
}

function runStatusTone(run: WorkflowRun): "success" | "warning" | "danger" | "info" | "neutral" {
  if (run.stuck === true && run.status === "running") return "warning";
  return STATUS_TONE[run.status];
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  if (minutes < 60) return `${minutes}m ${rest}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const at = Date.parse(iso);
  return Number.isFinite(at) ? new Date(at).toLocaleString() : iso;
}

function formatJson(value: unknown): string {
  if (value === null || value === undefined) return "Not recorded";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function stageStatus(stage: WorkflowRunStage): string {
  return stage.status || "unknown";
}

function runMatchesQuery(run: WorkflowRun, query: string): boolean {
  if (!query) return true;
  const haystack = [
    run.title,
    run.runId,
    run.workflow,
    run.triggerDetail,
    run.error ?? "",
    ...run.stages.flatMap((stage) => [stage.stage, stage.label, stage.reason ?? "", stage.error ?? ""]),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query.toLowerCase());
}

function runMatchesStatus(run: WorkflowRun, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "active") return run.status === "running" || run.status === "queued" || run.status === "awaiting";
  return run.status === filter;
}

/**
 * Sortable column header, Docs-tab pattern (#2786 Part 2, scope c):
 * ghost button, direction indicator, and a stable "Sort by" aria-label
 * (the column's aria-sort carries the direction).
 */
function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  sortKey: WorkflowRunSortKey;
  sort: WorkflowRunSort;
  onSort: (key: WorkflowRunSortKey) => void;
}) {
  const active = sort.key === sortKey;
  const direction = sort.dir === "asc" ? "ascending" : "descending";
  return (
    <Button
      variant="secondary"
      size="sm"
      className={`ui-table-sort${active ? " active" : ""}`}
      onClick={() => onSort(sortKey)}
      title={active ? `Sorted ${direction} — click to reverse` : `Sort by ${label}`}
      aria-label={`Sort by ${label}`}
    >
      <span>{label}</span>
      <span className="ui-table-sort-indicator" aria-hidden="true">
        {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
      </span>
    </Button>
  );
}
/**
 * Issue #2786 Part 3: the run's Docs cells. Canonical documents win
 * (they carry generation statuses and failure reasons); without
 * them, the outcome's artifact urls are the fallback, with no status
 * — a link when the outcome recorded the key, "—" otherwise. Never
 * a link to a key the run did not record.
 */
function documentsForRun(run: WorkflowRun): {
  pdfUrl: string | null;
  pdfStatus: string | null;
  pdfError: string | null;
  xlsxUrl: string | null;
  xlsxStatus: string | null;
  xlsxError: string | null;
  csvUrl: string | null;
  csvStatus: string | null;
  csvError: string | null;
} {
  const docs = run.documents ?? null;
  const artifact = (kind: string) => run.artifacts.find((a) => a.kind === kind)?.url ?? null;
  return {
    pdfUrl: docs?.pdfUrl ?? artifact("pdf") ?? artifact("report"),
    pdfStatus: docs?.pdfStatus ?? null,
    pdfError: docs?.pdfError ?? null,
    xlsxUrl: docs?.xlsxUrl ?? artifact("xlsx"),
    xlsxStatus: docs?.xlsxStatus ?? null,
    xlsxError: docs?.xlsxError ?? null,
    csvUrl: docs?.csvUrl ?? artifact("csv"),
    csvStatus: docs?.csvStatus ?? null,
    csvError: docs?.csvError ?? null,
  };
}

/** Issue #3810: a run produced no documents at all — no canonical
 *  row, no artifact urls. Its document cells render "None" (none
 *  produced), not the bare "—" a missing format renders. */
function noDocumentsProduced(run: WorkflowRun): boolean {
  const d = documentsForRun(run);
  return !d.pdfUrl && !d.xlsxUrl && !d.csvUrl && run.artifacts.length === 0;
}

/** Issue #2786 Part 3: one Docs artifact cell — the Docs tab's
 *  ArtifactLink semantics (link / failed badge with reason / "—").
 *  Issue #3810: when the run produced no documents at all, the
 *  cell renders "None" instead of "—" — none-produced is a fact,
 *  not missing data. */
function DocumentCell({
  url,
  status,
  error,
  kind,
  none,
}: {
  url: string | null;
  status: string | null;
  error: string | null;
  kind: "PDF" | "XLSX" | "CSV";
  none?: boolean;
}) {
  if (!url && status === "failed") {
    // Issue #2088: a recorded leg failure renders as a failure
    // state with its reason, never a bare "—".
    return (
      <span title={error ?? undefined}>
        <Badge size="sm" tone="danger">failed</Badge>
      </span>
    );
  }
  if (!url) {
    return none ? (
      <span className="ui-meta-sm" title="This run produced no documents">
        None
      </span>
    ) : (
      <span className="ui-meta-sm">—</span>
    );
  }
  return (
    <a href={url} download aria-label={`Download the ${kind}`}>
      {kind}
    </a>
  );
}

export function WorkflowRunsPanel() {
  const [runs, setRuns] = useState<WorkflowRun[]>([]);
  const [summary, setSummary] = useState<WorkflowRunsResponse["summary"] | null>(null);
  const [storeErrors, setStoreErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [triggerFilter, setTriggerFilter] = useState<TriggerFilter>(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("trigger");
      return (TRIGGER_OPTIONS.some((o) => o.id === t) ? t : "all") as TriggerFilter;
    } catch { return "all"; }
  });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [reportsFilter, setReportsFilter] = useState<ReportsFilter>(() => {
    try { return new URLSearchParams(window.location.search).get("reports") === "only" ? "reports" : "all"; }
    catch { return "all"; }
  });
  const [lifecycleFilter, setLifecycleFilter] = useState<LifecycleFilter>("all");
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>("all");
  // #7523 — family filter + the folded ledger's deep-link filters
  // (job=<jobId> run history, scheduleId=<id>), and the Jobs view.
  const [familyFilter, setFamilyFilter] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get("family") ?? "all";
    } catch { return "all"; }
  });
  const [jobFilter, setJobFilter] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get("job"); } catch { return null; }
  });
  const [scheduleIdFilter, setScheduleIdFilter] = useState<string | null>(() => {
    try { return new URLSearchParams(window.location.search).get("scheduleId"); } catch { return null; }
  });
  const [view, setView] = useState<"runs" | "jobs">(() => {
    try { return new URLSearchParams(window.location.search).get("view") === "jobs" ? "jobs" : "runs"; }
    catch { return "runs"; }
  });
  const [selectedAsyncJobId, setSelectedAsyncJobId] = useState<string | null>(null);
  const [optionsDetails, setOptionsDetails] = useState<ReadonlyMap<string, OptionsRunDetail>>(new Map());
  const [triggering, setTriggering] = useState<"ooda" | "hunt" | null>(null);
  const [triggerMsg, setTriggerMsg] = useState<string | null>(null);
  // Issue #2777 — deep link by run id: `?tab=workflow-runs&run=<id>`
  // pre-fills the search so a link from another view lands on that run.
  const [query, setQuery] = useState(() => {
    try {
      if (typeof window === "undefined") return "";
      const params = new URLSearchParams(window.location.search);
      // `run` wins (it names one run); `q` carries the catalog's family link.
      return params.get("run") ?? params.get("q") ?? "";
    } catch {
      return "";
    }
  });
  // Search is debounced server-side (300 ms) so typing does not fire
  // a request per keystroke; the client filter below still applies
  // instantly to the loaded window.
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  // #2786 Part 2 (scope d-i): read traces hide by default, but the
  // toggle is visible and shows the hidden count — never silent.
  const [showTraces, setShowTraces] = useState(false);
  const [hiddenTraceCount, setHiddenTraceCount] = useState(0);
  const [totalMatched, setTotalMatched] = useState<number | null>(null);
  const [sort, setSort] = useState<WorkflowRunSort>(WORKFLOW_RUN_SORT_DEFAULT);
  // #2786 Part 2 (scope d-ii): per-browser beacon preference.
  const [beaconsPaused, setBeaconsPaused] = useState(() => isAdBeaconsPaused());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /**
   * Issue #3163: a deep link can name the run to open (`?run=<id>`), which is
   * how the workflow catalog links a stage's last run to its full record.
   * Read once on mount; an id that is not in the loaded page simply leaves
   * the ledger closed rather than opening an empty dialog.
   */
  const [pendingRunId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const id = new URLSearchParams(window.location.search).get("run");
    return id && id.trim() ? id.trim() : null;
  });
  const [loadedAt, setLoadedAt] = useState<string | null>(null);
  // #2786 Part 2 (scope d-iii): session-scoped prune, preview first.
  const [pruneOpen, setPruneOpen] = useState(false);
  const [prunePreview, setPrunePreview] = useState<{
    wouldDelete: number;
    breakdown: Record<string, number>;
    skippedRunning: number;
  } | null>(null);
  const [pruneLoading, setPruneLoading] = useState(false);
  const [pruneError, setPruneError] = useState<string | null>(null);
  const [pruneNotice, setPruneNotice] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadRuns = useCallback(
    async (mode: "replace" | "append", offsetValue: number) => {
      if (mode === "replace") setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        // The query is built as a typed object (not a query string):
        // the spec declares every filter as an optional string, so
        // an absent key is an absent filter, exactly as the
        // URLSearchParams build behaved.
        const query: {
          limit: string;
          offset?: string;
          traces?: string;
          trigger?: string;
          status?: string;
          lifecycle?: string;
          schedule?: string;
          search?: string;
          reports?: string;
          family?: string;
          jobId?: string;
          scheduleId?: string;
        } = { limit: "50" };
        if (offsetValue > 0) query.offset = String(offsetValue);
        if (showTraces) query.traces = "all";
        if (triggerFilter !== "all") query.trigger = triggerFilter;
        if (statusFilter !== "all") query.status = statusFilter;
        if (lifecycleFilter !== "all") query.lifecycle = lifecycleFilter;
        if (scheduleFilter !== "all") query.schedule = scheduleFilter;
        const search = debouncedQuery.trim();
        if (search) query.search = search;
        if (reportsFilter === "reports") query.reports = "only";
        if (familyFilter !== "all") query.family = familyFilter;
        if (jobFilter) query.jobId = jobFilter;
        if (scheduleIdFilter) query.scheduleId = scheduleIdFilter;
        const { data: rawData, error, response } = await platformApiClientArchived("GET", "/api/workflow-runs",
          { params: { query } },
        );
        // The local response shape is the panel's own view of the
        // ledger (its `storeErrors` is Record<string, string> while
        // the spec carries string | string[] values); the request
        // stays fully typed and the body is cast as the old raw-JSON
        // parse was.
        const data = (response.ok ? rawData : null) as unknown as WorkflowRunsResponse | null;
        if (!response.ok) {
          const serviceError = (error as { error?: string } | undefined)?.error;
          throw new Error(
            `Could not load workflow runs (HTTP ${response.status})${serviceError ? `: ${serviceError}` : "."}`,
          );
        }
        const next = Array.isArray(data?.runs) ? data.runs : [];
        if (mode === "replace") {
          setRuns(next);
          setSummary(data?.summary ?? null);
        } else {
          setRuns((prev) => [...prev, ...next]);
        }
        setHiddenTraceCount(typeof data?.hiddenTraceCount === "number" ? data.hiddenTraceCount : 0);
        setTotalMatched(typeof data?.totalMatched === "number" ? data.totalMatched : next.length);
        setStoreErrors(data?.storeErrors ?? {});
        setLoadedAt(data?.generatedAt ?? new Date().toISOString());
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load workflow runs.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [showTraces, triggerFilter, statusFilter, lifecycleFilter, scheduleFilter, debouncedQuery, reportsFilter, familyFilter, jobFilter, scheduleIdFilter],
  );

  // Any filter change refetches from offset 0; the mount load is this
  // same effect's first run.
  useEffect(() => {
    void loadRuns("replace", 0);
  }, [loadRuns]);

  // #7523 (from the folded Schedules ledger, #4332) — the options
  // symbols/setups join by start instant; additive, a failed read
  // leaves the two columns as dashes.
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch("/api/options/latest");
        if (res.ok) {
          const body = (await res.json()) as { runs?: OptionsRunSummary[] };
          setOptionsDetails(optionsRunDetailsByStart(Array.isArray(body.runs) ? body.runs : []));
        }
      } catch { /* additive */ }
    })();
  }, []);

  // #6157/#6293, relocated by #7523 — OODA and Opportunity Hunt run
  // on demand from the one ledger, through the trigger seams that
  // already exist, reporting what the tick actually says.
  const runNow = useCallback(async (which: "ooda" | "hunt") => {
    setTriggering(which);
    setTriggerMsg(null);
    try {
      if (which === "ooda") {
        const started = await triggerResearchRun();
        setTriggerMsg(started.runId ? `OODA run started: ${started.runId}` : "OODA run started.");
      } else {
        const { tick } = await triggerGoal("opportunity-hunt");
        if (tick.jobsCreated > 0) setTriggerMsg("Opportunity Hunt run started.");
        else if (tick.errors.length > 0)
          setTriggerMsg(tick.jobsSkipped > 0 ? `Opportunity Hunt run skipped: ${tick.errors[0]}` : `Opportunity Hunt run failed: ${tick.errors[0]}`);
        else if (tick.goalsEvaluated === 0) setTriggerMsg("Goal not found: opportunity-hunt.");
        else setTriggerMsg("Opportunity Hunt run started.");
      }
      await loadRuns("replace", 0);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      setTriggerMsg(`Could not start the run: ${reason}${reason.endsWith(".") ? "" : "."}`);
    } finally {
      setTriggering(null);
    }
  }, [loadRuns]);

  const loadPrunePreview = useCallback(async () => {
    setPruneLoading(true);
    setPruneError(null);
    setPrunePreview(null);
    try {
      const res = await fetch("/api/maintenance/clear-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table: "mas_async_jobs" }),
      });
      const data = (await res.json().catch(() => null)) as {
        wouldDelete?: number;
        breakdown?: Record<string, number>;
        skippedRunning?: number;
        error?: string;
      } | null;
      if (!res.ok) throw new Error(`Could not preview prune (HTTP ${res.status})${data?.error ? `: ${data.error}` : "."}`);
      setPrunePreview({
        wouldDelete: typeof data?.wouldDelete === "number" ? data.wouldDelete : 0,
        breakdown: data?.breakdown ?? {},
        skippedRunning: typeof data?.skippedRunning === "number" ? data.skippedRunning : 0,
      });
    } catch (cause) {
      setPruneError(cause instanceof Error ? cause.message : "Could not preview prune.");
    } finally {
      setPruneLoading(false);
    }
  }, []);

  const confirmPrune = useCallback(async () => {
    setPruneLoading(true);
    setPruneError(null);
    try {
      const res = await fetch("/api/maintenance/clear-table", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ table: "mas_async_jobs", confirm: true }),
      });
      const data = (await res.json().catch(() => null)) as { deleted?: number; error?: string } | null;
      if (!res.ok) throw new Error(`Could not prune history (HTTP ${res.status})${data?.error ? `: ${data.error}` : "."}`);
      const deleted = typeof data?.deleted === "number" ? data.deleted : 0;
      setPruneNotice(`Deleted ${deleted} history rows. Running rows were never deleted.`);
      setPruneOpen(false);
      setPrunePreview(null);
      void loadRuns("replace", 0);
    } catch (cause) {
      setPruneError(cause instanceof Error ? cause.message : "Could not prune history.");
    } finally {
      setPruneLoading(false);
    }
  }, [loadRuns]);

  // Server filters make deep matches reachable; the client filter
  // over the loaded window is retained for responsiveness and for
  // the existing panel contract (a mock-backed server ignores the
  // params, and the pills still filter what is shown).
  const displayed = useMemo(
    () =>
      sortWorkflowRuns(runs, sort).filter(
        (run) =>
          (triggerFilter === "all" || run.trigger === triggerFilter) &&
          runMatchesStatus(run, statusFilter) &&
          (lifecycleFilter === "all" || run.lifecycle === lifecycleFilter) &&
          (scheduleFilter === "all" || run.schedule?.mechanism === scheduleFilter) &&
          (familyFilter === "all" || run.family === familyFilter) &&
          runMatchesQuery(run, query.trim()),
      ),
    [runs, sort, triggerFilter, statusFilter, lifecycleFilter, scheduleFilter, familyFilter, query],
  );

  const hasMore = totalMatched !== null && runs.length < totalMatched;
  const filtersActive =
    triggerFilter !== "all" ||
    statusFilter !== "all" ||
    lifecycleFilter !== "all" ||
    scheduleFilter !== "all" ||
    reportsFilter !== "all" ||
    familyFilter !== "all" ||
    jobFilter !== null ||
    scheduleIdFilter !== null ||
    query.trim() !== "";

  const selected = useMemo(() => runs.find((run) => run.id === selectedId) ?? null, [runs, selectedId]);
  useEffect(() => {
    if (!pendingRunId) return;
    if (runs.some((run) => run.id === pendingRunId)) setSelectedId(pendingRunId);
  }, [pendingRunId, runs]);

  const columns = [
    {
      key: "started",
      header: <SortHeader label="Started" sortKey="started" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "started" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <div className="ui-stack">
          <span>{formatTimestamp(run.startedAt)}</span>
          <span className="ui-meta-sm">{run.finishedAt ? `Ended ${formatTimestamp(run.finishedAt)}` : "No end recorded"}</span>
          {run.status === "running" && run.lastActivityAt && (
            <span className="ui-meta-sm">
              Last activity {formatTimestamp(run.lastActivityAt)}
              {typeof run.heartbeatAgeMs === "number" ? ` · ${formatDuration(run.heartbeatAgeMs)} ago` : ""}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "workflow",
      header: <SortHeader label="Workflow" sortKey="workflow" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "workflow" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <div className="ui-stack">
          <strong>{run.title}</strong>
          <span className="ui-meta-sm">
            {run.workflow} ·{" "}
            <Button
              variant="secondary"
              size="sm"
              className="ui-mono"
              onClick={() => setSelectedId(run.id)}
              aria-label={`View details for ${run.runId}`}
            >
              {run.runId}
            </Button>
          </span>
        </div>
      ),
    },
    {
      key: "trigger",
      header: <SortHeader label="Trigger" sortKey="trigger" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "trigger" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <div className="ui-stack">
          <Badge tone={TRIGGER_TONE[run.trigger]} size="sm">
            {TRIGGER_LABEL[run.trigger]}
          </Badge>
          <span className="ui-meta-sm">{run.triggerDetail}</span>
        </div>
      ),
    },
    {
      key: "status",
      header: <SortHeader label="Status" sortKey="status" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "status" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <Badge tone={runStatusTone(run)} size="sm" dot>
          {runStatusLabel(run)}
        </Badge>
      ),
    },
    {
      key: "lifecycle",
      header: <SortHeader label="Lifecycle" sortKey="lifecycle" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "lifecycle" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <span className="ui-meta-sm">
          {run.lifecycle ? LIFECYCLE_LABEL[run.lifecycle] : "Not recorded"}
        </span>
      ),
    },
    {
      key: "schedule",
      header: <SortHeader label="Schedule" sortKey="schedule" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "schedule" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => {
        const schedule = run.schedule ?? null;
        if (!schedule) {
          // Issue #3810: a run whose trigger is a non-scheduled
          // origin was never scheduled — "Not scheduled", not
          // "Not recorded". A scheduled / autonomous / unknown
          // trigger with no schedule evidence is data that should
          // exist but doesn't, so it keeps "Not recorded".
          return run.trigger === "manual" || run.trigger === "agent" || run.trigger === "webhook" ? (
            <span className="ui-meta-sm">Not scheduled</span>
          ) : (
            <span className="ui-meta-sm">Not recorded</span>
          );
        }
        // #3813: a schedule object stamped "not-scheduled" renders
        // "Not scheduled" (kept from main; composes with #3810's
        // trigger-based rule above for runs with no schedule object).
        if (schedule.identity === "not-scheduled") {
          return <span className="ui-meta-sm">Not scheduled</span>;
        }
        return (
          <div className="ui-stack">
            <span className="ui-meta-sm">{SCHEDULE_MECHANISM_LABEL[schedule.mechanism]}</span>
            {schedule.identity && <span className="ui-meta-sm">{schedule.identity}</span>}
            {schedule.reason && <span className="ui-meta-sm">{schedule.reason}</span>}
            {schedule.nextFiringAt && (
              <span className="ui-meta-sm">Next: {formatTimestamp(schedule.nextFiringAt)}</span>
            )}
            {typeof schedule.delaySeconds === "number" && (
              <span className="ui-meta-sm">Delay: {schedule.delaySeconds}s</span>
            )}
          </div>
        );
      },
    },
    {
      key: "source",
      header: <SortHeader label="Source" sortKey="source" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "source" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => (
        <span className="ui-meta-sm">
          {run.documents
            ? (SOURCE_LABEL[run.documents.family] ?? run.documents.family)
            : (SOURCE_LABEL[run.family] ?? run.family)}
        </span>
      ),
    },
    {
      key: "pdf",
      header: <SortHeader label="PDF" sortKey="pdf" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "pdf" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => {
        const d = documentsForRun(run);
        return <DocumentCell url={d.pdfUrl} status={d.pdfStatus} error={d.pdfError} kind="PDF" none={noDocumentsProduced(run)} />;
      },
    },
    {
      key: "xlsx",
      header: <SortHeader label="XLSX" sortKey="xlsx" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "xlsx" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => {
        const d = documentsForRun(run);
        return <DocumentCell url={d.xlsxUrl} status={d.xlsxStatus} error={d.xlsxError} kind="XLSX" none={noDocumentsProduced(run)} />;
      },
    },
    {
      key: "csv",
      header: <SortHeader label="CSV" sortKey="csv" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "csv" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => {
        const d = documentsForRun(run);
        return <DocumentCell url={d.csvUrl} status={d.csvStatus} error={d.csvError} kind="CSV" none={noDocumentsProduced(run)} />;
      },
    },
    {
      key: "duration",
      header: <SortHeader label="Duration" sortKey="duration" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "duration" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      align: "right" as const,
      render: (run: WorkflowRun) => <span className="ui-mono">{formatDuration(run.durationMs)}</span>,
    },
    {
      key: "stages",
      header: <SortHeader label="Stages" sortKey="stages" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "stages" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) =>
        run.stageCount === 0 ? (
          <span className="ui-meta-sm">No stages recorded</span>
        ) : (
          <div className="ui-row">
            <span>
              {run.completedStages}/{run.stageCount} completed
            </span>
            {run.failedStages > 0 && (
              <Badge tone="danger" size="xs">
                {run.failedStages} failed
              </Badge>
            )}
          </div>
        ),
    },
    {
      key: "result",
      header: <SortHeader label="Result" sortKey="result" sort={sort} onSort={(key) => setSort(nextWorkflowRunSort(sort, key))} />,
      ariaSort: (sort.key === "result" ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none",
      render: (run: WorkflowRun) => {
        const outputs = (run.outputs ?? {}) as Record<string, any>;
        const outcome = outputs.outcome ?? {};
        const counts =
          typeof outcome.scanned === "number" || typeof outcome.matched === "number"
            ? `${outcome.matched ?? "—"} matched / ${outcome.scanned ?? "—"} scanned`
            : null;
        return (
          <div className="ui-stack">
            {counts && <span>{counts}</span>}
            {run.artifacts.length > 0 && (
              <span className="ui-meta-sm">
                {run.artifacts.length} artifact{run.artifacts.length === 1 ? "" : "s"}
              </span>
            )}
            {run.ledgerSummary && run.ledgerSummary !== run.error && <span className="ui-meta-sm">{run.ledgerSummary}</span>}
            {run.error && <span className="ui-meta-sm">{run.error}</span>}
            {!counts && run.artifacts.length === 0 && !run.error && <span className="ui-meta-sm">—</span>}
          </div>
        );
      },
    },
    {
      // #7523 — the folded Schedules ledger's linkage, losslessly:
      // job (click filters to its history), operation, system,
      // schedule/async/workflow ids (null is a dash, never dropped),
      // broker + masked account.
      key: "linkage",
      header: "Linkage",
      render: (run: WorkflowRun) => (
        <div className="ui-stack">
          {usableLinkageId(run.engineJobId) ? (
            <Button variant="secondary" size="sm" onClick={() => setJobFilter(run.engineJobId ?? null)} title={`Show run history for ${run.engineJobId}`}>
              {run.engineJobId}
            </Button>
          ) : (
            <span className="ui-meta-sm" title={ledgerLinkageTitle(run.engineJobId)}>—</span>
          )}
          {(run.ledgerOperation || run.ledgerSystem) && (
            <span className="ui-meta-sm">{[run.ledgerOperation, run.ledgerSystem].filter(Boolean).join(" · ")}</span>
          )}
          <span className="ui-meta-sm" title={ledgerLinkageTitle(run.scheduleId)}>{`schedule: ${ledgerLinkageCell(run.scheduleId)}`}</span>
          {usableLinkageId(run.asyncJobId) ? (
            <Button variant="secondary" size="sm" onClick={() => setSelectedAsyncJobId(run.asyncJobId ?? null)} title={`Open job detail for ${run.asyncJobId}`}>
              {run.asyncJobId}
            </Button>
          ) : (
            <span className="ui-meta-sm">async: —</span>
          )}
          <span className="ui-meta-sm" title={ledgerLinkageTitle(run.workflowId)}>{`workflow: ${ledgerLinkageCell(run.workflowId)}`}</span>
          {run.brokerId && (
            <span className="ui-meta-sm">
              {`${run.brokerId}${run.mode ? ` · ${run.mode}` : ""}${run.modeSource === "pin" ? " · pin" : ""} · ${formatRecordBindingLabel(run)}`}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "symbols",
      header: "Symbols",
      render: (run: WorkflowRun) => {
        const detail = optionsDetailForStart(optionsDetails, run.startedAt);
        if (!detail) return <span title="No autonomous options record for this instant">—</span>;
        return <span title={detail.symbols.join(", ") || "no symbols recorded"}>{detail.symbols.length > 0 ? detail.symbols.length : "—"}</span>;
      },
    },
    {
      key: "setups",
      header: "Actionable setups",
      render: (run: WorkflowRun) => {
        const detail = optionsDetailForStart(optionsDetails, run.startedAt);
        return <span>{detail ? detail.withTrades ?? "—" : "—"}</span>;
      },
    },
    {
      key: "detail",
      header: "",
      render: (run: WorkflowRun) => (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSelectedId(run.id)}
          aria-haspopup="dialog"
          aria-label={`Details for ${run.title}`}
        >
          Details
        </Button>
      ),
    },
  ];

  const failedSources = Object.entries(storeErrors);

  return (
    <div>
      <PageShell
      title="Workflows"
      scopeNote="Every run the workflow engine recorded — job chains (feed → generate → serve → deliver) and standalone screener, goal, and discovery outcomes. Each run shows its stages, inputs, outputs, failures, artifacts, and how it was triggered. Trade approvals and payments stay in their own ledgers (Approvals, Billing))."
      loading={loading && runs.length === 0}
      loadingLabel="Loading workflow runs"
    >
      {/* #2283 stream 3: the load error used to ride PageShell's error
          prop, which hides ALL children — including the Refresh button
          below. A failed load left no retry on the page. The error now
          renders inline with its own Retry, and Refresh stays visible. */}
      {error && (
        <div className="ui-row">
          <Notice tone="danger">{error}</Notice>
          <Button variant="secondary" size="sm" onClick={() => void loadRuns("replace", 0)} loading={loading} disabled={loading}>
            Retry
          </Button>
        </div>
      )}
      {pruneNotice && (
        <Notice tone="success" density="compact" variant="strip">
          {pruneNotice}
        </Notice>
      )}
      {/* #7523 — one run place: Jobs (every seeded definition, Run +
          controls + uniform status) and Runs (the one ledger) on the
          same page. Feeds are a filter in both. */}
      <PillGroup
        size="sm"
        ariaLabel="Workflows view"
        options={[{ id: "jobs", label: "Jobs" }, { id: "runs", label: "Runs" }]}
        value={view}
        onChange={(id) => setView(id as "runs" | "jobs")}
      />
      {view === "jobs" && (
        <PageSection title="Jobs" description="Every seeded job — run it here, watch it in Runs. Schedules live in SupraTik.">
          <WorkflowJobsPanel onRan={() => void loadRuns("replace", 0)} />
        </PageSection>
      )}
      {view === "runs" && (<>
      <PageSection
        title="Runs"
        description={
          loadedAt
            ? `${runs.length} of ${totalMatched ?? runs.length} matching runs shown · snapshot ${formatTimestamp(loadedAt)}`
            : "Workflow runs"
        }
      >
        <Card className="ui-row">
          <div className="ui-stack">
            <span className="ui-label">Trigger</span>
            <PillGroup options={TRIGGER_OPTIONS} value={triggerFilter} onChange={setTriggerFilter} size="sm" ariaLabel="Filter runs by trigger" />
          </div>
          <div className="ui-stack">
            <span className="ui-label">Status</span>
            <PillGroup options={STATUS_OPTIONS} value={statusFilter} onChange={setStatusFilter} size="sm" ariaLabel="Filter runs by status" />
          </div>
          <div className="ui-stack">
            <span className="ui-label">Lifecycle</span>
            <PillGroup options={LIFECYCLE_OPTIONS} value={lifecycleFilter} onChange={setLifecycleFilter} size="sm" ariaLabel="Filter runs by lifecycle state" />
          </div>
          <div className="ui-stack">
            <span className="ui-label">Schedule</span>
            <PillGroup options={SCHEDULE_OPTIONS} value={scheduleFilter} onChange={setScheduleFilter} size="sm" ariaLabel="Filter runs by schedule type" />
          </div>
          <div className="ui-stack">
            <span className="ui-label">Reports</span>
            <PillGroup options={REPORTS_OPTIONS} value={reportsFilter} onChange={setReportsFilter} size="sm" ariaLabel="Filter runs by report documents" />
          </div>
          <div className="ui-stack">
            <span className="ui-label">Family</span>
            <PillGroup options={FAMILY_OPTIONS} value={familyFilter} onChange={setFamilyFilter} size="sm" ariaLabel="Filter runs by family" />
          </div>
          {(jobFilter || scheduleIdFilter) && (
            <div className="ui-stack">
              <span className="ui-meta">
                Showing runs for <code>{jobFilter ?? scheduleIdFilter}</code>
                {jobFilter ? " (run history for this job)" : ""}
              </span>
              <Button variant="secondary" size="sm" onClick={() => { setJobFilter(null); setScheduleIdFilter(null); }}>
                Clear filter
              </Button>
            </div>
          )}
          <Button variant="secondary" size="sm" onClick={() => void runNow("ooda")} loading={triggering === "ooda"} title="Start an OODA research run now — it appears in this ledger">
            OODA
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void runNow("hunt")} loading={triggering === "hunt"} title="Start an Opportunity Hunt run now — it appears in this ledger">
            Opportunity Hunt
          </Button>
          <div className="ui-stack ui-grow">
            <TextInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search run id, workflow, stage, or error"
              aria-label="Search workflow runs"
              size="sm"
            />
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadRuns("replace", 0)} loading={loading} disabled={loading}>
            ↻ Refresh
          </Button>
          {/* #2786 Part 2 (scope d): the add-ons are visible toolbar
              controls with observable effects, never silent switches. */}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowTraces((value) => !value)}
            title={showTraces ? "Hide standalone GET/HEAD read traces" : "Show standalone GET/HEAD read traces"}
          >
            {showTraces ? "Read traces: shown" : `Read traces: hidden (${hiddenTraceCount})`}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const next = !beaconsPaused;
              setAdBeaconsPaused(next);
              setBeaconsPaused(next);
            }}
            title={
              beaconsPaused
                ? "Resume ad impression and click beacons in this browser"
                : "Pause ad impression and click beacons in this browser (undercounts ad attribution while paused)"
            }
          >
            {beaconsPaused ? "Ad beacons: off" : "Ad beacons: on"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setPruneOpen(true);
              void loadPrunePreview();
            }}
          >
            Prune history
          </Button>
          <div className="ui-stack">
            <span className="ui-meta-sm">
              Pausing ad beacons is per-browser and undercounts ad attribution while paused. Prune is session-scoped;
              running rows are never deleted.
            </span>
          </div>
        </Card>

        {summary && (
          <Grid autoFit minColumnWidth="sm" gap="2">
            {[
              { label: "Runs loaded", value: summary.total },
              { label: "Completed", value: summary.completed },
              { label: "Partial", value: summary.partial },
              { label: "Failed", value: summary.failed },
              { label: "In flight", value: summary.active },
              ...(typeof summary.scheduled === "number"
                ? [{ label: "Scheduled lifecycle", value: summary.scheduled }]
                : []),
              { label: "Scheduled", value: summary.byTrigger.scheduled },
              { label: "Manual", value: summary.byTrigger.manual },
              { label: "Autopilot", value: summary.byTrigger.autopilot },
            ].map((stat) => (
              <Card key={stat.label} padding="sm" className="ui-stack">
                <strong>{stat.value}</strong>
                <span className="ui-meta-sm">{stat.label}</span>
              </Card>
            ))}
          </Grid>
        )}

        {failedSources.length > 0 && (
          <Notice tone="warning" variant="strip" density="compact">
            Some stores could not be read — the rest of the ledger is unaffected:{" "}
            {failedSources.map(([name, message]) => `${name}: ${message}`).join(" · ")}
          </Notice>
        )}

        <Card padding="none" className="ui-clip">
          <Table
            columns={columns}
            rows={displayed}
            rowKey={(run) => run.id}
            caption="Workflow runs"
            containerClassName="ui-scroll-frame"
            empty={
              <EmptyState
                framed
                icon="🧭"
                title={filtersActive ? "No runs match these filters" : "No workflow runs recorded yet"}
                description={
                  filtersActive
                    ? "Clear the trigger, status, reports, or search filters to see the recorded runs."
                    : "Runs appear here as the engine records a screen, options scan, goal run, discovery, or delivery chain — with every stage it executed."
                }
                action={
                  filtersActive ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setTriggerFilter("all");
                        setStatusFilter("all");
                        setLifecycleFilter("all");
                        setScheduleFilter("all");
                        setReportsFilter("all");
                        setFamilyFilter("all");
                        setJobFilter(null);
                        setScheduleIdFilter(null);
                        setQuery("");
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        </Card>

        {hasMore && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadRuns("append", runs.length)}
            loading={loadingMore}
            disabled={loadingMore}
          >
            Load more
          </Button>
        )}
      </PageSection>

      </>)}
      {triggerMsg && (<Notice tone={triggerMsg.startsWith("Could not") ? "danger" : "success"} title="Run trigger">{triggerMsg}</Notice>)}
      {selectedAsyncJobId && (<div><span className="ui-meta">Job detail: <code>{selectedAsyncJobId}</code></span><AsyncJobResultViewer jobId={selectedAsyncJobId} variant="standalone" onClose={() => setSelectedAsyncJobId(null)} /></div>)}
      {pruneOpen && (
        <Modal open onClose={() => setPruneOpen(false)} title="Prune history">
          <p className="ui-meta-sm">
            Session-scoped: only this session&apos;s async-job rows are counted. Running rows are never deleted.
          </p>
          {pruneLoading && !prunePreview && <p>Loading preview…</p>}
          {pruneError && <Notice tone="danger">{pruneError}</Notice>}
          {prunePreview && (
            <div>
              <p>
                {prunePreview.wouldDelete} rows would be deleted.
              </p>
              <p>
                {prunePreview.skippedRunning} running rows will be kept — running rows are never deleted.
              </p>
              {Object.entries(prunePreview.breakdown).length > 0 && (
                <ul>
                  {Object.entries(prunePreview.breakdown).map(([status, count]) => (
                    <li key={status}>
                      {status}: {count}
                    </li>
                  ))}
                </ul>
              )}
              <Button variant="secondary" size="sm" onClick={() => void confirmPrune()} loading={pruneLoading} disabled={pruneLoading}>
                Confirm prune
              </Button>
            </div>
          )}
        </Modal>
      )}

      {selected && (
        <Modal
          open
          onClose={() => setSelectedId(null)}
          title="Workflow run detail"
          size="xl"
        >
          <RunDetail run={selected} onStageAction={() => void loadRuns("replace", 0)} />
        </Modal>
      )}
      </PageShell>
    </div>
  );
}

/**
 * Issue #4262 (S2) — exported so the one run ledger renders the SAME detail
 * for a folded workflow row instead of growing a second implementation.
 */
/** Issue #4422 — one rendered row of the per-symbol evidence table. */
interface EvidenceRow {
  key: string;
  symbol: string;
  verdict: string;
  skipReason: string | null;
  targetPrice: number | null;
  targetSource: string | null;
  targetEmUnits: number | null;
  gateBucket: string | null;
  gateReasons: string[];
  strategyType: string;
  evaluatedCount: number;
  passedCount: number;
  rejectedCount: number;
  rejectionReasons: Array<{ reason: string; count: number }>;
  best: ShardStrategyEvidence["best"];
}

/**
 * Issue #4422 — every shard's recorded evidence, flattened to one row per
 * strategy type. A symbol with no evaluated strategy type (skipped, or a
 * chain that yielded no candidate) still gets one row: its verdict and skip
 * reason ARE its evidence, and dropping the row would hide the answer to
 * "why was no data retrieved?".
 */
function symbolEvidenceRows(run: WorkflowRun): EvidenceRow[] {
  const rows: EvidenceRow[] = [];
  for (const stage of run.stages) {
    const evidence = stage.symbolEvidence;
    if (!evidence) continue;
    const base = {
      symbol: evidence.symbol,
      verdict: evidence.verdict,
      skipReason: evidence.skipReason,
      targetPrice: evidence.targetPrice,
      targetSource: evidence.targetSource,
      targetEmUnits: evidence.targetEmUnits,
      gateBucket: evidence.gateBucket,
      gateReasons: evidence.gateReasons,
    };
    if (evidence.strategies.length === 0) {
      rows.push({
        ...base,
        key: `${stage.key}:symbol`,
        strategyType: "",
        evaluatedCount: 0,
        passedCount: 0,
        rejectedCount: 0,
        rejectionReasons: [],
        best: null,
      });
      continue;
    }
    evidence.strategies.forEach((strategy, index) => {
      rows.push({ ...base, ...strategy, key: `${stage.key}:${strategy.strategyType}:${index}` });
    });
  }
  return rows;
}

export function RunDetail({
  run,
  onStageAction,
}: {
  run: WorkflowRun;
  /** Issue #4362 — refetch the list after a stage control action. */
  onStageAction?: () => void;
}) {
  const [stageActionBusy, setStageActionBusy] = useState<string | null>(null);
  const [stageActionError, setStageActionError] = useState<string | null>(null);
  // Issue #4416: one action retries every failed shard of a chain. The run id
  // IS the chain id for a job-chain run, so no extra lookup is needed.
  const [chainRetryBusy, setChainRetryBusy] = useState(false);
  const [chainRetryMessage, setChainRetryMessage] = useState<string | null>(null);
  // Issue #5242: a single async-job run (one stage standing for the run's
  // own job id — e.g. an orphaned MCP tool run) retries through the
  // single-job endpoint, never the chain retry, which would retry zero
  // shard rows for it. The two buttons are mutually exclusive.
  const isSingleJobRun =
    run.source === "job-chain" && run.stages.length === 1 && run.stages[0]?.jobId === run.id;
  const canRetryChain = run.source === "job-chain" && run.status === "failed" && !isSingleJobRun;
  const retryChain = async () => {
    setChainRetryMessage(null);
    setChainRetryBusy(true);
    try {
      const res = await fetch(`/api/job-chains/${encodeURIComponent(run.id)}/retry`, { method: "POST" });
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        retried?: unknown[];
        untouched?: number;
      };
      if (!res.ok || payload.success === false) {
        throw new Error(payload.error ?? `Chain retry failed (${res.status})`);
      }
      const retried = Array.isArray(payload.retried) ? payload.retried.length : 0;
      setChainRetryMessage(
        `Retried ${retried} failed shard${retried === 1 ? "" : "s"}; ${payload.untouched ?? 0} already finished.`,
      );
      onStageAction?.();
    } catch (err) {
      setChainRetryMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setChainRetryBusy(false);
    }
  };
  // Issue #5242: explicit operator retry for a failed single job through
  // the existing single-job endpoint (`POST /api/jobs/<jobId>/retry` →
  // `retryAsyncJob`, which refuses duplicates and consumed-payment
  // retries per #3907). Auto re-arm stays withheld for side-effecting
  // tools — this re-executes only when the operator taps it.
  const [jobRetryBusy, setJobRetryBusy] = useState(false);
  const [jobRetryMessage, setJobRetryMessage] = useState<string | null>(null);
  const canRetryJob = isSingleJobRun && run.status === "failed";
  // Issue #4467 — replay a past engine run: a NEW run of that run's
  // recorded definition version. Offered only where the row names both
  // ids the route needs, and never for a run still in flight.
  const [replayBusy, setReplayBusy] = useState(false);
  const [replayMessage, setReplayMessage] = useState<string | null>(null);
  const canReplayRun =
    run.source === "job-outcome" &&
    Boolean(run.engineJobId) &&
    Boolean(run.workflowId) &&
    run.status !== "running";
  const replayRun = async () => {
    setReplayMessage(null);
    setReplayBusy(true);
    try {
      const res = await fetch(
        `/api/jobs/${encodeURIComponent(run.engineJobId!)}/runs/${encodeURIComponent(run.workflowId!)}/replay`,
        { method: "POST" },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        runId?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error ?? `Replay failed (${res.status})`);
      }
      setReplayMessage(payload.runId ? `Replayed as run ${payload.runId}.` : "Replayed as a new run.");
      onStageAction?.();
    } catch (err) {
      setReplayMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setReplayBusy(false);
    }
  };
  const retryJob = async () => {
    setJobRetryMessage(null);
    setJobRetryBusy(true);
    try {
      const res = await fetch(
        `/api/jobs/${encodeURIComponent(run.id)}/retry`,
        { method: "POST" },
      );
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        error?: string;
        jobId?: string;
      };
      if (!res.ok || payload.success === false) {
        throw new Error(payload.error ?? `Job retry failed (${res.status})`);
      }
      setJobRetryMessage(payload.jobId ? `Retried as job ${payload.jobId}.` : "Retried as a new job.");
      onStageAction?.();
    } catch (err) {
      setJobRetryMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setJobRetryBusy(false);
    }
  };
  const runStageAction = async (
    stage: WorkflowRunStage,
    // Issue #5837 — cancel joins the engine's stage operations (cancelStage).
    operation: "rerun" | "stop" | "resume" | "cancel",
  ) => {
    if (!stage.engineJobId) return;
    setStageActionError(null);
    setStageActionBusy(`${stage.key}:${operation}`);
    try {
      await controlJobStage(stage.engineJobId, stage.key, operation);
      onStageAction?.();
    } catch (err) {
      setStageActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setStageActionBusy(null);
    }
  };
  // Issue #2786 Part 3: when canonical documents exist they are the
  // authoritative doc links — the outcome's doc-kind artifacts are
  // the same files, so they are hidden here and the modal never
  // links the same document twice.
  const visibleArtifacts = run.documents
    ? run.artifacts.filter(
        (a) => a.kind !== "report" && a.kind !== "pdf" && a.kind !== "xlsx" && a.kind !== "csv",
      )
    : run.artifacts;
  // Issue #2786 losslessness fix: a run backed by a canonical row
  // carries the Docs RunDetail sections (request, provenance,
  // lineage, stages, reasons) from the same /api/runs/details payload
  // the Docs tab renders — fetched by canonical row id, so a run
  // whose runId is an asyncJobId twin resolves too. Runs without
  // canonical documents keep exactly today's detail: no fetch, no
  // section, nothing removed.
  const docsReportId = run.documents?.reportId ?? null;
  const [docsDetail, setDocsDetail] = useState<RunDetail | null>(null);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  useEffect(() => {
    if (!docsReportId) return;
    let cancelled = false;
    setDocsLoading(true);
    setDocsError(null);
    fetch(`/api/runs/details?id=${encodeURIComponent(docsReportId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`Docs run details unavailable (${res.status})`);
        const payload = (await res.json()) as { detail?: RunDetail | null };
        if (!cancelled) setDocsDetail(payload.detail ?? null);
      })
      .catch((err) => {
        if (!cancelled) setDocsError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [docsReportId]);
  // Issue #4420 — ONE stage table for the run and for each shard's inner
  // engine run. The columns are built here so the inner tables below reuse
  // the same rendering instead of drifting from it; only the run's own table
  // offers stage actions (an inner run has no controllable engine job).
  const stageColumns = (withActions: boolean): TableColumn<WorkflowRunStage>[] => {
    const columns: TableColumn<WorkflowRunStage>[] = [
      {
        key: "order",
        header: "#",
        align: "right" as const,
        render: (stage: WorkflowRunStage) => <span className="ui-mono">{stage.order}</span>,
      },
      {
        key: "stage",
        header: "Stage",
        render: (stage: WorkflowRunStage) => (
          <div className="ui-stack">
            <strong>{stage.label}</strong>
            <span className="ui-meta-sm">
              {stage.stage}
              {stage.capability ? ` · ${stage.capability}` : ""}
              {stage.channel ? ` · ${stage.channel}` : ""}
            </span>
          </div>
        ),
      },
      {
        key: "status",
        header: "Status",
        render: (stage: WorkflowRunStage) => (
          <Badge tone={STAGE_TONE[stageStatus(stage)] ?? "neutral"} size="sm">
            {stageStatus(stage)}
          </Badge>
        ),
      },
      {
        // Issue #4421 — the durable job id, and whether this row is a
        // retry linked to the row it repeated. Rendered with no
        // className on purpose: the UX ratchet counts bespoke class
        // token occurrences and must not rise (#3991).
        key: "job",
        header: "Job",
        render: (stage: WorkflowRunStage) => (
          <div>
            {stage.jobId ? (
              <span title={stage.jobId}>{stage.jobId}</span>
            ) : (
              <span>—</span>
            )}
            {stage.retryOf ? (
              <span title={`A retry of job ${stage.retryOf}`}>
                {" "}
                Retry of <a href={`#stage-${stage.retryOf}`}>{stage.retryOf}</a>
              </span>
            ) : null}
          </div>
        ),
      },
      {
        key: "recorded",
        header: "Recorded",
        render: (stage: WorkflowRunStage) => (
          <span className="ui-meta-sm">
            {stage.recordedBy === "job"
              ? stage.jobKind
                ? `${stage.jobKind} job`
                : "Job"
              : stage.recordedBy === "engine-checkpoint"
                ? "Engine stage"
                : "Stage record"}
          </span>
        ),
      },
      {
        key: "timing",
        header: "Started / duration",
        render: (stage: WorkflowRunStage) => (
          <div className="ui-stack">
            <span>{formatTimestamp(stage.startedAt)}</span>
            <span className="ui-meta-sm">{formatDuration(stage.durationMs)}</span>
          </div>
        ),
      },
      {
        // Issue #6377 — the checkpoint entry the stage was projected from:
        // collapsed per stage, expandable to the units the engine recorded
        // (status, attempts, result reference, resume position). A stage
        // with no entry renders none — a checkpoint is never invented.
        key: "checkpoint",
        header: "Checkpoint",
        render: (stage: WorkflowRunStage) =>
          stage.checkpoint ? (
            <Disclosure
              summary={
                <span className="ui-meta-sm">
                  {`${stage.checkpoint.units.length} unit${stage.checkpoint.units.length === 1 ? "" : "s"}`}
                  {stage.checkpoint.runId ? ` · ${stage.checkpoint.runId}` : " · run id not recorded"}
                  {stage.checkpoint.stageId ? ` · ${stage.checkpoint.stageId}` : ""}
                  {stage.checkpoint.kind ? ` · ${stage.checkpoint.kind}` : ""}
                </span>
              }
            >
              <div className="ui-stack ui-mt-1">
                {stage.checkpoint.units.map((unit) => (
                  <span key={unit.unitId} className="ui-meta-sm">
                    {[
                      unit.unitId,
                      unit.status,
                      `attempt ${unit.attempt}`,
                      unit.startedAt ? `started ${unit.startedAt}` : null,
                      unit.endedAt ? `ended ${unit.endedAt}` : null,
                      unit.resultRef ? `result ${unit.resultRef}` : null,
                      // Issue #6760 — the unit's recorded work (#6763):
                      // hand-off refs, counts, minted refs, coded error.
                      unit.inputRef ? `input ${unit.inputRef}` : null,
                      unit.outputRef ? `output ${unit.outputRef}` : null,
                      unit.counts
                        ? `counts ${Object.entries(unit.counts)
                            .map(([key, value]) => `${key} ${value}`)
                            .join(", ")}`
                        : null,
                      unit.refs?.captureIds?.length ? `captures ${unit.refs.captureIds.join(", ")}` : null,
                      unit.refs?.artifactIds?.length ? `artifacts ${unit.refs.artifactIds.join(", ")}` : null,
                      unit.refs?.reportId ? `report ${unit.refs.reportId}` : null,
                      unit.refs?.bodyR2Key ? `body ${unit.refs.bodyR2Key}` : null,
                      unit.refs?.formatKeys
                        ? Object.entries(unit.refs.formatKeys)
                            .map(([format, key]) => `${format} ${key}`)
                            .join(", ")
                        : null,
                      unit.progress
                        ? `resume at step ${unit.progress.stepIndex + 1}, item ${unit.progress.itemIndex + 1}`
                        : null,
                      unit.errorCode ? unit.errorCode : null,
                      unit.error ? unit.error : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                ))}
              </div>
            </Disclosure>
          ) : (
            <span className="ui-meta-sm">—</span>
          ),
      },
      {
        key: "actions",
        header: "Actions",
        render: (stage: WorkflowRunStage) =>
          stage.engineJobId ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                loading={stageActionBusy === `${stage.key}:rerun`}
                onClick={() => void runStageAction(stage, "rerun")}
                title="Re-run this stage from its recorded input"
              >
                Re-run
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={stageActionBusy === `${stage.key}:stop`}
                onClick={() => void runStageAction(stage, "stop")}
                title="Stop this stage; the run pauses here and can resume"
              >
                Stop
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={stageActionBusy === `${stage.key}:resume`}
                onClick={() => void runStageAction(stage, "resume")}
                title="Resume this stage from its checkpoint"
              >
                Resume
              </Button>
              <Button
                variant="secondary"
                tone="subtle"
                size="sm"
                loading={stageActionBusy === `${stage.key}:cancel`}
                onClick={() => void runStageAction(stage, "cancel")}
                title="Cancel this stage — terminal; downstream stages do not run"
              >
                Cancel
              </Button>
            </>
          ) : null,
      },
      {
        key: "what",
        header: "What happened",
        render: (stage: WorkflowRunStage) => (
          <div className="ui-stack">
            <span>{stage.detail || "No description recorded"}</span>
            {/* Issue #4418: the pre-reap last activity rides the existing muted
        line (no new bespoke class — the UX ratchet counts them). */}
    {(stage.reason || stage.lastActivityAt || (stage.attempts?.length ?? 0) > 0) && (
      <span className="ui-meta-sm">
        {[
          stage.reason ? `Reason: ${stage.reason}` : null,
          stage.lastActivityAt ? `Last activity ${stage.lastActivityAt}` : null,
          stage.attempts?.length
            ? `Attempts ${stage.attempts.length}: ${stage.attempts
                .map((attempt) => `#${attempt.attempt} ${attempt.error}`)
                .join(" · ")}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
    )}
            {stage.error && (
              <span className="ui-danger ui-meta-sm">{stage.error}</span>
            )}
          </div>
        ),
      },
    ];
    return withActions ? columns : columns.filter((column) => column.key !== "actions");
  };
  return (
    <div className="ui-stack">
      <CardHeader
        title={run.title}
        subtitle={
          <span className="ui-row">
            <span>{run.workflow}</span>
            <span className="ui-mono">{run.runId}</span>
            <span className="ui-meta-sm">{run.source === "job-chain" ? "Job tree" : run.source === "report" ? (run.stages.some((stage) => stage.checkpoint) ? "Unified run record" : "Report record only") : run.stageCount > 0 ? "Unified run record" : "Outcome record only"}</span>
          </span>
        }
        meta={
          <span className="ui-row">
            {canRetryJob && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void retryJob()}
                loading={jobRetryBusy}
                disabled={jobRetryBusy}
              >
                Retry job
              </Button>
            )}
            {canRetryChain && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void retryChain()}
                loading={chainRetryBusy}
                disabled={chainRetryBusy}
              >
                Retry failed shards
              </Button>
            )}
            {canReplayRun && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void replayRun()}
                loading={replayBusy}
                disabled={replayBusy}
              >
                Replay
              </Button>
            )}
            <Badge tone={TRIGGER_TONE[run.trigger]} size="sm">
              {TRIGGER_LABEL[run.trigger]}
            </Badge>
            <Badge tone={runStatusTone(run)} size="sm" dot>
              {runStatusLabel(run)}
            </Badge>
          </span>
        }
      />

      {run.error && (
        <Notice tone="danger" density="compact" variant="strip" title="Recorded failure">
          {run.error}
        </Notice>
      )}

      {run.stranded && (
        <Notice tone="warning" density="compact" variant="strip" title="Stranded chain">
          Every feed shard failed and no downstream stage was planned. The chain will not advance on its own — retry the failed
          shards.
        </Notice>
      )}

      {chainRetryMessage && (
        <Notice tone="info" density="compact" variant="strip" title="Chain retry">
          {chainRetryMessage}
        </Notice>
      )}

      {jobRetryMessage && (
        <Notice tone="info" density="compact" variant="strip" title="Job retry">
          {jobRetryMessage}
        </Notice>
      )}

      {replayMessage && (
        <Notice tone="info" density="compact" variant="strip" title="Replay">
          {replayMessage}
        </Notice>
      )}

      {/* Issue #3039: what the contract recorded about fan-out and resume —
          absent renders nothing, never an invented "no cap" claim. */}
      {run.fanoutCapReason && (
        <Notice tone="info" density="compact" variant="strip" title="Fan-out capped">
          {run.fanoutCapReason}
        </Notice>
      )}
      {(run.resumedSkippedUnits ?? []).length > 0 && (
        <Notice tone="neutral" density="compact" variant="strip" title="Resumed run">
          Skipped {run.resumedSkippedUnits.length} unit(s) already recorded as complete:{" "}
          {(run.resumedSkippedUnits ?? []).join(", ")}
        </Notice>
      )}

      <Grid as="dl" autoFit minColumnWidth="sm" gap="2">
        <div className="ui-stack">
          <dt className="ui-label">Trigger</dt>
          <dd className="ui-m-0">{run.triggerDetail}</dd>
        </div>
        <div className="ui-stack">
          <dt className="ui-label">Triggered by</dt>
          <dd className="ui-m-0">{run.triggeredBy || "Not recorded"}</dd>
        </div>
        <div className="ui-stack">
          <dt className="ui-label">Started</dt>
          <dd className="ui-m-0">{formatTimestamp(run.startedAt)}</dd>
        </div>
        <div className="ui-stack">
          <dt className="ui-label">Finished</dt>
          <dd className="ui-m-0">{formatTimestamp(run.finishedAt)}</dd>
        </div>
        <div className="ui-stack">
          <dt className="ui-label">Duration</dt>
          <dd className="ui-m-0">{formatDuration(run.durationMs)}</dd>
        </div>
        {(() => {
          // Issue #4363 — the execution mode the engine definition recorded.
          // Absent on a run whose stages carry none: no invented default.
          const mode = run.stages.find((stage) => stage.executionMode)?.executionMode;
          // Rendered as a fact div like the other pairs (S-U4 #4820):
          // the bare pair rendered with the browser-default dd indent.
          return mode ? (
            <div className="ui-stack">
              <dt className="ui-label">Execution mode</dt>
              <dd className="ui-m-0">{mode}</dd>
            </div>
          ) : null;
        })()}
        <div className="ui-stack">
          <dt className="ui-label">Stages</dt>
          <dd className="ui-m-0">
            {run.stageCount} recorded · {run.completedStages} completed
            {run.failedStages > 0 ? ` · ${run.failedStages} failed` : ""}
          </dd>
        </div>
      </Grid>

      <CardHeader title="Stages" />
      {run.stages.length === 0 ? (
        <Notice tone="neutral" density="compact">
          {run.source === "report"
            ? "No stage records exist for this run — its canonical row records documents, not an execution trace. Stages are never inferred."
            : "No stage records exist for this run — the producing store recorded only the run outcome. Stages are never inferred."}
        </Notice>
      ) : (
        <div className="ui-scroll-frame">
          <Table
            columns={stageColumns(true)}
            rows={run.stages}
            rowKey={(stage) => stage.key}
            caption="Stages in execution order"
            // Issue #4421: each row is addressable so a retry can link to it.
            rowProps={(stage) => ({ id: `stage-${stage.key}` })}
          />
        </div>
      )}

      {/* Issue #6377 — a missing checkpoint is a fact, not an empty panel:
          the stages above came from the run's job rows, and the panel says so
          instead of implying the engine checkpointed nothing. */}
      {run.stages.length > 0 && !run.stages.some((stage) => stage.checkpoint) && (
        <p className="ui-meta-sm">
          No engine checkpoint was recorded for this run — the stages above come from its job rows, so there is no
          checkpoint entry to expand.
        </p>
      )}

      {/* Issue #4420 — the shard stage detail's inner per-symbol engine run:
          the stages the shard's own scan checkpointed, rendered by the same
          columns as the run's stages. A shard whose checkpoint is absent says
          so — an unknown inner run is never dressed up as an empty one. The
          section and its captions are primitives (PageSection / Table /
          Notice), so the interior carries no bespoke class of its own. */}
      {run.stages.some((stage) => stage.innerStages) && (
        <PageSection title="Inner engine stages">
          {run.stages
            .filter((stage) => stage.innerStages)
            .map((stage) =>
              (stage.innerStages ?? []).length === 0 ? (
                <Notice
                  key={`inner-${stage.key}`}
                  tone="neutral"
                  density="compact"
                  title={`${stage.label} · ${stage.innerJobId ?? "inner run"}`}
                >
                  No inner engine checkpoint was recorded for this shard&apos;s per-symbol scan — its inner stages are
                  unknown, not empty.
                </Notice>
              ) : (
                <Table
                  key={`inner-${stage.key}`}
                  columns={stageColumns(false)}
                  rows={stage.innerStages ?? []}
                  rowKey={(inner) => `${stage.key}:${inner.key}`}
                  caption={`${stage.label} — ${stage.jobId ?? "shard"} · ${stage.innerJobId ?? "inner run"}`}
                />
              ),
            )}
        </PageSection>
      )}

      {/* Issue #4422 — what each shard recorded about its symbol. The full
          fetched chain is not persisted; the record holds the verdict, skip
          reason, fit gate, and the quoted best candidate per strategy type.
          The notice states that limit where the owner looks for the chain, so
          an absent chain is never read as "nothing was fetched". Primitives
          only: no bespoke class is added to the interior ratchet. */}
      {run.stages.some((stage) => stage.symbolEvidence) && (
        <PageSection title="Per-symbol evidence">
          <Notice tone="neutral" density="compact">
            The full fetched chain (every strike of every expiry) is not retained. A shard records its per-symbol
            verdict and, for each strategy type, the quoted contracts of its best candidate — those are shown here. The
            assembled report is the full-data surface.
          </Notice>
          <Table
            columns={[
              {
                key: "symbol",
                header: "Symbol",
                render: (row: EvidenceRow) => <span>{row.symbol}</span>,
              },
              {
                key: "verdict",
                header: "Verdict",
                render: (row: EvidenceRow) => (
                  <div>
                    <span>{row.verdict || "Not recorded"}</span>
                    {row.skipReason ? <div>{`Skipped: ${row.skipReason}`}</div> : null}
                  </div>
                ),
              },
              {
                key: "target",
                header: "Target",
                render: (row: EvidenceRow) => (
                  <div>
                    <span>{row.targetPrice ?? "Not recorded"}</span>
                    {row.targetEmUnits !== null ? <div>{`${row.targetEmUnits} EM units`}</div> : null}
                    {row.targetSource ? <div>{row.targetSource}</div> : null}
                  </div>
                ),
              },
              {
                key: "gate",
                header: "Fit gate",
                render: (row: EvidenceRow) => (
                  <div>
                    <span>{row.gateBucket ?? "Not judged"}</span>
                    {row.gateReasons.length > 0 ? <div>{row.gateReasons.join(" · ")}</div> : null}
                  </div>
                ),
              },
              {
                key: "strategy",
                header: "Strategy type",
                render: (row: EvidenceRow) => <span>{row.strategyType || "—"}</span>,
              },
              {
                key: "counts",
                header: "Evaluated / passed / rejected",
                render: (row: EvidenceRow) =>
                  row.strategyType ? (
                    <div>
                      <span>{`${row.evaluatedCount} / ${row.passedCount} / ${row.rejectedCount}`}</span>
                      {row.rejectionReasons.length > 0 ? (
                        <div>{row.rejectionReasons.map((r) => `${r.reason} ×${r.count}`).join(" · ")}</div>
                      ) : null}
                    </div>
                  ) : (
                    <span>No strategy type was evaluated</span>
                  ),
              },
              {
                key: "best",
                header: "Best candidate",
                render: (row: EvidenceRow) =>
                  row.best ? (
                    <div>
                      <span>{row.best.label || "Candidate"}</span>
                      <div>{row.best.expirationDate ?? "Expiry not recorded"}</div>
                      <div>
                        {`Debit ${row.best.netDebit ?? "—"} · Loss ${row.best.maxLoss ?? "—"} · Profit ${
                          row.best.maxProfitUnbounded ? "unbounded" : (row.best.maxProfit ?? "—")
                        } · POP ${row.best.probabilityOfProfit ?? "—"}`}
                      </div>
                    </div>
                  ) : (
                    <span>No candidate recorded</span>
                  ),
              },
              {
                key: "legs",
                header: "Quoted legs",
                render: (row: EvidenceRow) =>
                  row.best && row.best.legs.length > 0 ? (
                    <div>
                      {row.best.legs.map((leg, index) => (
                        <div key={`${row.key}-leg-${index}`}>
                          {`${leg.side} ${leg.quantity} ${leg.optionType} ${leg.strike ?? ""} ${leg.expirationDate ?? ""} @ ${leg.entryPrice ?? "—"} (bid ${leg.bid ?? "—"} / ask ${leg.ask ?? "—"} · IV ${leg.impliedVolatility ?? "—"} · OI ${leg.openInterest ?? "—"} · vol ${leg.volume ?? "—"})`}
                        </div>
                      ))}
                      {row.best.legCount > row.best.legs.length ? (
                        <div>{`${row.best.legCount - row.best.legs.length} more leg(s) recorded`}</div>
                      ) : null}
                    </div>
                  ) : (
                    <span>No legs recorded</span>
                  ),
              },
            ]}
            rows={symbolEvidenceRows(run)}
            rowKey={(row) => row.key}
            caption="Per-symbol evidence each shard recorded"
          />
        </PageSection>
      )}

      <Grid autoFit minColumnWidth="sm" gap="2">
        <section aria-label="Run inputs">
          <CardHeader title="Inputs" />
          <pre className="ui-pre">{formatJson(run.inputs)}</pre>
        </section>
        <section aria-label="Run outputs">
          <CardHeader title="Outputs" />
          <pre className="ui-pre">{formatJson(run.outputs)}</pre>
        </section>
      </Grid>

      {run.documents && (
        <section aria-label="Documents">
          <CardHeader title="Documents" />
          <div className="ui-row">
            <DocumentCell url={run.documents.pdfUrl} status={run.documents.pdfStatus} error={run.documents.pdfError} kind="PDF" />
            <DocumentCell url={run.documents.xlsxUrl} status={run.documents.xlsxStatus} error={run.documents.xlsxError} kind="XLSX" />
            <DocumentCell url={run.documents.csvUrl} status={run.documents.csvStatus} error={run.documents.csvError} kind="CSV" />
          </div>
          <p className="ui-meta-sm">Canonical row {run.documents.reportId}</p>
          {/* Issue #6760 — the D1->R2 linkage: the canonical row's
              storage pointer, and which checkpoint entry points at
              each R2 object (body, formats, captures, artifacts). */}
          {run.documents.bodyR2Key && (
            <p className="ui-meta-sm">
              Storage pointer <span className="ui-mono">{run.documents.bodyR2Key}</span>
            </p>
          )}
          {run.stages.flatMap((stage) =>
            (stage.checkpoint?.units ?? []).flatMap((unit) => {
              const refs = unit.refs;
              if (!refs) return [];
              const objects: string[] = [
                ...(refs.bodyR2Key ? [`body ${refs.bodyR2Key}`] : []),
                ...Object.entries(refs.formatKeys ?? {}).map(([format, key]) => `${format} ${key}`),
                ...(refs.captureIds ?? []).map((id) => `capture ${id}`),
                ...(refs.artifactIds ?? []).map((id) => `artifact ${id}`),
              ];
              return objects.map((object) => (
                <p key={`${stage.key}:${unit.unitId}:${object}`} className="ui-meta-sm">
                  <span className="ui-mono">{object}</span>
                  {` · ${stage.checkpoint?.stageId ?? stage.key} · ${unit.unitId}`}
                </p>
              ));
            }),
          )}
        </section>
      )}

      {run.documents && (
        <section aria-label="Docs run details">
          <CardHeader title="Docs run details" />
          {docsLoading && <p className="ui-meta-sm">Loading docs run details…</p>}
          {stageActionError && (
            <Notice tone="danger" density="compact">
              Stage action failed: {stageActionError}
            </Notice>
          )}
          {docsError && !docsLoading && (
            <Notice tone="neutral" density="compact">
              Docs run details could not be loaded: {docsError}
            </Notice>
          )}
          {docsDetail && !docsLoading && !docsError && (
            <RunDetailSections detail={docsDetail} levelFilter="all" />
          )}
        </section>
      )}

      <section aria-label="Artifacts and delivery">
        <CardHeader title="Artifacts & delivery" />
        {visibleArtifacts.length === 0 && Object.keys(run.deliveryStates).length === 0 ? (
          <p className="ui-meta-sm">No artifacts or delivery states recorded for this run.</p>
        ) : (
          <div className="ui-row">
            {visibleArtifacts.map((artifact) => (
              <a key={`${artifact.kind}:${artifact.url}`} href={artifact.url} target="_blank" rel="noreferrer">
                {artifact.label}
              </a>
            ))}
            {Object.entries(run.deliveryStates).map(([channel, state]) => (
              <Badge key={channel} tone={state === "sent" ? "success" : state === "failed" ? "danger" : "neutral"} size="sm">
                {channel}: {state}
              </Badge>
            ))}
          </div>
        )}
      </section>

      {run.stages.some((stage) => stage.input !== null || stage.output !== null) && (
        <section className="ui-stack" aria-label="Per-stage inputs and outputs">
          <CardHeader title="Per-stage inputs & outputs" />
          {run.stages
            .filter((stage) => stage.input !== null || stage.output !== null)
            .map((stage) => (
              <Card key={stage.key} padding="sm">
                <details>
                  <summary>
                    <strong>
                      {stage.order}. {stage.label} — {stageStatus(stage)}
                    </strong>
                  </summary>
                  <Grid autoFit minColumnWidth="sm" gap="2">
                    <section aria-label={`${stage.label} inputs`}>
                      <Stack gap="1">
                        <SmallHeader title="Inputs" />
                        <pre className="ui-pre">{formatJson(stage.input)}</pre>
                      </Stack>
                    </section>
                    <section aria-label={`${stage.label} outputs`}>
                      <Stack gap="1">
                        <SmallHeader title="Outputs" />
                        <pre className="ui-pre">{formatJson(stage.output)}</pre>
                      </Stack>
                    </section>
                  </Grid>
                </details>
              </Card>
            ))}
        </section>
      )}
    </div>
  );
}
