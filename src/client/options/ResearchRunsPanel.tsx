/**
 * Issue #319 — ResearchRunsPanel: the ONE research-run surface (amendment 2).
 *
 * One set of components for both run types:
 * - filter editor bound to the typed config API (GET/POST /api/research/settings)
 * - run controls (manual "Run now"; §9 evaluation of a published run)
 * - run-detail / trade-card view (ranked table, scenarios, falsification,
 *   pre-mortem, watchlist, rejected-with-reasons)
 * Scheduled runs surface in the SAME views, labeled by trigger source
 * (manual | scheduled). No separate scheduled-run UI. Fleet-wide report
 * browsing belongs to the Reports tab (#318).
 *
 * READ-ONLY: no order path exists from this panel. Research only.
 */
import type { BrokerEnvironment } from "../brokerEnvironment";
import React, { useCallback, useEffect, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  DetailCard,
  EmptyState,
  Flex,
  Notice,
  PageSection,
  Select,
  SmallHeader,
  Stack,
  Table,
  TextInput,
  type TableColumn,
} from "../components/ui";
import { navigateToTab } from "../router";
import { apiFetch } from "../apiFetch";
import { platformApiClient } from "../v2/apiClient";
import { defaultTradingMode } from "../../trading/client";
import { readTenantProvidersState } from "../tenantProviders";
import { ScheduledOptionsRunForm } from "./ScheduledOptionsRunForm";
import { AutonomousOptionsRuns } from "./AutonomousOptionsRuns";
import { ScreeningActivityPanel } from "./ScreeningActivityPanel";
import { elapsedMsForStage } from "./researchStageElapsed";

/**
 * Issue #5917 — per-stage control for the run on screen.
 *
 * The six stages and their statuses come from the run's own stage read
 * (`GET /research/runs/:runId/stages`); the actions post the engine-backed
 * route (`POST /research/runs/:runId/stages/:stageId` with an op). Which
 * action a stage offers is gated by its recorded status — the server stays
 * the authority, so a refusal is rendered, never swallowed.
 */
const STAGE_ACTIONS: Record<string, Array<{ op: string; label: string }>> = {
  pending: [{ op: "run", label: "Run" }, { op: "cancel", label: "Cancel" }],
  running: [{ op: "stop", label: "Stop" }, { op: "cancel", label: "Cancel" }],
  stopped: [{ op: "resume", label: "Resume" }, { op: "cancel", label: "Cancel" }],
  // Issue #6362 — two settled-stage verbs, deliberately different: `rerun`
  // re-executes the stage inside THIS run (continuing it), while `replay`
  // mints a NEW run holding just that stage, from the run's recorded input,
  // and leaves this run's records untouched (#6400).
  completed: [
    { op: "rerun", label: "Re-run" },
    { op: "replay", label: "Replay" },
  ],
  failed: [
    { op: "rerun", label: "Re-run" },
    { op: "replay", label: "Replay" },
  ],
};

/**
 * Issue #5975 (UX slice, #6289) — what the next run will execute, as the
 * server describes it (`GET /api/research/settings` → `execution`).
 *
 * Every list here comes from the response: the six stages, the four axes, the
 * venue catalogue, the deployment default and the effective merge. The panel
 * holds no stage list, no axis list and no broker literal of its own.
 */
interface StageModesView {
  [stage: string]: { [axis: string]: string };
}

interface ResearchExecutionView {
  stages: string[];
  axes: string[];
  deploymentModes: StageModesView;
  deploymentErrors: string[];
  effectiveModes: StageModesView;
  modeSources: { [stage: string]: { [axis: string]: "stored" | "deployment" } };
  /** Issue #6466 parts 3–4 — the dispatch settlement wait and the per-stage limits, as the server describes them. */
  settlementWaitMs?: {
    deploymentMs: number;
    errors: string[];
    effectiveMs: number;
    source: "stored" | "deployment";
  };
  stageTimeouts?: {
    effective: { [stage: string]: number };
    sources: { [stage: string]: "stored" | "deployment" };
    errors: string[];
  };
  stageRetryBuckets?: {
    effective: { [stage: string]: string };
    sources: { [stage: string]: "stored" | "deployment" };
    errors: string[];
  };
  venues: {
    brokers: string[];
    modes: string[];
    defaultBrokerId: string | null;
    defaultMode: string | null;
    defaultsError: string | null;
  };
}

/**
 * Issue #6034 — one stage row, as the read contract states it. Every field
 * comes from `GET /research/runs/:runId/stages`; the client invents none.
 */
interface ResearchStageRowView {
  stageId: string;
  status: string;
  startedAt?: string | null;
  endedAt?: string | null;
  durationMs?: number | null;
  unitCount?: number;
  failedUnitCount?: number;
  result?: { descriptor: string } | null;
  resultReason?: string;
  /** Issue #6378 — the persisted step output, present only when the read was asked for it. */
  output?: unknown;
  /** Issue #6355 — the persisted step output's own status verb (e.g. "not_configured"). */
  stepStatus?: string | null;
}

