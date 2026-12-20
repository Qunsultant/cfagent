/**
 * Issue #7523 — the Workflows Jobs view (owner, 2026-12-11: one run
 * place, Workflows; lossless and uniform for all jobs).
 *
 * Every seeded definition the one pipeline control holds, one uniform
 * table: feeds are a family filter, never a page; never-ran jobs are
 * rows; the seeding job is an ordinary row. Run opens the run dialog
 * (standardized picker over the same catalogue, declared run inputs
 * only, no raw JSON) and dispatches through the one door
 * (`POST /api/workflow-runs/run` -> `runPipelineJob`); row controls
 * (pause/resume/cancel/retry) go through the same dispatcher's verbs.
 * Schedules render read-only — SupraTik is the one scheduler.
 *
 * This is where the Feeds page and the Data Providers job columns
 * landed, column for column (mapping: docs/plans/CAIO/
 * 7523-feed-jobs-and-supratap-decisions.md section 18.1): state incl.
 * Stuck, last run + counts + coded error, output rows/age/STALE
 * generalized to every dataset family, provider/dataset/universe,
 * consumers, schedule + next run, output preview + download,
 * definition link, and the feedsrc chain card (#3540/#4774): the
 * pipe:* chains are ordinary catalogue rows (family feed, named
 * "feedsrc — ...") whose Stages column carries the per-stage
 * states, the frontier and its error, with the frontier-stage
 * controls in Actions through the same control door.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Flex,
  Modal,
  Notice,
  PillGroup,
  Select,
  Stack,
  Table,
  TextInput,
  type TableColumn,
} from "./components/ui";
import type { BadgeTone } from "./components/ui/Badge";
import { navigateToTab } from "./router";
import { downloadTextFile } from "../supra/supradoc/client/runExport";
import { apiTyped } from "./jobsApi";
import { platformApiClientArchived } from "./v2/apiClient";
import {
  fetchFeedArtifact,
  fmtDataProviderTime,
  type FeedArtifactPreviewView,
} from "./dataProvidersApi";

export interface WorkflowJobRow {
  jobId: string;
  name: string;
  family: string;
  providerId: string | null;
  dataset: string | null;
  runInputs: Array<{
    name: "universe" | "symbols" | "minDte" | "maxDte";
    label: string;
    type: "select" | "text" | "number";
    options: string[];
  }>;
  consumers: string[];
  universeLabel: string | null;
  state: string;
  stuck: boolean;
  runStartedAt: string | null;
  currentRunId: string | null;
  lastRun: {
    status: string;
    finishedAt: string | null;
    requested: number | null;
    received: number | null;
    codedError: string | null;
    descriptor: string | null;
  } | null;
  output: {
    rowsPersisted: number | null;
    asOf: string | null;
    ageSeconds: number | null;
    stale: boolean | null;
  } | null;
  schedule: { enabled: boolean; interval: string | null; cron: string | null } | null;
  nextScheduledRun: string | null;
  /** #3540 feedsrc chain roll-up; null for jobs that are not composed chains. */
  chain: {
    label: string;
    stages: Array<{ stage: string; jobId: string; status: string; error: string | null }>;
    frontier: string | null;
    lastError: string | null;
    lastRunTrigger: string | null;
    lastRunKind: string | null;
  } | null;
}

function stateTone(state: string): BadgeTone {
  switch (state) {
    case "running":
    case "queued":
      return "info";
    case "paused":
      return "warning";
    case "failed":
      return "danger";
    case "completed":
      return "success";
    default:
      return "neutral";
  }
}

export function jobAgeLabel(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds < 90) return `${seconds}s old`;
  if (seconds < 5400) return `${Math.round(seconds / 60)}m old`;
  return `${(seconds / 3600).toFixed(1)}h old`;
}

/** #6722 — "Stuck — running Xm old"; state stays running so Cancel gates on it. */
export function stuckJobLabel(job: WorkflowJobRow): string | null {
  if (!job.stuck) return null;
  if (!job.runStartedAt) return "Stuck — running";
  const seconds = Math.max(0, Math.floor((Date.now() - Date.parse(job.runStartedAt)) / 1000));
  return `Stuck — running ${jobAgeLabel(seconds)}`;
}

