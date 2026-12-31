/**
 * Deprecated: Superseded by src/client/WorkflowRunsPanel.tsx (the one ledger on Workflows) in #7523 — owner 2026-12-11: one ledger. Mapping: docs/plans/CAIO/7523-feed-jobs-and-supratap-decisions.md section 18.1. Frozen; no consumers.
 * superseded-by: src/client/WorkflowRunsPanel.tsx
 * Archived #8371 (2026-12-23) after test coverage migrated to the successor; zero callers both ways. SupraOne: archive on evidence.
 */
/**
 * Issue #3121 Slice S2 — the consolidated run ledger view.
 *
 * The `view=runs` / `view=ledger` view of the one schedules home. It
 * reads the S1 ledger (`job_run_records`, §4 columns `trigger`,
 * `scheduleId`, `asyncJobId`, `workflowId`) through the one merged
 * read (`jobsApi.listAllRuns` — server-side merge of the
 * orchestrator DO-SQLite half and the ScheduledAgent KV half; the
 * same read `JobsPanel` uses; no second ledger read path) and
 * normalizes every row with `normalizeJobRunRecord`, so a legacy row
 * `trigger: "unknown"` with null ids instead of dropping out.
 *
 * Null-handling is the §4 rule, rendered not hidden: a null linkage id
 * shows as "—" (title "not applicable"), never a reason to drop the
 * row; an unjoinable run is a defect, not a gap to note — and the
 * ledger makes it visible by construction. A run row's identity is its
 * `jobId` (schedule/goal id) plus its start time; the S1 ledger mints
 * no standalone run id, so `run=<id>` deep-links that job's run
 * history, newest first, and `schedule=<id>` filters to that schedule.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  EmptyState,
  Flex,
  Modal,
  Notice,
  PageSection,
  SegmentedControl,
  Spinner,
  Table,
  type TableColumn,
} from "./components/ui";
import { listAllRuns, triggerGoal, triggerResearchRun } from "./jobsApi";
import { apiFetch } from "./apiFetch";
import { platformApiClientArchived, platformApiClient } from "./v2/apiClient";
import { attachWorkflowRuns, type WorkflowLedgerEntry } from "../supra/supraflo/core/runLedgerWorkflowRuns";
import type { WorkflowRun } from "../supra/supraflo/core/workflowRuns";
import { RunDetail } from "./WorkflowRunsPanel";
import { attachReportRuns, type ReportLedgerEntry } from "./runLedgerReportRuns";
import {
  attachAutopilotOutcomes,
  type AutopilotLedgerEntry,
} from "./runLedgerAutopilotOutcomes";
import type { JobOutcomeRow } from "../data/jobOutcomePorts";
import { ArtifactLink } from "./DocsAndReportsPanel";
import { formatRecordBindingLabel } from "./ActiveBindingBadge";
import { RunDetailsModal } from "./components/RunDetailsModal";
import type { RunDetail as DocsRunDetail } from "./runDetails";
import type { DocumentRow } from "./docsAndReports";
import {
  optionsDetailForStart,
  optionsRunDetailsByStart,
  type OptionsRunDetail,
} from "./runLedgerOptionsRuns";
import type { OptionsRunSummary } from "./scheduledOptionsManager/types";
import {
  isMissingIdLiteral,
  normalizeJobRunRecord,
  type JobRunRecord,
} from "../supra/supraflo/core/jobRunRecords";
import { navigateToTab } from "./router";
import {
  RUN_LEDGER_FILTER_LABELS,
  resolveRunLedgerDefaultFilter,
  resolveRunLedgerFilters,
  type RunLedgerFilter,
  type RunLedgerKind,
} from "@supra/tik/config";
import {
  classifyRunKind,
  countRunsByKind,
  filterRunsByKind,
} from "../services/runLedgerKinds";
import { AsyncJobResultViewer } from "./AsyncJobResultViewer";

/**
 * A null linkage id is a recorded fact: rendered, never dropped.
 * Issue #3650 — the literal "undefined"/"null" is a missing id
 * stringified upstream, so it reads as missing here too, never as
 * an id. One definition for every layer: `isMissingIdLiteral`.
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

function outcomeTone(outcome: JobRunRecord["outcome"]): "success" | "danger" | "warning" {
  if (outcome === "success") return "success";
  if (outcome === "failure") return "danger";
  return "warning";
}

function runSummary(run: JobRunRecord): string {
  if (run.outcome === "failure") return run.error ?? "failed";
  if (run.outcome === "skipped") return run.detail ?? "skipped";
  return run.descriptor ?? "ok";
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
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

/** Apply the home's deep-link filter: a run id is a job id (see the header). */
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