function ResearchStageControl({
  runId,
  userLogin,
  onAfterAction,
  onStages,
}: {
  runId: string | null;
  userLogin?: string;
  onAfterAction?: () => void;
  /** Issue #6034 — the stage list as the read answered it, for the page's KPI. */
  onStages?: (stageIds: string[]) => void;
}) {
  const [rows, setRows] = useState<ResearchStageRowView[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  // Issue #6466 part 2 — the workflow instance carrying the run (stamped at
  // dispatch) and when it started; null when the run never dispatched through
  // the workflow residency. Shown above the stage rows so an idle run is
  // identifiable, not a blank.
  const [workflowInstanceId, setWorkflowInstanceId] = useState<string | null>(null);
  const [runStartedAt, setRunStartedAt] = useState<string | null>(null);
  // Issue #6466 part 1 — the clock a running stage's elapsed time ticks
  // against. It advances once a second while any row is running; the elapsed
  // itself is computed from the already-read `startedAt`, so no new polling
  // loop is needed.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const anyRunning = rows.some((row) => row.status === "running");
  useEffect(() => {
    if (!anyRunning) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [anyRunning]);
  // Issue #6378 — the stage whose output is open, and the outputs read so
  // far. An absent entry means "not read yet"; null means "read, none
  // recorded" — the two are never conflated, so the panel never claims a
  // stage has no output before it asked.
  const [openOutput, setOpenOutput] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<Record<string, unknown>>({});
  const [outputBusy, setOutputBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!runId) return;
    try {
      const data = readTypedBody(
        await platformApiClient.GET("/api/research/runs/{runId}/stages", {
          params: { path: { runId } },
          headers: hdrs(userLogin),
        }),
      );
      const next = Array.isArray(data.stages) ? (data.stages as unknown as ResearchStageRowView[]) : [];
      setRows(next);
      setWorkflowInstanceId(data.workflowInstanceId ?? null);
      setRunStartedAt(data.runStartedAt ?? null);
      onStages?.(next.map((row) => row.stageId));
      setMsg("");
    } catch (err) {
      setMsg(`Stage status unavailable: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [runId, userLogin, onStages]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (stageId: string, op: string) => {
    if (!runId) return;
    setBusy(`${stageId}:${op}`);
    setMsg("");
    try {
      const data = readTypedBody(
        await platformApiClient.POST("/api/research/runs/{runId}/stages/{stageId}", {
          params: { path: { runId, stageId } },
          headers: hdrs(userLogin),
          body: { op },
        }),
      );
      // Issue #6362 — a replay is a NEW run, so the confirmation names it;
      // otherwise the panel would report "done" with no way to tell the
      // operator that a second execution now exists.
      setMsg(
        op === "replay"
          ? `${stageId}: replayed as new run ${data.engineRunId ?? "(unreported)"} — this run's own records are untouched.`
          : `${stageId}: ${data.stage?.status ?? "done"}.`,
      );
      await load();
      onAfterAction?.();
    } catch (err) {
      setMsg(`${stageId} ${op} refused: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  /**
   * Issue #6378 — read one stage's output through the same stage route
   * (`?includeOutput=<stageId>`), once per stage. The toggle closes without a
   * fetch; a re-open reuses the read (a stage's output is immutable once
   * written — a re-run produces a new run id, not a new artifact value).
   */
  const toggleOutput = async (stageId: string) => {
    if (!runId) return;
    if (openOutput === stageId) {
      setOpenOutput(null);
      return;
    }
    setOpenOutput(stageId);
    if (Object.prototype.hasOwnProperty.call(outputs, stageId)) return;
    setOutputBusy(stageId);
    setMsg("");
    try {
      const data = readTypedBody(
        await platformApiClient.GET("/api/research/runs/{runId}/stages", {
          params: { path: { runId }, query: { includeOutput: stageId } },
          headers: hdrs(userLogin),
        }),
      );
      const row = (data.stages ?? []).find((stage) => stage.stageId === stageId);
      setOutputs((prev) => ({ ...prev, [stageId]: row?.output ?? null }));
    } catch (err) {
      setMsg(`Stage output unavailable: ${err instanceof Error ? err.message : String(err)}`);
      setOpenOutput(null);
    } finally {
      setOutputBusy(null);
    }
  };

  if (!runId) return null;
  return (
    <DetailCard title="Stage control">
      <Stack gap="2">
        {rows.length === 0 && <span className="ui-meta-sm">No stages recorded for this run yet.</span>}
        {workflowInstanceId && (
          <span className="ui-meta-sm">
            {`Workflow instance ${workflowInstanceId}${runStartedAt ? ` · started ${new Date(runStartedAt).toLocaleString()}` : ""}`}
          </span>
        )}
        {rows.map((row) => (
          <React.Fragment key={row.stageId}>
          <Flex gap="2" align="center" wrap={true}>
            <Badge tone={row.status === "failed" ? "danger" : row.status === "running" ? "info" : "neutral"} size="sm">
              {row.status}
            </Badge>
            <span className="ui-meta-sm">{row.stageId}</span>
            {(() => {
              // Issue #6466 part 1 — every stage shows its elapsed time:
              // finished shows the recorded duration, running ticks live
              // from startedAt, timed-out/failed shows start-to-end. A
              // stage that never started shows nothing — never an invented 0.
              const elapsed = elapsedMsForStage(row, nowMs);
              return elapsed === null ? null : (
                <span className="ui-meta-sm">{elapsed} ms</span>
              );
            })()}
            {typeof row.unitCount === "number" && row.unitCount > 0 && (
              <span className="ui-meta-sm">
                {row.failedUnitCount ?? 0}/{row.unitCount} units
              </span>
            )}
            {row.result?.descriptor ? (
              <span className="ui-meta-sm">
                Result: <code>{row.result.descriptor}</code>
              </span>
            ) : row.resultReason ? (
              <span className="ui-meta-sm">No result ({row.resultReason})</span>
            ) : null}
            {(STAGE_ACTIONS[row.status] ?? []).map((action) => (
              <Button
                key={action.op}
                variant="secondary"
                size="sm"
                loading={busy === `${row.stageId}:${action.op}`}
                disabled={busy !== null}
                onClick={() => void act(row.stageId, action.op)}
              >
                {action.label}
              </Button>
            ))}
            {/* Issue #6378 — the stage's output, inline: the operator who
                wants to SEE what a stage produced no longer has to download
                a file and open it elsewhere. */}
            <Button
              variant="secondary"
              size="sm"
              loading={outputBusy === row.stageId}
              onClick={() => void toggleOutput(row.stageId)}
              title="Show what this stage produced, inline"
            >
              {openOutput === row.stageId ? "Hide output" : "View output"}
            </Button>
          </Flex>
          {openOutput === row.stageId && (
            outputBusy === row.stageId ? (
              <span className="ui-meta-sm">Reading the stage output…</span>
            ) : (
              <StageOutputView
                output={Object.prototype.hasOwnProperty.call(outputs, row.stageId) ? outputs[row.stageId] : null}
                stepStatus={row.stepStatus ?? null}
              />
            )
          )}
          </React.Fragment>
        ))}
        {msg && <Notice tone="info" density="compact" variant="strip" title="Stage control">{msg}</Notice>}
      </Stack>
    </DetailCard>
  );
}


/**
 * Issue #6378 — one value of a stage's output. Records render as tables
 * (headers from the record's own keys, so a zero-row artifact still shows its
 * columns), scalars as text, nested objects as key/value rows. Bounded on
 * purpose: the first 50 rows and 12 columns are shown, and anything beyond is
 * named as truncated rather than silently dropped.
 */
function outputCellText(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value.length > 400 ? `${value.slice(0, 400)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const json = JSON.stringify(value);
  return json.length > 400 ? `${json.slice(0, 400)}…` : json;
}

const OUTPUT_ROW_CAP = 50;
const OUTPUT_COLUMN_CAP = 12;

function StageOutputValue({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined) return <span className="ui-meta-sm">—</span>;
  if (typeof value !== "object") return <span className="ui-meta-sm">{outputCellText(value)}</span>;
  if (Array.isArray(value)) {
    const records = value.filter(
      (row) => row && typeof row === "object" && !Array.isArray(row),
    ) as Array<Record<string, unknown>>;
    if (value.length === 0) {
      return <span className="ui-meta-sm">0 rows recorded</span>;
    }
    if (records.length === value.length) {
      const columns = Array.from(new Set(records.flatMap((row) => Object.keys(row)))).slice(0, OUTPUT_COLUMN_CAP);
      const shown = records.slice(0, OUTPUT_ROW_CAP);
      return (
        <Stack gap="1">
          <Table
            columns={columns.map((key) => ({
              key,
              header: key,
              render: (row: Record<string, unknown>) => (
                <span className="ui-meta-sm">{outputCellText(row[key])}</span>
              ),
            }))}
            rows={shown}
            rowKey={(row) => String(shown.indexOf(row))}
            caption={`${records.length} row${records.length === 1 ? "" : "s"}${records.length > shown.length ? ` — first ${shown.length} shown` : ""}`}
          />
          {records.length > shown.length && (
            <span className="ui-meta-sm">
              {records.length - shown.length} more rows not shown — download the artifact for the full set.
            </span>
          )}
        </Stack>
      );
    }
    return <span className="ui-meta-sm">{value.map(outputCellText).join(" · ")}</span>;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (depth >= 2) return <span className="ui-meta-sm">{outputCellText(value)}</span>;
  return (
    <Stack gap="1">
      {entries.map(([key, nested]) => (
        <Stack key={key} gap="1">
          <span className="ui-meta-sm"><code>{key}</code></span>
          <StageOutputValue value={nested} depth={depth + 1} />
        </Stack>
      ))}
    </Stack>
  );
}

/**
 * Issue #6378 — a stage's output, rendered inline. What the engine persisted
 * is what renders; nothing is summarized on the stage's behalf. A stage whose
 * step recorded a status verb (e.g. `not_configured`, #6355) names it above
 * the artifact, and a stage with no artifact says exactly that.
 */
export function StageOutputView({ output, stepStatus }: { output: unknown; stepStatus?: string | null }) {
  if (output === null || output === undefined) {
    return (
      <Notice tone="neutral" density="compact">
        No output artifact was recorded for this stage.
      </Notice>
    );
  }
  const status =
    stepStatus ??
    (output && typeof output === "object" && !Array.isArray(output)
      ? (output as Record<string, unknown>).status
      : null);
  return (
    <Stack gap="1">
      {typeof status === "string" && status.length > 0 && (
        <span className="ui-meta-sm">
          Stage output status: <code>{status}</code>
        </span>
      )}
      <StageOutputValue value={output} />
    </Stack>
  );
}

interface ResearchRunsPanelProps {
  activeEnv: BrokerEnvironment;
  userLogin?: string;
  onSendPrompt?: (prompt: string) => void;
  /**
   * Issue #6034 — the stage vocabulary as the run read answered it, so the
   * page's KPI and badge name the stages the engine actually reported
   * instead of a literal list.
   */
  onStages?: (stageIds: string[]) => void;
}

type TriggerSource = "manual" | "scheduled";

interface ScenarioView {
  label: string;
  underlying: number;
  pnlPerUnit: number;
  pnlTotal: number;
}

interface TradeCardView {
  rank: number;
  symbol: string;
  outlook: string;
  thesis: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  falsification: {
    whyMarketWrong: string;
    resolutionTrigger: string;
    horizon: string;
    contradictingEvidence: string[];
    invalidation: string;
    whyThisStructure: string;
  };
  falsificationWarnings: string[];
  premortem: { assumedFailure: string; causes: { category: string; description: string }[] };
  structure: string;
  legs: { optionType: string; strike: number; expiry: string; dte: number; bid: number; ask: number; quantity: number }[];
  economics: { netDebit: number; netCredit: number; maxLoss: number; maxGain: number | null; breakevens: number[] };
  pmcc?: { maxProfit: number; maxLoss: number; netDebit: number; maxProfitSpot: number } | null;
  scenarios: ScenarioView[];
  entryCondition: string;
  invalidation: string;
  contractualMaxLoss: number;
  feesNote: string;
  limitations: string[];
  sources: string[];
  score: number;
}

interface ReportView {
  runId: string;
  trigger: TriggerSource;
  createdAt: string;
  rulesVersion: string;
  summary: string;
  ideas: TradeCardView[];
  watchlist: { symbol: string; outlook: string; thesis: string; structure: string; reason: string; triggerCondition: string }[];
  rejected: { symbol: string; outlook: string; structure: string; gate: string; reason: string }[];
  stats: { qualified: number; watchlist: number; rejected: number; unverified: number; durationMs: number };
  configSnapshot: Record<string, unknown>;
}

interface RunSummaryView {
  runId: string;
  trigger: TriggerSource;
  createdAt: string;
  ideas: number;
  watchlist: number;
  rejected: number;
  summary: string;
}

const CONFIG_FIELDS: {
  key: string;
  label: string;
  type: "number" | "boolean" | "string" | "select";
  hint: string;
}[] = [
  { key: "marketCapMin", label: "Min market cap ($)", type: "number", hint: "Spec default $5B for companies." },
  { key: "maxIdeas", label: "Max qualified ideas", type: "number", hint: "Spec: up to five." },
  {
    key: "universe",
    label: "Universe",
    type: "select",
    hint: "Screening universe — resolved from the listings directory by market-cap rank.",
  },
  { key: "quoteFreshnessSeconds", label: "Quote freshness (s)", type: "number", hint: "Option quote max age (quote-quality gate)." },
  { key: "maxSpreadPct", label: "Max spread (% of mid)", type: "number", hint: "Quote-quality gate threshold." },
  { key: "minOptionVolume", label: "Min option volume", type: "number", hint: "Activity threshold." },
  { key: "minOpenInterest", label: "Min open interest", type: "number", hint: "Activity threshold." },
  { key: "minDte", label: "Min DTE", type: "number", hint: "Minimum days to expiry per leg." },
  { key: "assignmentRiskDte", label: "Assignment-risk DTE", type: "number", hint: "Short-leg DTE at or below which early-assignment risk is flagged." },
  { key: "dividendYield", label: "Dividend yield", type: "number", hint: "Underlying dividend-yield assumption used by option pricing." },
  { key: "maxChainsPerRun", label: "Max option chains per run", type: "number", hint: "Caps option-chain pulls in one OODA run." },
  { key: "oodaMaxIterations", label: "Max OODA iterations", type: "number", hint: "Maximum candidate-loop iterations per OODA run." },
  { key: "ownershipStrategiesAllowed", label: "Allow cash-secured puts / covered calls", type: "boolean", hint: "Spec default OFF — needs explicit permission." },
  { key: "pmccEnabled", label: "Enable PMCC analysis", type: "boolean", hint: "Spec: optional PMCC analysis." },
  { key: "autoEmail", label: "Email report after run", type: "boolean", hint: "Off by default." },
  { key: "emailTo", label: "Report email recipient", type: "string", hint: "Empty = no email." },
];

/**
 * Issue #5625 — parse a response as JSON only when it is JSON.
 *
 * `POST /api/research/run` used to answer a bare-text 401 (`Unauthorized`)
 * from the generic `/api/*` forwarder. `res.json()` on that body throws
 * `Unexpected token 'U', "Unauthorized" is not valid JSON`, and the panel
 * rendered the parser's message as the failure reason. A 401 is now stated
 * as a session problem; any other non-JSON body is stated as `HTTP <n>` plus
 * the first line, so the next mis-typed gate is diagnosable from the UI.
 *
 * Typed-client twin of the old readJson: the same error mapping, but over
 * the already-parsed data/error the typed client returns instead of
 * re-reading the body (openapi-fetch consumes it). A 200 with no parsed
 * body is stated the same way readJson stated a non-JSON body.
 */

/**
 * Response-body reader for the one call that stays on apiFetch
 * (`runNow`, below): the 202 async-job contract (#3309, #5721)
 * needs apiFetch's transparent 202 polling, which the typed client
 * does not do — so this helper, and that one call, stay on the old
 * transport until the polling question is resolved (see the pin
 * test's ResearchRunsPanel guard). Every other call in this file
 * uses readTypedBody below.
 */
async function readJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") ?? "";
  if (res.status === 401) {
    throw new Error("Your session has expired — sign in again, then retry.");
  }
  if (!res.ok) {
    if (contentType.includes("application/json")) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `HTTP ${res.status}`);
    }
    const text = (await res.text().catch(() => "")).trim().split("\n")[0];
    throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 160)}` : ""}`);
  }
  if (!contentType.includes("application/json")) {
    const text = (await res.text().catch(() => "")).trim().split("\n")[0];
    throw new Error(`Expected JSON but got: ${text.slice(0, 160) || "(empty response)"}`);
  }
  return (await res.json()) as T;
}