export function WorkflowJobsPanel({ onRan }: { onRan?: () => void }) {
  const [jobs, setJobs] = useState<WorkflowJobRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [family, setFamily] = useState<string>("all");
  const [provider, setProvider] = useState<string>("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [runJobId, setRunJobId] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [output, setOutput] = useState<FeedArtifactPreviewView | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiTyped<{ count: number; jobs: WorkflowJobRow[] }>(
        platformApiClientArchived("GET", "/api/workflow-runs/catalogue"),
      );
      setJobs(data.jobs);
      setLoadError(null);
    } catch (error) {
      setJobs([]);
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const families = useMemo(
    () => [...new Set((jobs ?? []).map((j) => j.family))].sort(),
    [jobs],
  );
  const providers = useMemo(
    () => [...new Set((jobs ?? []).map((j) => j.providerId).filter((p): p is string => !!p))].sort(),
    [jobs],
  );
  const visible = useMemo(
    () =>
      (jobs ?? []).filter(
        (j) =>
          (family === "all" || j.family === family) &&
          (!provider || j.providerId === provider) &&
          (!search.trim() ||
            `${j.jobId} ${j.name} ${j.dataset ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())),
      ),
    [jobs, family, provider, search],
  );
  const runTarget = (jobs ?? []).find((j) => j.jobId === runJobId) ?? null;

  const run = useCallback(async () => {
    if (!runTarget) return;
    setBusy(`run-job:${runTarget.jobId}`);
    setNotice(null);
    try {
      const runInputs: {
        universe?: string;
        symbols?: string[];
        minDte?: number;
        maxDte?: number;
      } = {};
      for (const field of runTarget.runInputs) {
        const raw = (inputs[field.name] ?? "").trim();
        if (!raw) continue;
        if (field.name === "universe") runInputs.universe = raw;
        else if (field.name === "symbols")
          runInputs.symbols = raw.split(",").map((s) => s.trim()).filter(Boolean);
        else if (field.name === "minDte") runInputs.minDte = Number(raw);
        else if (field.name === "maxDte") runInputs.maxDte = Number(raw);
      }
      const result = await apiTyped<{ jobId: string; runId: string; state: string; error: string | null }>(
        platformApiClientArchived("POST", "/api/workflow-runs/run", {
          body: {
            jobId: runTarget.jobId,
            ...(Object.keys(runInputs).length > 0 ? { runInputs } : {}),
          },
        }),
      );
      setNotice(
        `Run ${result.runId} for ${result.jobId} ${result.state}${result.error ? ` — ${result.error}` : ""}. Its ledger row is in Runs below.`,
      );
      setRunJobId(null);
      setInputs({});
      await load();
      onRan?.();
    } catch (error) {
      setNotice(`Run refused for ${runTarget.jobId}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setBusy(null);
    }
  }, [runTarget, inputs, load, onRan]);

  const control = useCallback(
    async (job: WorkflowJobRow, action: "pause" | "resume" | "cancel" | "retry") => {
      setBusy(`${action}:${job.jobId}`);
      setNotice(null);
      try {
        const result = await apiTyped<{ state: string }>(
          platformApiClientArchived("POST", "/api/workflow-runs/control", {
            body: { jobId: job.jobId, action },
          }),
        );
        setNotice(`${action} for ${job.jobId}: ${result.state}.`);
        await load();
        onRan?.();
      } catch (error) {
        setNotice(`${action} refused for ${job.jobId}: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setBusy(null);
      }
    },
    [load, onRan],
  );

  // #3540 frontier-stage management, re-homed (#7523): stop /
  // resume / cancel ONE stage inside the feedsrc chain's run
  // through the same control door as every row verb — no second
  // door, no per-family route.
  const stageControl = useCallback(
    async (job: WorkflowJobRow, action: "stage_pause" | "stage_resume" | "stage_cancel", stage: string) => {
      setBusy(`${action}:${job.jobId}`);
      setNotice(null);
      try {
        const result = await apiTyped<{ state: string }>(
          platformApiClientArchived("POST", "/api/workflow-runs/control", {
            body: { jobId: job.jobId, action, stage },
          }),
        );
        setNotice(`feedsrc chain "${job.jobId}" ${action} (${stage}) dispatched: ${result.state}.`);
        await load();
        onRan?.();
      } catch (error) {
        setNotice(`Failed to ${action} feedsrc chain "${job.jobId}": ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        setBusy(null);
      }
    },
    [load, onRan],
  );

  const openOutput = useCallback(async (job: WorkflowJobRow) => {
    if (!job.providerId) return;
    setNotice(null);
    try {
      setOutput(await fetchFeedArtifact(job.providerId));
    } catch (error) {
      setOutput(null);
      setNotice(`Output read refused for ${job.jobId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, []);

  if (jobs === null) {
    return <Notice tone="neutral" density="compact">Loading jobs…</Notice>;
  }

  const columns: TableColumn<WorkflowJobRow>[] = [
    {
      key: "job",
      header: "Job",
      render: (j) => (
        <Stack gap="0">
          <span>{j.name}</span>
          <span className="ui-meta-sm">{j.jobId}</span>
          <span className="ui-meta-sm">
            {[j.family, j.providerId, j.dataset, j.universeLabel].filter(Boolean).join(" · ")}
          </span>
          {j.consumers.length > 0 && (
            <span className="ui-meta-sm">{`consumers: ${j.consumers.join(", ")}`}</span>
          )}
        </Stack>
      ),
    },
    {
      key: "state",
      header: "State",
      render: (j) => (
        <Badge tone={j.stuck ? "warning" : stateTone(j.state)} size="sm">
          {stuckJobLabel(j) ?? j.state}
        </Badge>
      ),
    },
    {
      key: "lastRun",
      header: "Last run",
      render: (j) =>
        j.lastRun ? (
          <Stack gap="0">
            <span>{`${j.lastRun.status} · ${fmtDataProviderTime(j.lastRun.finishedAt)}`}</span>
            {j.lastRun.requested !== null && (
              <span className="ui-meta-sm">{`${j.lastRun.received ?? "—"}/${j.lastRun.requested} rows`}</span>
            )}
            {(j.chain?.lastRunTrigger || j.chain?.lastRunKind) && (
              <span className="ui-meta-sm">{[j.chain.lastRunTrigger, j.chain.lastRunKind].filter(Boolean).join(" · ")}</span>
            )}
            {j.lastRun.descriptor && <span className="ui-meta-sm">{j.lastRun.descriptor}</span>}
            {j.lastRun.codedError && <span className="ui-danger">{j.lastRun.codedError}</span>}
          </Stack>
        ) : (
          <span>Never run</span>
        ),
    },
    {
      // #3540/#4774: the feedsrc chain roll-up — per-stage states +
      // the current frontier, named "feedsrc" (never an ambiguous
      // "the pipeline"). A never-run chain still shows its frontier
      // (from its stage jobs' own runs); jobs that are not composed
      // chains record their stages per run, in the ledger detail.
      key: "stages",
      header: "Stages",
      render: (j) => {
        if (!j.chain) return <span className="ui-meta-sm">Per run, in Runs detail</span>;
        const frontierStage = j.chain.frontier
          ? j.chain.stages.find((s) => s.stage === j.chain!.frontier)
          : undefined;
        return (
          <Stack gap="0">
            <span>{j.chain.label}</span>
            <span className="ui-meta-sm">
              {j.chain.stages.map((s) => `${s.stage}: ${s.status}`).join(" · ")}
            </span>
            {j.chain.frontier && <span className="ui-meta-sm">{`Frontier: ${j.chain.frontier}`}</span>}
            {frontierStage?.error && <span className="ui-danger">{frontierStage.error}</span>}
            {j.chain.lastError && <span className="ui-danger">{j.chain.lastError}</span>}
          </Stack>
        );
      },
    },
    {
      key: "output",
      header: "Output",
      render: (j) =>
        j.output ? (
          <Stack gap="0">
            <span>{`${j.output.rowsPersisted ?? "—"} rows persisted`}</span>
            <span className="ui-meta-sm">
              {`${jobAgeLabel(j.output.ageSeconds)}${j.output.stale ? " · STALE" : ""}`}
            </span>
          </Stack>
        ) : (
          <span className="ui-meta-sm">No persisted output yet.</span>
        ),
    },
    {
      key: "schedule",
      header: "Schedule (SupraTik)",
      render: (j) => (
        <Stack gap="0">
          <span className="ui-meta-sm">
            {j.schedule
              ? j.schedule.enabled
                ? `enabled · ${j.schedule.interval ?? j.schedule.cron ?? "declared"}`
                : "disabled"
              : "Schedule: unknown"}
          </span>
          {j.nextScheduledRun && (
            <span className="ui-meta-sm">{`Next run ${fmtDataProviderTime(j.nextScheduledRun)}`}</span>
          )}
        </Stack>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (j) => (
        <Flex gap="2" wrap>
          <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => { setRunJobId(j.jobId); setInputs({}); }}>
            Run
          </Button>
          {(j.state === "running" || j.state === "queued") && (
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void control(j, "pause")}>Pause</Button>
          )}
          {j.state === "paused" && (
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void control(j, "resume")}>Resume</Button>
          )}
          {(j.state === "running" || j.state === "queued" || j.state === "paused") && (
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void control(j, "cancel")}>Cancel</Button>
          )}
          {(j.state === "completed" || j.state === "failed" || j.state === "cancelled") && (
            <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void control(j, "retry")}>Retry</Button>
          )}
          {(() => {
            const frontierStage = j.chain?.frontier
              ? j.chain.stages.find((s) => s.stage === j.chain!.frontier)
              : undefined;
            if (!frontierStage) return null;
            return (
              <>
                {frontierStage.status === "running" && (
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void stageControl(j, "stage_pause", frontierStage.stage)}>{`Pause ${frontierStage.stage}`}</Button>
                )}
                {frontierStage.status === "stopped" && (
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void stageControl(j, "stage_resume", frontierStage.stage)}>{`Resume ${frontierStage.stage}`}</Button>
                )}
                {frontierStage.status !== "completed" && frontierStage.status !== "cancelled" && frontierStage.status !== "not-run" && (
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => void stageControl(j, "stage_cancel", frontierStage.stage)}>{`Cancel ${frontierStage.stage}`}</Button>
                )}
              </>
            );
          })()}
          {j.family === "feed" && !j.chain && j.providerId && (
            <Button size="sm" variant="secondary" onClick={() => void openOutput(j)}>Output</Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => navigateToTab("workflow-catalog", "define")}>
            Definition
          </Button>
        </Flex>
      ),
    },
  ];

  return (
    <Stack gap="2">
      {notice && <Notice tone="info" density="compact">{notice}</Notice>}
      {loadError && (
        <Notice tone="warning" density="compact" title="Jobs catalogue unavailable">
          {`The read failed: ${loadError}`}
        </Notice>
      )}
      <Flex gap="2" align="center" wrap>
        <PillGroup
          size="sm"
          ariaLabel="Filter jobs by family"
          options={[
            { id: "all", label: "All jobs" },
            ...families.map((f) => ({ id: f, label: f === "feed" ? "Feeds" : f })),
          ]}
          value={family}
          onChange={setFamily}
        />
        <Select label="Data provider" value={provider} onChange={(e) => setProvider(e.target.value)}>
          <option value="">All providers</option>
          {providers.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </Select>
        <TextInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search job id, name, or dataset"
          aria-label="Search jobs"
          size="sm"
        />
        <Button size="sm" variant="secondary" onClick={() => void load()}>Refresh</Button>
        <span className="ui-meta-sm">{`${visible.length} of ${jobs.length} jobs`}</span>
      </Flex>
      <Table
        columns={columns}
        rows={visible}
        rowKey={(j) => j.jobId}
        caption="Every seeded job — run, control, and status in one place"
      />
      {output && (
        <Card>
          <CardHeader
            title={`Output — ${output.jobId}`}
            subtitle={`${output.preview.dataset} · ${output.preview.rows} rows · as of ${fmtDataProviderTime(output.asOf)}`}
          />
          <Stack gap="2">
            <Flex gap="2" wrap>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  downloadTextFile(
                    `${output.jobId}-${output.preview.dataset}-preview.json`,
                    JSON.stringify(output.preview.sample, null, 2),
                    "application/json",
                  )
                }
              >
                Download JSON
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setOutput(null)}>Close</Button>
            </Flex>
            <pre className="ui-meta-sm">{JSON.stringify(output.preview.sample, null, 2)}</pre>
          </Stack>
        </Card>
      )}
      <Notice tone="neutral" density="compact" title="Schedules live in SupraTik">
        Job schedules are managed in one place only — the Schedules page, with its feeds filter.
        This page shows schedules read-only and carries no schedule controls.
        <Flex gap="2" wrap>
          <Button size="sm" variant="secondary" onClick={() => navigateToTab("schedules")}>
            Open Schedules
          </Button>
        </Flex>
      </Notice>
      <Notice tone="neutral" density="compact" title="Replay and the consumer graph">
        Output is the bounded preview of the persisted copy. Replay is blocked by the engine’s
        workflow-id lookup (issue 6058). Consumers are the catalog declaration; the validated graph is
        issue 6049.
      </Notice>
      <Modal
        open={runTarget !== null}
        onClose={() => setRunJobId(null)}
        title={runTarget ? `Run ${runTarget.name}` : "Run job"}
      >
        {runTarget && (
          <Stack gap="2">
            <Select
              label="Job"
              value={runTarget.jobId}
              onChange={(e) => { setRunJobId(e.target.value); setInputs({}); }}
            >
              {jobs.map((j) => (
                <option key={j.jobId} value={j.jobId}>{`${j.name} (${j.jobId})`}</option>
              ))}
            </Select>
            {runTarget.runInputs.length === 0 && (
              <span className="ui-meta-sm">This job declares no run inputs; its seeded definition runs as declared.</span>
            )}
            {runTarget.runInputs.map((field) =>
              field.type === "select" ? (
                <Select
                  key={field.name}
                  label={field.label}
                  value={inputs[field.name] ?? ""}
                  onChange={(e) => setInputs((prev) => ({ ...prev, [field.name]: e.target.value }))}
                >
                  <option value="">Job default</option>
                  {field.options.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </Select>
              ) : (
                <TextInput
                  key={field.name}
                  label={field.label}
                  type={field.type === "number" ? "number" : "text"}
                  value={inputs[field.name] ?? ""}
                  onChange={(e) => setInputs((prev) => ({ ...prev, [field.name]: e.target.value }))}
                />
              ),
            )}
            <Flex gap="2" wrap>
              <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => void run()}>
                Run now
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setRunJobId(null)}>Close</Button>
            </Flex>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