export interface ScheduleRunLedgerPanelProps {
  scheduleId?: string | null;
  runId?: string | null;
  /** The selected kind filter (issue #4262); an unknown/absent id uses the configured default. */
  kind?: RunLedgerFilter | null;
}

/**
 * Issue #3605 — the Job and Async job ids are clickable links to the
 * job's detail, so nobody types `/api/jobs/<id>` by hand:
 * - Job: opens that job's run history via the existing `run=<id>`
 *   deep link — the ledger's own detail view for a job.
 * - Async job: opens the shared `AsyncJobResultViewer` (the one
 *   detail view, also used by the queue panel) below the table.
 * The visible label is the id itself. A null async-job id renders as
 * "—" with no control — never a dead link. Schedule / Workflow ids
 * stay plain text (out of scope for #3605).
 *
 * Issue #3650 — the Job cell has the same guard the Async-job cell
 * already had: a missing jobId, or the literal "undefined"/"null" a
 * missing id stringifies to, renders as "—" with no control — never
 * a clickable "undefined" button, and the `run=<id>` deep link can
 * never navigate to `run=undefined`.
 */
function ledgerColumns(
  onJobClick: (jobId: string) => void,
  onAsyncJobClick: (asyncJobId: string) => void,
  getDocs: (jobId: string) => DocumentRow | null,
  getOptionsDetail: (started: string) => OptionsRunDetail | null,
): TableColumn<JobRunRecord>[] {
  return [
  { key: "jobId", header: "Job", render: (r) => (
    typeof r.jobId === "string" && r.jobId.trim() && !isMissingIdLiteral(r.jobId) ? (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => onJobClick(r.jobId)}
        title={`Show run history for ${r.jobId}`}
      >
        {r.jobId}
      </Button>
    ) : (
      <span title={ledgerLinkageTitle(r.jobId)}>{ledgerLinkageCell(r.jobId)}</span>
    )
  ) },
  { key: "operation", header: "Operation", render: (r) => <>{r.operation}</> },
  {
    // Issue #4262 (S1) — the row's kind, visible rather than implied.
    key: "kind",
    header: "Kind",
    render: (r) => (
      <Badge size="xs" tone="neutral">{RUN_LEDGER_FILTER_LABELS[classifyRunKind(r)]}</Badge>
    ),
  },
  { key: "system", header: "System", render: (r) => <>{r.system}</> },
  { key: "started", header: "Started", render: (r) => <>{fmtTime(r.started)}</> },
  {
    key: "outcome",
    header: "Outcome",
    render: (r) => <Badge size="xs" tone={outcomeTone(r.outcome)}>{r.outcome}</Badge>,
  },
  { key: "triggeredBy", header: "Triggered by", render: (r) => <>{r.triggeredBy}</> },
  {
    key: "trigger",
    header: "Trigger",
    render: (r) => (
      <span title={r.trigger === "unknown" ? "Legacy row — producing path not recorded" : r.trigger}>
        {r.trigger ?? "unknown"}
      </span>
    ),
  },
  {
    key: "scheduleId",
    header: "Schedule",
    render: (r) => (
      <span title={ledgerLinkageTitle(r.scheduleId)}>{ledgerLinkageCell(r.scheduleId)}</span>
    ),
  },
  {
    key: "asyncJobId",
    header: "Async job",
    render: (r) => (
      typeof r.asyncJobId === "string" && r.asyncJobId ? (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onAsyncJobClick(r.asyncJobId as string)}
          title={`Open job detail for ${r.asyncJobId}`}
        >
          {r.asyncJobId}
        </Button>
      ) : (
        <span title={ledgerLinkageTitle(r.asyncJobId)}>{ledgerLinkageCell(r.asyncJobId)}</span>
      )
    ),
  },
  {
    key: "workflowId",
    header: "Workflow",
    render: (r) => (
      <span title={ledgerLinkageTitle(r.workflowId)}>{ledgerLinkageCell(r.workflowId)}</span>
    ),
  },
  {
    // Issue #3655: broker + mode recorded on the schedule at creation.
    // Legacy rows without them read as "—", never a guessed broker.
    // Issue #3655 (effective mode): a pinned mode is annotated — a
    // run that executed live under an ALPACA_TRADING_TYPE=live pin
    // reads "Alpaca · live · pin", never just "live".
    key: "broker",
    header: "Broker",
    render: (r) => (
      <span>
        {r.brokerId
          ? `${r.brokerId === "etrade" ? "E*TRADE" : r.brokerId}${r.mode ? ` · ${r.mode}` : ""}${r.modeSource === "pin" ? " · pin" : ""}`
          : "—"}
      </span>
    ),
  },
  {
    // Issue #5102 (F5 of #5094): the account the firing ran under,
    // stamped on the run record by F3 — masked, never the full id;
    // a legacy or non-broker row reads Unbound, never a guessed
    // account. (The Broker column above keeps the venue; this one
    // is the account inside it.)
    key: "account",
    header: "Account",
    render: (r) => <span>{formatRecordBindingLabel(r)}</span>,
  },
  { key: "summary", header: "Summary", render: (r) => <>{runSummary(r)}</> },
  {
    // Issue #4332 — the options-runs card's Symbols column, carried onto the
    // ledger row it belongs to (joined by start instant); "—" when the card
    // recorded no run at this instant.
    key: "symbols",
    header: "Symbols",
    render: (r) => {
      const detail = getOptionsDetail(r.started);
      if (!detail) return <span title="No autonomous options record for this instant">—</span>;
      return (
        <span title={detail.symbols.join(", ") || "no symbols recorded"}>
          {detail.symbols.length > 0 ? detail.symbols.length : "—"}
        </span>
      );
    },
  },
  {
    key: "setups",
    header: "Actionable setups",
    render: (r) => {
      const detail = getOptionsDetail(r.started);
      if (!detail) return <span title="No autonomous options record for this instant">—</span>;
      return <span>{detail.withTrades ?? "—"}</span>;
    },
  },
  {
    // Issue #4262 (S4, option A) — what the run PRODUCED, in the same row as
    // what ran. The three per-kind states are the Docs page's own component:
    // a recorded key links, a missing one is an honest dash, a recorded leg
    // failure shows its reason (#2088).
    key: "documents",
    header: "Documents",
    render: (r) => {
      const docs = getDocs(r.jobId);
      if (!docs) return <span title="No document set recorded for this run">—</span>;
      return (
        <span>
          <ArtifactLink url={docs.pdfUrl} kind="PDF" runId={docs.runId} status={docs.pdfStatus} error={docs.pdfError} />{" "}
          <ArtifactLink url={docs.xlsxUrl} kind="XLSX" runId={docs.runId} status={docs.xlsxStatus} error={docs.xlsxError} />{" "}
          <ArtifactLink url={docs.csvUrl} kind="CSV" runId={docs.runId} status={docs.csvStatus} error={docs.csvError} />
        </span>
      );
    },
  },
  ];
}