function readTypedBody<T>(result: {
  data?: T;
  error?: unknown;
  response: Response;
}): T {
  const { data, error, response } = result;
  if (response.status === 401) {
    throw new Error("Your session has expired — sign in again, then retry.");
  }
  if (!response.ok) {
    const body = (typeof error === "object" && error !== null ? error : null) as { error?: string } | null;
    if (body?.error) throw new Error(body.error);
    if (typeof error === "string" && error.trim()) {
      const text = error.trim().split("\n")[0];
      throw new Error(`HTTP ${response.status}: ${text.slice(0, 160)}`);
    }
    throw new Error(`HTTP ${response.status}`);
  }
  if (data === undefined) {
    throw new Error("Expected JSON but got: (empty response)");
  }
  return data;
}

function hdrs(userLogin?: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(userLogin ? { "x-user-login": userLogin } : {}),
  };
}

function TriggerChip({ trigger }: { trigger: TriggerSource }) {
  return (
    <Badge tone={trigger === "scheduled" ? "info" : "warning"} size="sm">
      {trigger}
    </Badge>
  );
}

function TradeCardDetail({ card }: { card: TradeCardView }) {
  const [open, setOpen] = useState(false);
  const econ = card.economics;
  const debitCredit =
    econ.netDebit > 0 ? `debit $${econ.netDebit.toFixed(2)}` : `credit $${econ.netCredit.toFixed(2)}`;
  type LegRow = TradeCardView["legs"][number] & { _idx: number };
  type ScenarioRow = ScenarioView & { _idx: number };
  const legColumns: TableColumn<LegRow>[] = [
    { key: "side", header: "Side",
      render: (l) => (l.quantity > 0 ? `Long ${Math.abs(l.quantity)}` : `Short ${Math.abs(l.quantity)}`) },
    { key: "type", header: "Type", render: (l) => l.optionType },
    { key: "strike", header: "Strike", render: (l) => l.strike },
    { key: "expiry", header: "Expiry", render: (l) => `${l.expiry} (${l.dte}d)` },
    { key: "bidask", header: "Bid / Ask", render: (l) => `${l.bid.toFixed(2)} / ${l.ask.toFixed(2)}` },
  ];
  const scenarioColumns: TableColumn<ScenarioRow>[] = [
    { key: "scenario", header: "Scenario", render: (s) => s.label },
    { key: "underlying", header: "Underlying", render: (s) => s.underlying.toFixed(2) },
    { key: "pnlunit", header: "P&L / unit",
      render: (s) => (
        <Badge tone={s.pnlPerUnit >= 0 ? "success" : "danger"} size="xs">
          {s.pnlPerUnit.toFixed(2)}
        </Badge>
      ) },
    { key: "pnltotal", header: "P&L total",
      render: (s) => (
        <Badge tone={s.pnlTotal >= 0 ? "success" : "danger"} size="xs">
          {s.pnlTotal.toFixed(2)}
        </Badge>
      ) },
  ];
  return (
    <Card padding="sm">
      <Stack gap="2">
        <Flex justify="between" align="center">
          <strong>
            #{card.rank} {card.symbol} — {card.structure} ({debitCredit}, max loss ${card.contractualMaxLoss.toFixed(2)})
          </strong>
          <Button variant="secondary" size="sm" onClick={() => setOpen(!open)}>
            {open ? "Hide ▾" : "Details ▸"}
          </Button>
        </Flex>
        <div className="ui-meta">{card.thesis}</div>
        {open && (
          <Stack gap="2">
            <SmallHeader title="Legs (exact contracts)" />
            <Table
              columns={legColumns}
              rows={card.legs.map((l, i) => ({ ...l, _idx: i }))}
              rowKey={(row) => String(row._idx)}
            />
            <SmallHeader title="Economics (independently recomputed)" />
            <div>
              Max gain: {econ.maxGain === null ? "unbounded" : `$${econ.maxGain.toFixed(2)}`} · Breakevens:{" "}
              {econ.breakevens.length > 0 ? econ.breakevens.join(", ") : "—"}
              {card.pmcc && (
                <span>
                  {" "}· PMCC max profit (modeled, long-call residual value) ${card.pmcc.maxProfit.toFixed(2)} near{" "}
                  ${card.pmcc.maxProfitSpot.toFixed(2)}
                </span>
              )}
            </div>
            <SmallHeader title="Scenarios" />
            <Table
              columns={scenarioColumns}
              rows={card.scenarios.map((s, i) => ({ ...s, _idx: i }))}
              rowKey={(row) => String(row._idx)}
            />
            <div className="ui-meta-sm">{card.feesNote}</div>
            <SmallHeader title="Falsification (§4)" />
            <ul>
              <li><b>Why the market may be wrong:</b> {card.falsification.whyMarketWrong}</li>
              <li><b>Resolution:</b> {card.falsification.resolutionTrigger} ({card.falsification.horizon})</li>
              <li><b>Invalidation:</b> {card.falsification.invalidation}</li>
              <li><b>Why this structure:</b> {card.falsification.whyThisStructure}</li>
              {card.falsification.contradictingEvidence.map((e, i) => (
                <li key={i}><b>Counter-evidence:</b> {e}</li>
              ))}
            </ul>
            {card.falsificationWarnings.map((w, i) => (
              <Notice key={i} tone="warning">⚠ {w}</Notice>
            ))}
            <SmallHeader title="Pre-mortem (§7)" />
            <div className="ui-meta-sm">{card.premortem.assumedFailure}</div>
            <ul>
              {card.premortem.causes.map((c, i) => (
                <li key={i}><b>{c.category}:</b> {c.description}</li>
              ))}
            </ul>
            <SmallHeader title="Entry & limitations" />
            <div>{card.entryCondition}</div>
            <ul>
              {card.limitations.map((l, i) => (
                <li key={i} className="ui-meta-sm">{l}</li>
              ))}
            </ul>
            <div className="ui-meta-sm">Sources: {card.sources.join(", ")}</div>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

export function ResearchRunsPanel({
  activeEnv,
  userLogin,
  onSendPrompt,
  onStages,
}: ResearchRunsPanelProps) {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  /** Issue #6032 — the accepted universes, served with the settings. */
  const [universes, setUniverses] = useState<string[]>([]);
  /** Issue #5975 — the execution description served with the settings. */
  const [execution, setExecution] = useState<ResearchExecutionView | null>(null);
  /** Issue #5975 — per-stage mode overrides being edited; empty = inherit. */
  const [modeDraft, setModeDraft] = useState<StageModesView>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [report, setReport] = useState<ReportView | null>(null);
  const [history, setHistory] = useState<RunSummaryView[]>([]);
  const [running, setRunning] = useState(false);
  // Issue #5912 — the venue/mode this run names; empty = the configured default.
  const [brokerId, setBrokerId] = useState("");
  const [mode, setMode] = useState("");
  const [runMsg, setRunMsg] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const data = readTypedBody(
        await platformApiClient.GET("/api/research/settings", { headers: hdrs(userLogin) }),
      );
      if (Array.isArray(data.universes) && data.universes.length > 0) {
        setUniverses(data.universes);
      }
      if (data.execution) setExecution(data.execution as ResearchExecutionView);
      if (data.config) {
        setConfig(data.config);
        const d: Record<string, string> = {};
        for (const [k, v] of Object.entries(data.config)) {
          // Issue #5975 — stageModes is an object edited by the execution
          // editor below, never a stringified filter field.
          if (k === "stageModes") continue;
          d[k] = v === null || v === undefined ? "" : String(v);
        }
        setDraft(d);
        const stored = (data.config.stageModes ?? {}) as StageModesView;
        const seeded: StageModesView = {};
        for (const [stage, axes] of Object.entries(stored)) {
          seeded[stage] = { ...axes };
        }
        setModeDraft(seeded);
      }
    } catch {
      /* panel falls back to server defaults */
    }
  }, [userLogin]);

  const loadLatest = useCallback(async () => {
    try {
      const data = readTypedBody(
        await platformApiClient.GET("/api/research/latest", { headers: hdrs(userLogin) }),
      );
      if (data.latest) setReport(data.latest as ReportView);
    } catch {
      /* empty */
    }
  }, [userLogin]);

  const loadHistory = useCallback(async () => {
    try {
      const data = readTypedBody(
        await platformApiClient.GET("/api/research/history", { headers: hdrs(userLogin) }),
      );
      if (Array.isArray(data.history)) setHistory(data.history as unknown as RunSummaryView[]);
    } catch {
      /* empty */
    }
  }, [userLogin]);

  useEffect(() => {
    void loadConfig();
    void loadLatest();
    void loadHistory();
  }, [loadConfig, loadLatest, loadHistory]);

  const save = async () => {
    setSaving(true);
    setSaveMsg("");
    try {
      const patch: Record<string, unknown> = {};
      for (const f of CONFIG_FIELDS) {
        const raw = (draft[f.key] ?? "").trim();
        if (f.type === "boolean") patch[f.key] = raw === "1" || raw.toLowerCase() === "true";
        else if (f.type === "number") patch[f.key] = raw === "" ? null : Number(raw);
        else patch[f.key] = raw;
      }
      // Issue #5975 — the per-stage modes ride the same payload: an empty
      // axis is omitted so the deployment default (or the job mode) governs,
      // never an empty string. The server validates the names it is given.
      const stageModes: StageModesView = {};
      for (const [stage, axes] of Object.entries(modeDraft)) {
        const kept: Record<string, string> = {};
        for (const [axis, value] of Object.entries(axes ?? {})) {
          const trimmed = String(value ?? "").trim();
          if (trimmed !== "") kept[axis] = trimmed;
        }
        if (Object.keys(kept).length > 0) stageModes[stage] = kept;
      }
      patch.stageModes = stageModes;
      const { data, error, response } = await platformApiClient.POST("/api/research/settings", {
        headers: hdrs(userLogin),
        body: patch,
      });
      // Issue #5975 (UX slice) — a validation refusal is a 400 carrying
      // `errors`, not a transport failure: read the body first so the
      // validator's own words (stage/axis named) are what the operator sees,
      // and nothing is ever claimed saved. Any other non-ok status still
      // states the HTTP failure, exactly as readJson did.
      const body = (response.ok ? data : error) as {
        config?: Record<string, unknown>;
        errors?: string[];
        error?: string;
      } | undefined;
      if (body && Array.isArray(body.errors) && body.errors.length > 0) {
        setSaveMsg(`Rejected: ${body.errors.join("; ")}`);
        return;
      }
      if (!response.ok) {
        throw new Error(body?.error ?? `HTTP ${response.status}`);
      }
      setSaveMsg("Saved — the next run embeds this filter snapshot.");
      // One read path: the refreshed response carries the stored config and
      // the effective merge, so the editor's inherit hints cannot go stale.
      void loadConfig();
    } catch (err) {
      setSaveMsg(`Save failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSaving(false);
    }
  };

  const runNow = async () => {
    setRunning(true);
    setRunMsg("Running research…");
    try {
      const selection = {
        ...(brokerId.trim() ? { brokerId: brokerId.trim() } : {}),
        ...(mode.trim() ? { mode: mode.trim() } : {}),
      };
      // #5721: this call stays on apiFetch — POST /api/research/run
      // can answer a 202 async-job receipt ({jobId, statusUrl}) under
      // the #3309 contract, and only apiFetch polls it through to the
      // completed job. The typed client does not poll; migrating this
      // call would surface "Failed: unknown error" on a 202. The
      // other 8 calls in this file are on the typed client.
      // Issue #7387: no CSRF header is attached — Hono's built-in csrf
      // middleware (origin-based) is the one mechanism.
      const res = await apiFetch("/api/research/run", {
        method: "POST",
        headers: { ...hdrs(userLogin), "Content-Type": "application/json" },
        body: JSON.stringify(selection),
      });
      const data = await readJson<{
        success?: boolean;
        error?: string;
        reason?: string;
        message?: string;
        report?: ReportView;
        reportId?: string;
        engineJobId?: string;
        storageMode?: string;
        cutoverMode?: string;
        stages?: Array<{ stageId: string; status: string }>;
      }>(res);
      if (data.success && data.report) {
        setReport(data.report);
        // Issue #6034 — the count is what the run reported, never a literal.
        const stageCount = Array.isArray(data.stages) ? data.stages.length : null;
        const stageSuffix = stageCount !== null ? ` · ${stageCount} stages` : "";
        const engineSuffix = data.engineJobId
          ? ` (${data.engineJobId} · ${data.cutoverMode ?? "engine"}/${data.storageMode ?? "durable"} · ${stageSuffix})`
          : "";
        setRunMsg(`Done — canonical report ${data.reportId ?? ""} stored${engineSuffix}.`);
        void loadHistory();
      } else {
        setRunMsg(`Failed: ${data.error ?? data.reason ?? data.message ?? "unknown error"}`);
      }
    } catch (err) {
      setRunMsg(`Failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  };

  const evaluate = async (runId: string) => {
    setRunMsg("Evaluating against later prices…");
    try {
      const data = readTypedBody(
        await platformApiClient.POST("/api/research/evaluate", {
          headers: hdrs(userLogin),
          body: { runId },
        }),
      );
      const evaluation = data.evaluation as { aggregates?: Record<string, unknown> } | undefined;
      setRunMsg(
        evaluation
          ? `Evaluated (rules pinned, original untouched): ${JSON.stringify(evaluation.aggregates)}`
          : "No evaluation returned."
      );
    } catch (err) {
      setRunMsg(`Evaluate failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <>
      <PageSection
        title="Autonomous Options Research"
        description="Read-only — no order entry from this panel"
      >
      <Stack gap="3">
      <Flex gap="2" wrap={true}>
        <Button onClick={() => void runNow()} disabled={running} loading={running}>
          {"Run research now"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            void loadConfig();
            void loadLatest();
            void loadHistory();
          }}
        >
          ↻ Refresh
        </Button>
        {/* Issue #5975 — the venue is a validated enum, not free text: the
            options come from the served catalogue (the same constants the
            route's resolver refuses by), and an empty value is the tenant
            default, stated in the option itself. Issue #6301: while the
            served execution description loads, the tenant default reads
            from the client one home (stored selection, else the
            vocabulary default) — never "unresolved". */}
        <Select
          aria-label="Broker / venue"
          value={brokerId}
          onChange={(e) => setBrokerId(e.target.value)}
        >
          <option value="">
            Tenant default ({execution?.venues.defaultBrokerId ?? readTenantProvidersState().brokerId})
          </option>
          {(execution?.venues.brokers ?? []).map((broker) => (
            <option key={broker} value={broker}>
              {broker}
            </option>
          ))}
        </Select>
        <Select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="">Tenant default ({execution?.venues.defaultMode ?? defaultTradingMode()})</option>
          {(execution?.venues.modes ?? []).map((venueMode) => (
            <option key={venueMode} value={venueMode}>
              {venueMode}
            </option>
          ))}
        </Select>
        <span className="ui-meta">
          {`Effective venue: ${brokerId.trim() || execution?.venues.defaultBrokerId || readTenantProvidersState().brokerId} · ${
            mode.trim() || execution?.venues.defaultMode || defaultTradingMode()
          } ${brokerId.trim() || mode.trim() ? "(explicit override)" : "(tenant default)"}`}
        </span>
        <Button onClick={() => setShowFilters(!showFilters)}>{showFilters ? "Hide filters" : "Edit filters"}</Button>
        {report && <Button onClick={() => void evaluate(report.runId)}>Evaluate this run (§9)</Button>}
        {onSendPrompt && (
          <Button onClick={() => onSendPrompt("Summarize the latest autonomous options research run")}>
            Ask about results
          </Button>
        )}
      </Flex>
      {runMsg && <Notice tone="info">{runMsg}</Notice>}

      <ResearchStageControl
        runId={report?.runId ?? history[0]?.runId ?? null}
        userLogin={userLogin}
        onAfterAction={() => void loadHistory()}
        {...(onStages ? { onStages } : {})}
      />

      {showFilters && config && (
        <DetailCard title="Filters & thresholds — every run embeds the effective snapshot">
          <Stack gap="2">
          {CONFIG_FIELDS.map((f) => (
            <Flex key={f.key} gap="2" align="center" wrap={true}>
              <span id={`rrf-${f.key}`}>{f.label}</span>
              {f.type === "boolean" ? (
                <Checkbox
                  aria-labelledby={`rrf-${f.key}`}
                  checked={(draft[f.key] ?? "") === "1" || (draft[f.key] ?? "").toLowerCase() === "true"}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.checked ? "1" : "0" })}
                />
              ) : f.type === "select" && f.key === "universe" && universes.length > 0 ? (
                <Select
                  aria-labelledby={`rrf-${f.key}`}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                >
                  {universes.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </Select>
              ) : (
                <TextInput
                  aria-labelledby={`rrf-${f.key}`}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              )}
              <span className="ui-meta-sm">{f.hint}</span>
            </Flex>
          ))}
          <Stack gap="2">
            <SmallHeader title="Stage execution modes — empty inherits the deployment default" />
            <p className="ui-meta">
              Each stage runs the deployment default or the job mode unless an axis is set here.
              The effective value a run resolves is shown under each box; a stored override wins
              per stage and per axis.
            </p>
            {execution && execution.deploymentErrors.length > 0 && (
              <Notice tone="danger">
                {`Deployment default ignored: ${execution.deploymentErrors.join("; ")}`}
              </Notice>
            )}
            {execution?.settlementWaitMs && (
              <span className="ui-meta">
                {`Settlement wait: ${execution.settlementWaitMs.effectiveMs} ms (${execution.settlementWaitMs.source}; deployment ${execution.settlementWaitMs.deploymentMs} ms). A dispatch waits this long for the engine run to settle before reporting a timeout.`}
              </span>
            )}
            {execution?.settlementWaitMs && execution.settlementWaitMs.errors.length > 0 && (
              <Notice tone="danger">
                {`Settlement wait carrier ignored: ${execution.settlementWaitMs.errors.join("; ")}`}
              </Notice>
            )}
            {execution?.stageTimeouts && execution.stageTimeouts.errors.length > 0 && (
              <Notice tone="danger">
                {`Stage timeouts carrier ignored: ${execution.stageTimeouts.errors.join("; ")}`}
              </Notice>
            )}
            {execution?.stageRetryBuckets && execution.stageRetryBuckets.errors.length > 0 && (
              <Notice tone="danger">
                {`Stage retry buckets carrier ignored: ${execution.stageRetryBuckets.errors.join("; ")}`}
              </Notice>
            )}
            {execution &&
              execution.stages.map((stage) => (
                <Card key={stage} padding="sm">
                  <Stack gap="2">
                    <span>{stage}</span>
                    {execution.stageTimeouts && (
                      <span className="ui-meta-sm">
                        {`Timeout: ${execution.stageTimeouts.effective[stage] ?? "—"} ms (${execution.stageTimeouts.sources[stage] ?? "deployment"}) · retry bucket: ${execution.stageRetryBuckets?.effective[stage] ?? "—"} (${execution.stageRetryBuckets?.sources[stage] ?? "deployment"})`}
                      </span>
                    )}
                    <Flex gap="2" wrap={true}>
                      {execution.axes.map((axis) => {
                        const value = modeDraft[stage]?.[axis] ?? "";
                        const effective = execution.effectiveModes[stage]?.[axis];
                        const source = execution.modeSources[stage]?.[axis];
                        const inherits = value.trim() === "";
                        return (
                          <Stack key={axis} gap="1">
                            <TextInput
                              aria-label={`${stage}: ${axis} mode`}
                              placeholder={effective ?? "job mode"}
                              value={value}
                              onChange={(e) =>
                                setModeDraft({
                                  ...modeDraft,
                                  [stage]: { ...(modeDraft[stage] ?? {}), [axis]: e.target.value },
                                })
                              }
                            />
                            <span className="ui-meta-sm">
                              {`${axis}: ${
                                inherits
                                  ? `inherits ${effective ?? "the job mode"}${
                                      source ? ` (${source} default)` : ""
                                    }`
                                  : "override"
                              }`}
                            </span>
                          </Stack>
                        );
                      })}
                    </Flex>
                  </Stack>
                </Card>
              ))}
          </Stack>
          <Flex gap="2" align="center">
            <Button onClick={() => void save()} disabled={saving} loading={saving}>{"Save settings"}</Button>
            {saveMsg && <Notice tone="info">{saveMsg}</Notice>}
          </Flex>
          </Stack>
        </DetailCard>
      )}

      {report ? (
        <Stack gap="3">
          <Flex gap="2" align="center" wrap={true}>
            <TriggerChip trigger={report.trigger} />
            <span className="ui-meta">
              {new Date(report.createdAt).toLocaleString()} · rules {report.rulesVersion} · {report.stats.durationMs}ms
            </span>
          </Flex>
          <p>{report.summary}</p>

          <CardHeader title={<>Qualified ideas ({report.ideas.length})</>} />
          {report.ideas.length === 0 && (
            <EmptyState
              title="No qualifying opportunities"
              description="No candidate passed the evidence and risk gates. This is a valid outcome."
              framed={true}
            />
          )}
          {report.ideas.map((c) => (
            <TradeCardDetail key={c.rank} card={c} />
          ))}

          <CardHeader title={<>Watchlist ({report.watchlist.length})</>} />
          {report.watchlist.map((w, i) => (
            <Notice key={i} tone="warning">
              <b>{w.symbol}</b> ({w.outlook}, {w.structure}) — {w.reason}
              <div className="ui-meta-sm">Trigger: {w.triggerCondition}</div>
            </Notice>
          ))}

          <CardHeader title={<>Rejected ({report.rejected.length})</>} />
          <Stack gap="1">
          {report.rejected.slice(0, 10).map((r, i) => (
            <div key={i} className="ui-meta-sm">
              <b>{r.symbol}</b> [{r.gate}] {r.reason}
            </div>
          ))}
          {report.rejected.length > 10 && (
            <div className="ui-meta-sm">…and {report.rejected.length - 10} more.</div>
          )}
          </Stack>

          {/* Issue #4262 (S3): options runs are listed in the ONE run ledger —
              this panel keeps its settings, controls and latest report, and
              links to the ledger filtered to Options instead of keeping a
              second run list. */}
          <CardHeader title="Run history" />
          <Flex gap="2" align="center" wrap={true}>
            <span className="ui-meta-sm">
              {history.length > 0
                ? `${history.length} recorded run${history.length === 1 ? "" : "s"} — listed in the one run ledger.`
                : "No research run yet — the one run ledger lists every options run."}
            </span>
            <Button variant="secondary" onClick={() => navigateToTab("schedules", "runs", { kind: "options" })}>
              Open the run ledger
            </Button>
          </Flex>
        </Stack>
      ) : (
        <EmptyState
          title="No research run yet"
          description="Run one manually, or wait for the scheduled after-close run (21:00 UTC weekdays)."
          framed={true}
        />
      )}
      </Stack>

      </PageSection>

      {/* Issue #3121 U-03 (lossless + additive): the retired OptionsHub
          schedules mode's options-research content lives here now —
          the one-shot run form (#2545), the autonomous runs record
          (#223), and the screening activity log (#1162). The
          schedules themselves live only in the consolidated home
          (?tab=schedules). */}
      <PageSection title="Run scheduling & activity">
      <ScheduledOptionsRunForm activeEnv={activeEnv} userLogin={userLogin} />
      <AutonomousOptionsRuns />
      <ScreeningActivityPanel userLogin={userLogin} />
      </PageSection>
    </>
  );
}

export default ResearchRunsPanel;