export function ScheduleRunLedgerPanel({
  scheduleId = null,
  runId = null,
  kind = null,
}: ScheduleRunLedgerPanelProps = {}) {
  const [runs, setRuns] = useState<JobRunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Issue #4262 (S2) — the workflow-runs read is attached to the ledger rows,
  // never listed beside them: a run the ledger already carries is dropped by
  // linkage in `attachWorkflowRuns`.
  const [workflowEntries, setWorkflowEntries] = useState<WorkflowLedgerEntry[]>([]);
  // Issue #4262 (S4, option A) — the reports read: what each run PRODUCED.
  const [reportEntries, setReportEntries] = useState<ReportLedgerEntry[]>([]);
  // Issue #6003 — the Autopilot outcome read: the rows Autopilot surfaces
  // today that no ledger row already carries (twin-less kinds included).
  const [autopilotEntries, setAutopilotEntries] = useState<AutopilotLedgerEntry[]>([]);
  // Issue #4332 — the two fields the options-runs card carried (symbols,
  // actionable setups), joined onto the ledger's own rows by start instant.
  const [optionsDetails, setOptionsDetails] = useState<ReadonlyMap<string, OptionsRunDetail>>(
    new Map(),
  );
  const [docsDetailsOpen, setDocsDetailsOpen] = useState(false);
  const [docsDetail, setDocsDetail] = useState<DocsRunDetail | null>(null);
  const [docsDetailsLoading, setDocsDetailsLoading] = useState(false);
  const [docsDetailsError, setDocsDetailsError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { runs } = await listAllRuns(undefined, 200);
      let attached: WorkflowLedgerEntry[] = [];
      try {
        const { data, response } = await platformApiClientArchived("GET", "/api/workflow-runs", {
          params: { query: { limit: "100" } },
        });
        if (response.ok) {
          // The generated rows carry the response schema's catch-all
          // (`{ [key: string]: unknown }`), which is not assignable
          // to the local WorkflowRun — the cast is the same one the
          // old raw-JSON parse carried (`as { runs?: WorkflowRun[] }`).
          attached = attachWorkflowRuns(runs, (data?.runs ?? []) as unknown as WorkflowRun[]);
        }
      } catch {
        // The workflow-runs read is additive: a failed store must not empty
        // the ledger (docs/agents/workflow-runs.md, honesty rules).
        attached = [];
      }
      let reports: ReportLedgerEntry[] = [];
      try {
        const { data, response } = await platformApiClient.GET("/api/runs", {
          params: { query: { kind: "all", limit: "100" } },
        });
        if (response.ok) {
          reports = attachReportRuns(runs, (data?.runs ?? []) as unknown[]);
        }
      } catch {
        // Additive: a failed reports read must not empty the ledger.
        reports = [];
      }
      let optionRuns: OptionsRunSummary[] = [];
      try {
        const res = await apiFetch("/api/options/latest");
        if (res.ok) {
          const body = (await res.json()) as { runs?: OptionsRunSummary[] };
          optionRuns = Array.isArray(body.runs) ? body.runs : [];
        }
      } catch {
        // Additive: a failed options read leaves the two columns as "—".
        optionRuns = [];
      }
      let autopilot: AutopilotLedgerEntry[] = [];
      try {
        // Issue #6003 — the Autopilot outcome read, folded the same way
        // as the workflow and reports reads: an outcome row the ledger
        // (or a folded row) already carries is the same run and is
        // dropped; a row with no twin becomes one ledger row stamped
        // "autopilot". Limit 50 is the window Autopilot itself surfaces.
        const res = await apiFetch("/api/autopilot/jobs?limit=50");
        if (res.ok) {
          const body = (await res.json()) as { jobs?: JobOutcomeRow[] };
          autopilot = attachAutopilotOutcomes(
            [
              ...runs,
              ...attached.map((entry) => entry.row),
              ...reports.map((entry) => entry.row),
            ],
            Array.isArray(body.jobs) ? body.jobs : [],
          );
        }
      } catch {
        // Additive: a failed Autopilot read must not empty the ledger.
        autopilot = [];
      }
      setRuns(mergeLedgerRuns(runs, []));
      setWorkflowEntries(attached);
      setReportEntries(reports);
      setAutopilotEntries(autopilot);
      setOptionsDetails(optionsRunDetailsByStart(optionRuns));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load run ledger");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const workflowByJobId = useMemo(() => {
    const map = new Map<string, WorkflowRun>();
    for (const entry of workflowEntries) map.set(entry.row.jobId, entry.run);
    return map;
  }, [workflowEntries]);
  const docsByRunId = useMemo(() => {
    const map = new Map<string, ReportLedgerEntry>();
    for (const entry of reportEntries) map.set(entry.row.jobId, entry);
    return map;
  }, [reportEntries]);
  const mergedRuns = useMemo(() => {
    // One row per job: the ledger is authoritative, then a folded workflow
    // run, then a report run, then an Autopilot outcome row — a jobId seen
    // once is never listed twice. Issue #6926: `runs` arrives
    // newest-first, so the FIRST ledger row per jobId is the job's
    // latest run — that is the row the table shows. (The previous
    // unguarded set() kept the LAST row per jobId — the OLDEST run —
    // so a job whose latest runs failed still showed the stale
    // "success" of its earliest row in the window, e.g. a fold row
    // created by an early completed fold.)
    // Issue #6945 fixup: dedup ONLY on a usable jobId. Rows with no
    // usable jobId (missing, empty, or a "undefined"/"null" literal —
    // the #3650 legacy rows, normalized to "" on read) share no
    // identity, so each renders its own "—" row; keying them on the
    // empty id collapsed all four into one.
    const seen = new Set<string>();
    const merged: JobRunRecord[] = [];
    const add = (row: JobRunRecord) => {
      const id = row.jobId;
      if (typeof id === "string" && id.trim() && !isMissingIdLiteral(id)) {
        if (seen.has(id)) return;
        seen.add(id);
      }
      merged.push(row);
    };
    for (const row of runs) add(row);
    for (const entry of workflowEntries) add(entry.row);
    for (const entry of reportEntries) add(entry.row);
    for (const entry of autopilotEntries) add(entry.row);
    return merged;
  }, [runs, workflowEntries, reportEntries, autopilotEntries]);
  const visible = filterLedgerRuns(mergedRuns, scheduleId, runId);
  // Issue #4262 (S1) — the one ledger's kind filters. The filter set and the
  // default come from config (src/supra/supratik/config/runLedgerModes.ts), never literals.
  const filters = useMemo(() => resolveRunLedgerFilters(), []);
  const activeFilter: RunLedgerFilter =
    kind && filters.includes(kind) ? kind : resolveRunLedgerDefaultFilter({}, filters);
  const counts = useMemo(() => countRunsByKind(visible), [visible]);
  const rows = useMemo(() => filterRunsByKind(visible, activeFilter), [visible, activeFilter]);
  const filterLabel = runId ?? scheduleId;
  // Issue #3605 — the async job whose detail is open below the table.
  const [selectedAsyncJobId, setSelectedAsyncJobId] = useState<string | null>(null);
  // Issue #4262 (S2) — the folded workflow run whose detail is open.
  const [selectedRun, setSelectedRun] = useState<WorkflowRun | null>(null);
  const openDocsDetails = useCallback(async (runId: string) => {
    setDocsDetailsOpen(true);
    setDocsDetailsLoading(true);
    setDocsDetailsError(null);
    setDocsDetail(null);
    try {
      const { data, response } = await platformApiClient.GET("/api/runs/details", {
        params: { query: { runId } },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!data?.detail) throw new Error("No run details returned");
      setDocsDetail(data.detail as unknown as DocsRunDetail);
    } catch (err) {
      setDocsDetailsError(err instanceof Error ? err.message : "Failed to load run details");
    } finally {
      setDocsDetailsLoading(false);
    }
  }, []);

  const columns = useMemo(
    () =>
      ledgerColumns(
        (jobId) => {
          const folded = workflowByJobId.get(jobId);
          if (folded) {
            setSelectedRun(folded);
            return;
          }
          const report = docsByRunId.get(jobId);
          if (report) {
            void openDocsDetails(report.docs.runId);
            return;
          }
          navigateToTab("schedules", "runs", { run: jobId });
        },
        (asyncJobId) => setSelectedAsyncJobId(asyncJobId),
        (jobId) => docsByRunId.get(jobId)?.docs ?? null,
        (started) => optionsDetailForStart(optionsDetails, started),
      ),
    [workflowByJobId, docsByRunId, openDocsDetails, optionsDetails],
  );

  // Issue #6157 — the two named jobs run on demand from the ledger, through
  // the trigger seams that already exist: the research manual gateway for OODA
  // and the goal trigger for Opportunity Hunt. No second trigger path.
  const [triggering, setTriggering] = useState<"ooda" | "hunt" | null>(null);
  const [triggerMsg, setTriggerMsg] = useState<string | null>(null);

  const runNow = async (which: "ooda" | "hunt") => {
    setTriggering(which);
    setTriggerMsg(null);
    try {
      if (which === "ooda") {
        const started = await triggerResearchRun();
        setTriggerMsg(
          started.runId ? `OODA run started: ${started.runId}` : "OODA run started.",
        );
      } else {
        // Issue #6293 — report what the tick actually says, never a
        // canned "run started": a trigger that created no job (goal
        // not found, already in flight, budget rejected, or a failed
        // firing) must not look like a started run. A failed firing
        // still records its row in the ledger, so the message names
        // the failure and the refresh below surfaces the row.
        const { tick } = await triggerGoal("opportunity-hunt");
        if (tick.jobsCreated > 0) {
          setTriggerMsg("Opportunity Hunt run started.");
        } else if (tick.errors.length > 0) {
          setTriggerMsg(
            tick.jobsSkipped > 0
              ? `Opportunity Hunt run skipped: ${tick.errors[0]}`
              : `Opportunity Hunt run failed: ${tick.errors[0]}`,
          );
        } else if (tick.goalsEvaluated === 0) {
          setTriggerMsg("Goal not found: opportunity-hunt.");
        } else {
          setTriggerMsg("Opportunity Hunt run started.");
        }
      }
      await refresh();
    } catch (err) {
      // Issue #6293 — the trigger message is a sentence: the raw reason
      // may arrive without its trailing period (a 404 "Goal not found"
      // has none), so terminate it here.
      const reason = err instanceof Error ? err.message : String(err);
      setTriggerMsg(
        `Could not start the run: ${reason}${reason.endsWith(".") ? "" : "."}`,
      );
    } finally {
      setTriggering(null);
    }
  };

  return (
    <PageSection>
      <Flex align="center" justify="between" gap="3" wrap>
        {/* Issue #4262 (S1) — one ledger, filtered by kind. The set comes from
            config, so a deployment can show fewer (or different) buttons. */}
        {filters.length > 1 && (
          <SegmentedControl
            ariaLabel="Run kind"
            size="sm"
            options={filters.map((id) => ({
              id,
              label: RUN_LEDGER_FILTER_LABELS[id],
              badge:
                id === "all"
                  ? visible.length
                  : counts[id as RunLedgerKind] ?? 0,
            }))}
            value={activeFilter}
            onChange={(id) =>
              navigateToTab("schedules", "runs", {
                kind: id,
                ...(scheduleId ? { schedule: scheduleId } : {}),
                ...(runId ? { run: runId } : {}),
              })
            }
          />
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void refresh()}
          loading={loading}
          title="Reload the consolidated run ledger"
        >
          ↻ Refresh
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void runNow("ooda")}
          loading={triggering === "ooda"}
          title="Start an OODA research run now — it appears in this ledger"
        >
          OODA
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => void runNow("hunt")}
          loading={triggering === "hunt"}
          title="Start an Opportunity Hunt run now — it appears in this ledger"
        >
          Opportunity Hunt
        </Button>
        {filterLabel && (
          <>
            <span className="ui-meta">
              Showing runs for <code>{filterLabel}</code>
              {runId ? " (run history for this job)" : ""}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigateToTab("schedules", "runs")}
              title="Show every run in the ledger"
            >
              Clear filter
            </Button>
          </>
        )}
      </Flex>

      {triggerMsg && (
        <Notice
          tone={triggerMsg.startsWith("Could not") ? "danger" : "success"}
          title="Run trigger"
        >
          {triggerMsg}
        </Notice>
      )}
      {error && (
        <Notice tone="danger" title="Run ledger could not be loaded">
          {error}{" "}
          <Button type="button" variant="secondary" size="sm" onClick={() => void refresh()}>
            Retry
          </Button>
        </Notice>
      )}

      {loading && runs.length === 0 ? (
        <Spinner />
      ) : (
        <Table
          columns={columns}
          rows={rows}
          rowKey={(r, i) => `${r.jobId}:${r.started}:${i}`}
          rowTitle={(r) => `${r.jobId} · ${r.operation} · ${r.started}`}
          caption="Consolidated run ledger — every run with its schedule, async-job, and workflow linkage"
          empty={
            <EmptyState
              title="No runs in the ledger"
              description={
                filterLabel
                  ? "No run in the ledger links to this id — the filter, not the ledger, is empty."
                  : activeFilter === "all"
                    ? "No schedule or goal has recorded a run yet."
                    : "No " + RUN_LEDGER_FILTER_LABELS[activeFilter] + " run is recorded in the ledger — switch to All to see every kind."
              }
            />
          }
        />
      )}

      <RunDetailsModal
        open={docsDetailsOpen}
        onClose={() => setDocsDetailsOpen(false)}
        detail={docsDetail}
        loading={docsDetailsLoading}
        error={docsDetailsError}
      />

      {selectedRun && (
        <Modal
          open
          onClose={() => setSelectedRun(null)}
          title="Workflow run detail"
          size="xl"
        >
          <RunDetail run={selectedRun} />
        </Modal>
      )}

      {selectedAsyncJobId && (
        <div>
          <Flex align="center" gap="3">
            <span className="ui-meta">
              Job detail: <code>{selectedAsyncJobId}</code>
            </span>
          </Flex>
          <AsyncJobResultViewer
            jobId={selectedAsyncJobId}
            variant="standalone"
            onClose={() => setSelectedAsyncJobId(null)}
          />
        </div>
      )}
    </PageSection>
  );
}
