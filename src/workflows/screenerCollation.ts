/**
 * Issue #4192 ([One engine] #3550 S2) — the screener collation
 * composer: the engine-path successor to the bespoke flow's
 * collation tail (`screenerWorkflowFlow.ts`, deprecated in
 * place by this slice).
 *
 * The engine has no node-level finalize step (a per-unit
 * deliver step cannot see the other shards' deliver outputs),
 * so the collation is composed ONCE, after `runJob` settles,
 * by reading the persisted stage-output artifacts + the stage
 * ledger (`control.getJob`) and calling `collateShards` —
 * the design's intent (collation from analysis outputs +
 * parent report, written as an artifact) with the correct
 * engine seam.
 *
 * The composer also does the flow's project-final tail (the
 * parent + per-shard legs into the shard-job store — the mesh
 * door / NLQ port read the collation from those rows via
 * `collationFromRows`) and the parent canonical row
 * (`storeParentReport`), both best-effort and recorded,
 * exactly like the flow. Without the project-final legs the
 * mesh door / NLQ awaits would never see a collation (they
 * poll `readJobHistory` rows; terminal status ×3 polls →
 * finish with collation null) — a regression; the composer
 * MUST project them.
 *
 * Failed-shard mapping (engine semantics, verified in
 * `executeUnit`): one failed unit throws out of its node, so
 * a failed shard fails the RUN (later nodes never run; the
 * failing node's stage-output is never written). The composer
 * therefore reads, per shard, the DEEPEST stage-output
 * artifact present (deliver → serve → store → analyze →
 * gather → feed), plus the stage ledger for failed/timed_out
 * entries (error text rides the ledger). A shard with no
 * artifact anywhere: failed (ledger entry) or failed
 * "never ran". A shard that started but never reached
 * analysis: failed "never reached analysis" — never invented
 * completed.
 */
import type { TradingMode } from "../config/modeSwitch";
import { createStructuredLogger } from "../observability/structuredLogger";
import { createObservabilitySink } from "../observability/createObservabilityPorts";
import { projectLegOutcomes   } from "@supra/flo/data/core/shardJobProjection";
import type { LegOutcome, ShardJobStore   } from "@supra/flo/data/ports/shardJobPorts";
import type { GoalDrivenScreenResult } from "../services/goalDrivenScreen";
import type { JobRunTrigger   } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { ScenarioDefinition } from "../services/goalScenarioEngine";
import {
  type ScreenIntentInterpreter,
  type ScreenInterpretationAuditRecord,
} from "./screenCriteriaArtifact";
import type { JobDefinition, JobPipelineStores   } from "@supra/flo/data/ports/jobPipelinePorts";
import {
  JobPipelineControl,
  vocabularyStageForNodeKind,
  type JobRunOutcome,
  type JobStageView,
} from "../supra/supraflo/core/jobPipelineEngine";
import {
  SCREENER_NODE_KINDS,
  screenerDefinitionJobId,
} from "../supra/supraflo/adapters/screenerPipelineJobs";
import { screenerDefaultExecutionMode } from "../supra/supraflo/core/screenerExecutionMode";
import type { ResolvedRunContext } from "../services/scheduledReports";
import {
  assertWorkflowJobCommand,
  workflowIdForJob,
  type ParentScreenReportInput,
  type ParentScreenReportOutcome,
  type ScreenMode,
  type ShardOutcome,
  type StageName,
  type StageTransition,
  type WorkflowCollation,
  type WorkflowJobCommand,
  type WorkflowRunLifecycle,
} from "../supra/supraflo/ports/workflowPorts";

/** Issue #3515 S3 — module logger on the S2 structured-logging seam. */
const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "workflows/screenerCollation",
});

/** Capability id for the screener workflow's shard-job rows. */
export const SCREENER_SCREEN_CAPABILITY = "screener-workflow";

/** Workspace id convention for workflow rows (matches the scheduled-agent caller). */
export const WORKFLOW_WORKSPACE_ID = "primary";

/** Provenance writer for workflow projection rows. */
export const WORKFLOW_PROVENANCE_WRITER = "screener-workflow:project";

/** The collation artifact key on a run. */
export const SCREENER_COLLATION_ARTIFACT_KEY = "screener/collation";

/**
 * Issue #6836 — the claim-check artifact key for the screen
 * command, scoped by jobId in the D1 artifact store. Dispatch
 * persists the WorkflowJobCommand here; the generic host's
 * collation tail reads it back at run start (the workflow
 * payload carries ids only). Reconstruction from the job
 * definition is lossy (tenantId, source, scheduleId, goalId,
 * pattern/preset refs, the requested execution-mode and
 * deliver distinctions, and pre-augmentation shard symbols
 * never reach the definition params), so the artifact is the
 * command's durable home.
 */
export const SCREENER_COMMAND_ARTIFACT_KEY = "screener/command";

/**
 * Issue #6836 — the ND-refusal marker artifact key (scoped by
 * jobId): a dispatch whose ND head refused records its reasons
 * here, so a retried start re-finalizes the same Failed
 * collation without re-interpreting or re-auditing.
 */
export const SCREENER_ND_REFUSAL_ARTIFACT_KEY = "screener/nd-refusal";

/** The six catalog stages, in order, as screener node kinds. */
/** A screener node kind: one of the six catalog stages. */
export type ScreenerNodeKind = (typeof SCREENER_NODE_KINDS)[number];

/**
 * The distinct node kinds, in spec order (#6833): the v3 spec
 * repeats "store" four times, and this list keys the
 * collation's per-kind reads (node paths, stage-output maps,
 * ledger transitions) — a repeated kind would read the same
 * node four times and emit duplicate transitions. The store
 * nodes share one kind-keyed read (the last store node's
 * output, the generate hand-off); per-store recording lives
 * in the checkpoint entries, keyed by node path.
 */
// Computed lazily (#6836): the generic flow imports this
// module and this module imports SCREENER_NODE_KINDS from
// screenerPipelineJobs, whose import graph reaches back
// here — a module-level Set would capture the partially
// initialized binding as empty.
export function screenerStageKinds(): readonly ScreenerNodeKind[] {
  return [...new Set(SCREENER_NODE_KINDS)];
}

/** One-line human summary for a parent row's detail (visible in jobs/history). */
export function collationDetail(collation: WorkflowCollation): string {
  const done = collation.shards.filter((s) => s.status === "completed").length;
  const total = collation.shards.length;
  const coverage =
    collation.coverage.ratio === null
      ? "no coverage"
      : `${Math.round(collation.coverage.ratio * 100)}% coverage`;
  const qualified = collation.qualified ? ", qualified partial" : "";
  return `Workflow ${collation.lifecycle}: ${done}/${total} shards, ${coverage}${qualified}.`;
}

/**
 * Pure collation: shard outcomes → the parent summary.
 * Lifecycle: Failed when no shard completed; ReportGenerated
 * when every completed shard was stored by its child;
 * Completed otherwise (qualified when any shard failed or
 * timed out). Stored/delivered sets and error maps come
 * from the child outputs' flags — collation itself stores
 * nothing; the parent canonical row is written by
 * finalizeScreenerCollation's store-parent step from this
 * collation (issue #2910), and the parent never delivers.
 */
export function collateShards(
  jobId: string,
  workflowId: string,
  outcomes: ShardOutcome[],
  lifecycleTransitions: Array<{ lifecycle: WorkflowRunLifecycle; atMs: number }>,
  stageTransitions: StageTransition[],
): WorkflowCollation {
  const completed = outcomes.filter((o) => o.status === "completed");
  const qualified = outcomes.some((o) => o.status !== "completed");
  const evaluated = outcomes.reduce((n, o) => n + (o.totalScanned ?? 0), 0);
  const considered = outcomes.reduce((n, o) => n + (o.expectedCount ?? 0), 0);
  const storedShards = completed.filter((o) => o.stored).map((o) => o.shardId);
  const deliveredShards = completed.filter((o) => o.delivered).map((o) => o.shardId);
  const storeErrors: Record<string, string> = {};
  const deliverErrors: Record<string, string> = {};
  const deliverSkipReasons: Record<string, string> = {};
  for (const o of outcomes) {
    if (o.storeError) storeErrors[o.shardId] = o.storeError;
    if (o.deliverError) deliverErrors[o.shardId] = o.deliverError;
    if (o.deliverSkipReason) deliverSkipReasons[o.shardId] = o.deliverSkipReason;
  }
  const lifecycle =
    completed.length === 0
      ? "Failed"
      : completed.every((o) => o.stored)
        ? "ReportGenerated"
        : "Completed";
  const reportKeys = outcomes
    .map((o) => o.pdfKey)
    .filter((k): k is string => typeof k === "string" && k.length > 0);
  const xlsxKeys = outcomes
    .map((o) => o.xlsxKey)
    .filter((k): k is string => typeof k === "string" && k.length > 0);
  const csvKeys = outcomes
    .map((o) => o.csvKey)
    .filter((k): k is string => typeof k === "string" && k.length > 0);
  return {
    jobId,
    workflowId,
    lifecycle,
    qualified,
    coverage: {
      evaluated,
      considered,
      ratio: considered > 0 ? evaluated / considered : null,
    },
    shards: outcomes,
    lifecycleTransitions,
    stageTransitions,
    reportKeys,
    ...(xlsxKeys.length > 0 ? { xlsxKeys } : {}),
    ...(csvKeys.length > 0 ? { csvKeys } : {}),
    storedShards,
    deliveredShards,
    ...(Object.keys(storeErrors).length > 0 ? { storeErrors } : {}),
    ...(Object.keys(deliverErrors).length > 0 ? { deliverErrors } : {}),
    ...(Object.keys(deliverSkipReasons).length > 0 ? { deliverSkipReasons } : {}),
    ...(lifecycle === "Failed"
      ? {
          error:
            outcomes.map((o) => o.error).find((e) => typeof e === "string") ?? "All shards failed.",
        }
      : {}),
  };
}

/** Stage transitions for one shard outcome (see the honesty note in the flow header). */
export function stageTransitionsForShard(outcome: ShardOutcome, atMs: number): StageTransition[] {
  if (outcome.status === "completed") {
    return [
      { stage: "feed", outcome: "completed", atMs },
      { stage: "gather", outcome: "completed", atMs },
      { stage: "analysis", outcome: "completed", atMs },
    ];
  }
  return [{ stage: "analysis", outcome: "failed", atMs }];
}

/**
 * The screen result one shard returns (structural subset of
 * the agent's result, plus the child's own store/deliver
 * flags). `full` is the OPAQUE full agent result: present
 * only inside the child run, where the child's store/deliver
 * steps consume it — it is STRIPPED from the child output
 * before return, so workflow outputs and the parent
 * collation never carry bulk data (claim-check: outputs
 * carry ids + summaries + flags only).
 */
export interface ShardScreenResult {
  success: boolean;
  timestamp: string;
  universe?: string;
  totalScanned: number;
  expectedCount: number;
  matchedCount: number;
  pdfKey?: string;
  /** Issue #2080: the workbook/CSV keys the child recorded. */
  xlsxKey?: string;
  csvKey?: string;
  /** Issue #2080: the run's trigger, so the canonical body records it. */
  trigger?: "manual" | "scheduled";
  error?: string;
  full?: unknown;
  stored?: boolean;
  delivered?: boolean;
  /** Issue #6761: delivery skipped with its coded reason. */
  deliverSkipped?: boolean;
  deliverSkipReason?: string;
  storeError?: string;
  deliverError?: string;
  /**
   * Issue #2910 (G3): the child's canonical report id, when
   * the child's store door returned one (the goal door
   * does; the market door returns void). Surfaced on the
   * child output so the parent can link its row to the
   * child's; never used for re-delivery.
   */
  reportId?: string;
}

/** Validate a value as a shard screen result (garbage becomes null, never a collation crash). */
export function asShardScreenResult(value: unknown): ShardScreenResult | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.success !== "boolean" ||
    typeof v.timestamp !== "string" ||
    typeof v.totalScanned !== "number" ||
    typeof v.expectedCount !== "number" ||
    typeof v.matchedCount !== "number"
  ) {
    return null;
  }
  return {
    success: v.success,
    timestamp: v.timestamp,
    ...(typeof v.universe === "string" ? { universe: v.universe } : {}),
    totalScanned: v.totalScanned,
    expectedCount: v.expectedCount,
    matchedCount: v.matchedCount,
    ...(typeof v.pdfKey === "string" ? { pdfKey: v.pdfKey } : {}),
    ...(typeof v.xlsxKey === "string" ? { xlsxKey: v.xlsxKey } : {}),
    ...(typeof v.csvKey === "string" ? { csvKey: v.csvKey } : {}),
    ...(v.trigger === "manual" || v.trigger === "scheduled" ? { trigger: v.trigger } : {}),
    ...(typeof v.error === "string" ? { error: v.error } : {}),
    ...(typeof v.stored === "boolean" ? { stored: v.stored } : {}),
    ...(typeof v.delivered === "boolean" ? { delivered: v.delivered } : {}),
    ...(typeof v.deliverSkipped === "boolean" ? { deliverSkipped: v.deliverSkipped } : {}),
    ...(typeof v.deliverSkipReason === "string" ? { deliverSkipReason: v.deliverSkipReason } : {}),
    ...(typeof v.storeError === "string" ? { storeError: v.storeError } : {}),
    ...(typeof v.deliverError === "string" ? { deliverError: v.deliverError } : {}),
    ...(typeof v.reportId === "string" ? { reportId: v.reportId } : {}),
  };
}

/** Issue #2129: a projection failure never fails the run, but it
 * must leave a worker-log trace naming the chain, the stage, and
 * the cause — the silent no-op is what made vanished runs
 * untraceable from the panel's empty history. */
function warnUnprojected(
  chainId: string,
  stage: string,
  result: { projected: boolean; error?: string },
): void {
  if (!result.projected) {
    structuredLog.warn("screener projection failed", {
      chainId,
      stage,
      error: result.error ?? "unknown",
    });
  }
}

/** Project legs best-effort (a projection failure never fails the run). */
async function projectBestEffort(
  shardStore: ShardJobStore | null,
  tenantId: string | undefined,
  chainId: string,
  legs: LegOutcome[],
  nowMs: number,
): Promise<{ projected: boolean; error?: string }> {
  // Issue #2129: name the no-op cause — a bare { projected: false }
  // left vanished runs traceless (empty history, no log line).
  if (!shardStore) return { projected: false, error: "shard store unavailable" };
  if (!tenantId) return { projected: false, error: "tenantId missing" };
  try {
    const result = await projectLegOutcomes({
      store: shardStore,
      tenantId,
      workspaceId: WORKFLOW_WORKSPACE_ID,
      chainId,
      legs,
      nowMs,
      writer: WORKFLOW_PROVENANCE_WRITER,
      provenanceSourceDo: "ScreenerWorkflow",
    });
    return { projected: result.projected, error: result.error };
  } catch (err) {
    return {
      projected: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ---- engine-path mapping --------------------------------------------------

/** Node paths by kind for a per-run screener definition (the nested six-node chain). */
export function screenerNodePaths(definition: JobDefinition): Map<ScreenerNodeKind, string> {
  const paths = new Map<ScreenerNodeKind, string>();
  const walk = (node: JobDefinition["root"], path: string): void => {
    paths.set(node.kind as ScreenerNodeKind, path);
    (node.children ?? []).forEach((child, i) => walk(child, path === "" ? `${i}` : `${path}/${i}`));
  };
  walk(definition.root, "");
  return paths;
}

/** The artifact key for a node's composed stage-output map (`root` for the feed node). */
export function screenerStageOutputKey(nodePath: string): string {
  return `${nodePath === "" ? "root" : nodePath}/stage-output`;
}

/**
 * The effective execution shape per screener node kind: the
 * node's own override merged over the definition's resolved
 * mode — the same merge the engine applies when it composes
 * a node's stage-output artifact (sharded → per-unit map,
 * monolith → the single unit's output flat).
 */
function screenerNodeShapes(
  definition: JobDefinition,
): Map<ScreenerNodeKind, JobDefinition["config"]["executionMode"]["shape"]> {
  const shapes = new Map<ScreenerNodeKind, JobDefinition["config"]["executionMode"]["shape"]>();
  const walk = (node: JobDefinition["root"]): void => {
    shapes.set(
      node.kind as ScreenerNodeKind,
      node.executionMode?.shape ?? definition.config.executionMode.shape,
    );
    (node.children ?? []).forEach(walk);
  };
  walk(definition.root);
  return shapes;
}

type StageOutputMap = Record<string, Record<string, unknown>>;

interface LedgerEntry {
  stage: StageName;
  status: "completed" | "failed" | "timed_out" | "cancelled" | "stopped" | "skipped" | "retired";
  error?: string;
}

/** The ledger entries for one shard, from the run's stage views. */
function ledgerForShard(stages: JobStageView[], shardId: string): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  for (const view of stages) {
    if (!view.kind) continue;
    const stageName = vocabularyStageForNodeKind(view.kind);
    if (stageName === null) continue;
    for (const unit of view.units) {
      if (unit.unitId !== shardId) continue;
      entries.push({
        stage: stageName,
        status: unit.status as LedgerEntry["status"],
        ...(unit.error !== undefined ? { error: unit.error } : {}),
      });
    }
  }
  return entries;
}

/**
 * A ledger status onto a shard outcome status. The ledger
 * carries terminal states the shard vocabulary does not
 * (cancelled / stopped / skipped / retired): the shard did
 * not complete, so it fails — the ledger error (or stage)
 * names the cause. Only timed_out survives as its own
 * outcome; a completed ledger entry never reaches here.
 */
function shardStatusFromLedger(status: LedgerEntry["status"]): "failed" | "timed_out" {
  return status === "timed_out" ? "timed_out" : "failed";
}

/** The worst ledger status for a shard: timed_out > failed > completed. */
function worstLedgerStatus(entries: LedgerEntry[]): LedgerEntry | null {
  const failed =
    entries.find((e) => e.status === "timed_out") ?? entries.find((e) => e.status === "failed");
  if (failed) return failed;
  return entries.find((e) => e.status === "completed") ?? entries[0] ?? null;
}

function stringField(value: Record<string, unknown> | null, name: string): string | undefined {
  const v = value?.[name];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

/**
 * Issue #5922 (#4437 slice 6e) — the generic chain carries no
 * per-format asset keys: the generate step renders formats as
 * inline bodies inside the generated artifact (the canonical
 * record holds the whole document, addressable by report id).
 * A canonical report id is a mas_reports row id, not a blob
 * key — /api/v2/screener/reports.pdf takes a blob key — so the
 * collation must not fabricate a per-format key from it. The
 * downloadable references for a generic run are the shard
 * outcome's reportId + the generated artifact id, not pdfKey /
 * xlsxKey / csvKey. (The per-format-download gap is filed
 * separately; the generate step would need to persist format
 * assets with keys.)
 */
function formatKey(
  output: Record<string, unknown> | null,
  format: "pdf" | "xlsx" | "csv",
): string | undefined {
  // Issue #6087: the generic generate output carries its
  // per-format blob keys top-level (pdfKey/csvKey).
  const topLevel = output?.[`${format}Key`];
  if (typeof topLevel === "string" && topLevel.length > 0) return topLevel;
  const served = output?.servedReport as Record<string, unknown> | undefined;
  const formats = Array.isArray(served?.formats)
    ? (served.formats as Record<string, unknown>[])
    : [];
  const servedKey = formats.find((f) => f.format === format)?.key;
  if (typeof servedKey === "string" && servedKey.length > 0) return servedKey;
  const result = output?.result as Record<string, unknown> | undefined;
  const resultKey = result?.[`${format}Key`];
  if (typeof resultKey === "string" && resultKey.length > 0) return resultKey;
  const goal = output?.goalResult as Record<string, unknown> | undefined;
  const goalKey = goal?.[`${format}Key`];
  if (typeof goalKey === "string" && goalKey.length > 0) return goalKey;
  return undefined;
}

/** Issue #6744: linkage evidence from the shard's non-deepest stage outputs. */
export interface ShardLinkageEvidence {
  captureIds?: string[];
  provider?: string;
  /**
   * Issue #6762: feed lineage — connector/version, snapshot,
   * freshness — from the feed output (falling back to the
   * deepest output's input lineage refs).
   */
  connector?: string;
  connectorVersion?: string;
  snapshotId?: string;
  freshness?: string;
  /**
   * Issue #6752: the feed's expected-vs-actual evidence —
   * symbols requested/received and the full requested set.
   * The universe shard's asked-to-consider count rides here
   * (the command carries no symbol list for universe shards).
   */
  requestedCount?: number;
  receivedCount?: number;
  requestedSymbols?: string[];
}

export function linkageFromStageOutputs(
  feed: Record<string, unknown> | null,
  deepest: Record<string, unknown> | null,
): ShardLinkageEvidence {
  const ids = [
    stringField(feed, "feedRunId"),
    stringField(feed, "artifactId"),
    stringField(deepest, "inputRunId"),
    stringField(deepest, "inputArtifactId"),
  ].filter((id): id is string => id !== undefined);
  const provider = stringField(feed, "sourceId") ?? stringField(deepest, "sourceId");
  // Issue #6762: feed lineage rides the feed output; the
  // deepest output's input refs are the fallback join.
  const connector = stringField(feed, "connector") ?? provider;
  const connectorVersion = stringField(feed, "connectorVersion");
  const snapshotId =
    stringField(feed, "snapshotId") ??
    stringField(feed, "artifactId") ??
    stringField(deepest, "inputArtifactId");
  const freshness = stringField(feed, "freshness") ?? stringField(deepest, "inputAsOf");
  const requestedCount = typeof feed?.requested === "number" ? feed.requested : undefined;
  const receivedCount = typeof feed?.received === "number" ? feed.received : undefined;
  const requestedSymbols = Array.isArray(feed?.requestedSymbols)
    ? feed.requestedSymbols.filter((s): s is string => typeof s === "string" && s.length > 0)
    : [];
  return {
    ...(ids.length > 0 ? { captureIds: [...new Set(ids)] } : {}),
    ...(provider ? { provider } : {}),
    ...(connector ? { connector } : {}),
    ...(connectorVersion ? { connectorVersion } : {}),
    ...(snapshotId ? { snapshotId } : {}),
    ...(freshness ? { freshness } : {}),
    ...(requestedCount !== undefined ? { requestedCount } : {}),
    ...(receivedCount !== undefined ? { receivedCount } : {}),
    ...(requestedSymbols.length > 0 ? { requestedSymbols } : {}),
  };
}

/**
 * Map one shard's deepest stage-output artifact + ledger entries
 * onto its ShardOutcome. Never invents completed: a shard
 * whose screen never ran is failed, with the reason named.
 *
 * Issue #5922 (#4437 slice 6e) — the generic chain's deepest
 * output (deliver.apply output = generate.apply output +
 * delivered) carries no screenResult / expectedCount /
 * matchedCount / servedReport. Its screen evidence is the
 * delivery payload (6c): totalScanned + run timestamp +
 * canonical report id. Its store evidence is the canonical
 * leg map (per report kind). expectedCountFromCommand is the
 * composer's count — symbols the shard was asked to consider —
 * used only when the artifact lacks expectedCount (the bespoke
 * artifact's own value still wins).
 */
export function shardOutcomeFromStageOutputs(
  shardId: string,
  deepest: Record<string, unknown> | null,
  ledgerEntries: LedgerEntry[],
  expectedCountFromCommand?: number,
  linkage: ShardLinkageEvidence = {},
): ShardOutcome {
  // Issue #5922: the generic delivery payload (6c) rides the
  // generate output as `payload`; the canonical leg map rides
  // as `canonical` (per report kind).
  const payload = deepest?.payload as Record<string, unknown> | undefined;
  const hasPayload = payload !== undefined && payload !== null && typeof payload === "object";
  const generateRunId =
    typeof deepest?.generateRunId === "string" && deepest.generateRunId.length > 0
      ? deepest.generateRunId
      : undefined;
  const timestamp = stringField(deepest, "timestamp") ?? stringField(payload ?? null, "timestamp");
  const base: ShardOutcome = {
    shardId,
    status: "failed",
    ...(timestamp ? { timestamp } : {}),
  };
  const worst = worstLedgerStatus(ledgerEntries);
  // Duplicate: the feed stage passed the suppression through
  // untouched, so the deliver output carries it too.
  if (deepest?.duplicate === true) {
    const dup = deepest.dupResult as Record<string, unknown> | undefined;
    const message =
      typeof dup?.discoveryMessage === "string"
        ? dup.discoveryMessage
        : "Duplicate scheduled delivery suppressed by the (runId, destination) delivery suppression.";
    return { ...base, status: "failed", error: message };
  }
  // Goal leg: only "failed" fails the shard, loudly; "partial"
  // is success with qualification (the #462 vocabulary).
  const goal = deepest?.goalResult as Record<string, unknown> | undefined;
  if (goal && goal.status === "failed") {
    const kind = typeof goal.goalKind === "string" ? goal.goalKind : "goal";
    const outlook = typeof goal.outlook === "string" ? goal.outlook : "unknown";
    const message = typeof goal.message === "string" ? `: ${goal.message}` : ".";
    return {
      ...base,
      status: "failed",
      error: `Goal screen failed (${kind}/${outlook})${message}`,
    };
  }
  const screenResult = deepest?.screenResult as Record<string, unknown> | undefined;
  const hasAnalysis = (screenResult !== undefined && screenResult !== null) || hasPayload;
  const started = deepest !== null || ledgerEntries.length > 0;
  if (!started) {
    return {
      ...base,
      status: "failed",
      error: "Shard never ran: no stage output and no ledger entry for this shard.",
    };
  }
  if (!hasAnalysis) {
    // The shard started but its screen never executed: either
    // a ledger failure names the cause, or the run failed
    // before the shard reached analysis.
    if (worst && worst.status !== "completed") {
      return {
        ...base,
        status: shardStatusFromLedger(worst.status),
        error: worst.error ?? `Shard failed at ${worst.stage}.`,
      };
    }
    // Issue #5922: the generate node ran but produced no
    // screener payload — the screen's output is malformed,
    // never "never reached analysis" (the market spec always
    // generates the screener-report kind).
    if (generateRunId) {
      return {
        ...base,
        status: "failed",
        error:
          "Shard stage output malformed: generate output carries no screener delivery payload.",
      };
    }
    return {
      ...base,
      status: "failed",
      error: "Shard never reached analysis: the run failed before its screen executed.",
    };
  }
  // hasAnalysis implies deepest !== null (screenResult/payload
  // read deepest), but TS cannot narrow through the aliased
  // boolean — the guard below is the explicit proof.
  if (deepest === null) {
    return {
      ...base,
      status: "failed",
      error: "Shard never ran: no stage output and no ledger entry for this shard.",
    };
  }
  // The screen ran: map its flags. A ledger failure AFTER
  // analysis (store/serve/deliver) still fails the shard —
  // the screen's flags are not the run's verdict.
  if (worst && worst.status !== "completed") {
    return {
      ...base,
      status: shardStatusFromLedger(worst.status),
      error: worst.error ?? `Shard failed at ${worst.stage}.`,
    };
  }
  // Issue #5922: the counts rule is shape-aware. Bespoke
  // outputs carry all three counts; generic outputs carry
  // only the payload's totalScanned — matchedCount does not
  // exist on this shape (the analyzed artifact carries no
  // matched notion, #5825's document rule) and expectedCount
  // rides the command when the artifact lacks it. The stage
  // output is persisted data, not a trusted value: counts
  // that are not numbers mean the screen's output is
  // malformed — fail the shard loudly, never complete it
  // with coerced zeros (the retired flow validated the child
  // output with asShardScreenResult the same way).
  const totalScanned =
    screenResult?.totalScanned ?? (hasPayload ? payload.totalScanned : undefined);
  const matchedCount = screenResult?.matchedCount;
  const expectedCount =
    typeof deepest.expectedCount === "number"
      ? deepest.expectedCount
      : (expectedCountFromCommand ?? linkage.requestedCount);
  if (screenResult !== undefined && screenResult !== null) {
    if (
      typeof totalScanned !== "number" ||
      typeof matchedCount !== "number" ||
      typeof expectedCount !== "number"
    ) {
      return {
        ...base,
        status: "failed",
        error: "Shard stage output malformed: analysis counts are not numbers.",
      };
    }
  } else if (typeof totalScanned !== "number") {
    return {
      ...base,
      status: "failed",
      error: "Shard stage output malformed: analysis counts are not numbers.",
    };
  }
  const result = deepest.result as Record<string, unknown> | undefined;
  // Issue #5922: the generic store evidence is the canonical
  // leg for the screener-report kind — "stored"/"deduped"
  // means the canonical row exists; "failed" means the leg
  // refused and is recorded as the shard's store error (the
  // run still completes: the screen ran, only the store leg
  // refused); "not_wired" means no canonical copy, recorded
  // as unstored with no error. The leg's reason is not in
  // the step output (the canonical map carries statuses
  // only), so the error names the leg, never a fabricated
  // detail. A bespoke `stored` boolean still wins.
  const canonical = deepest.canonical as Record<string, unknown> | undefined;
  const canonicalStatus =
    typeof canonical?.["screener-report"] === "string"
      ? (canonical["screener-report"] as string)
      : undefined;
  const canonicalStored = canonicalStatus === "stored" || canonicalStatus === "deduped";
  // A bespoke `stored` boolean still wins; otherwise the
  // canonical leg is the evidence (a generic deepest with no
  // canonical map carries no store evidence at all, and the
  // field stays omitted as before).
  const hasCanonical =
    canonical !== undefined && canonical !== null && typeof canonical === "object";
  const stored =
    typeof deepest.stored === "boolean"
      ? deepest.stored
      : hasCanonical
        ? canonicalStored
        : undefined;
  const storeError =
    typeof deepest.storeError === "string"
      ? deepest.storeError
      : canonicalStatus === "failed"
        ? `Canonical report leg failed for "screener-report" (no canonical copy stored).`
        : undefined;
  const formatsGenerated = Array.isArray(deepest.formatsGenerated)
    ? deepest.formatsGenerated.filter((f): f is string => typeof f === "string" && f.length > 0)
    : [];
  const opportunities =
    hasPayload && Array.isArray(payload.opportunities) ? payload.opportunities : null;
  return {
    shardId,
    status: "completed",
    ...(timestamp ? { timestamp } : {}),
    ...(linkage.captureIds ? { captureIds: linkage.captureIds } : {}),
    ...(linkage.provider ? { provider: linkage.provider } : {}),
    ...(linkage.connector ? { connector: linkage.connector } : {}),
    ...(linkage.connectorVersion ? { connectorVersion: linkage.connectorVersion } : {}),
    ...(linkage.snapshotId ? { snapshotId: linkage.snapshotId } : {}),
    ...(linkage.freshness ? { freshness: linkage.freshness } : {}),
    ...(stringField(deepest, "artifactId")
      ? { generatedArtifactId: stringField(deepest, "artifactId") }
      : {}),
    ...(canonicalStatus ? { canonicalStatus } : {}),
    ...(formatsGenerated.length > 0 ? { formatsGenerated } : {}),
    ...(opportunities ? { opportunityCount: opportunities.length } : {}),
    ...(stringField(payload ?? null, "universe")
      ? { universe: stringField(payload ?? null, "universe") }
      : {}),
    totalScanned: totalScanned as number,
    ...(typeof expectedCount === "number" ? { expectedCount } : {}),
    ...(typeof matchedCount === "number" ? { matchedCount } : {}),
    // Issue #6752: expected-vs-actual counts on the outcome —
    // feed requested/received, the full requested set, and the
    // report's row count (the payload's opportunities).
    ...(linkage.requestedCount !== undefined ? { requestedCount: linkage.requestedCount } : {}),
    ...(linkage.receivedCount !== undefined ? { receivedCount: linkage.receivedCount } : {}),
    ...(opportunities ? { reportRowCount: opportunities.length } : {}),
    ...(linkage.requestedSymbols ? { requestedSymbols: linkage.requestedSymbols } : {}),
    ...(formatKey(deepest, "pdf") ? { pdfKey: formatKey(deepest, "pdf")! } : {}),
    ...(formatKey(deepest, "xlsx") ? { xlsxKey: formatKey(deepest, "xlsx")! } : {}),
    ...(formatKey(deepest, "csv") ? { csvKey: formatKey(deepest, "csv")! } : {}),
    ...(typeof stored === "boolean" ? { stored } : {}),
    ...(typeof deepest.delivered === "boolean" ? { delivered: deepest.delivered } : {}),
    ...(typeof deepest.deliverSkipped === "boolean"
      ? { deliverSkipped: deepest.deliverSkipped }
      : {}),
    ...(typeof deepest.deliverSkipReason === "string"
      ? { deliverSkipReason: deepest.deliverSkipReason }
      : {}),
    ...(storeError ? { storeError } : {}),
    ...(typeof deepest.deliverError === "string" ? { deliverError: deepest.deliverError } : {}),
    ...((stringField(deepest, "reportId") ??
    stringField(result ?? null, "reportId") ??
    stringField(goal ?? null, "reportId") ??
    stringField(payload ?? null, "canonicalReportId"))
      ? {
          reportId:
            stringField(deepest, "reportId") ??
            stringField(result ?? null, "reportId") ??
            stringField(goal ?? null, "reportId") ??
            stringField(payload ?? null, "canonicalReportId"),
        }
      : {}),
  };
}

/** Stage transitions from the ledger: only stages with an entry are recorded. */
function stageTransitionsForLedger(
  entries: LedgerEntry[],
  outcome: ShardOutcome,
  atMs: number,
): StageTransition[] {
  if (entries.length === 0) {
    return stageTransitionsForShard(outcome, atMs);
  }
  const transitions: StageTransition[] = [];
  for (const kind of screenerStageKinds()) {
    const stage = vocabularyStageForNodeKind(kind);
    if (stage === null) continue;
    const entry = entries.find((e) => e.stage === stage);
    if (!entry) continue;
    transitions.push({
      stage,
      outcome: entry.status === "completed" ? "completed" : "failed",
      atMs,
    });
  }
  return transitions;
}

// ---- composer + finalize --------------------------------------------------

export interface ScreenerCollationDeps {
  control: JobPipelineControl;
  stores: JobPipelineStores;
  shardStore: ShardJobStore | null;
  storeParentReport?: (
    input: ParentScreenReportInput,
    userLogin: string,
  ) => Promise<ParentScreenReportOutcome>;
  nowMs: () => number;
  /**
   * Issue #2428 (Agent Mesh S17): trace hop recorder for
   * this run's projection. Optional and purely
   * observational; absent → no projection hops (the trace
   * break the registry records for unwired runners). A
   * throwing recorder never fails the finalize; call sites
   * swallow (the #1743 rule).
   */
  traceHop?: (
    command: WorkflowJobCommand,
    event: { kind: "workflow-step" | "projection"; operation: string },
  ) => Promise<void>;
}

export interface ScreenerFinalizeDeps {
  shardStore: ShardJobStore | null;
  storeParentReport?: (
    input: ParentScreenReportInput,
    userLogin: string,
  ) => Promise<ParentScreenReportOutcome>;
  stores?: JobPipelineStores;
  nowMs: () => number;
  /**
   * Issue #2428 (Agent Mesh S17): trace hop recorder for
   * this run's projection (see ScreenerCollationDeps).
   */
  traceHop?: (
    command: WorkflowJobCommand,
    event: { kind: "workflow-step" | "projection"; operation: string },
  ) => Promise<void>;
}

/**
 * Issue #6836 — the collation tail deps the generic host
 * (JobPipelineWorkflow flow) receives: the projection store,
 * the D1 parent-record seam, the trace hop recorder, and the
 * clock. The flow composes the full ScreenerCollationDeps
 * from these plus its own control + stores.
 */
export interface ScreenerCollationTailDeps {
  shardStore: ShardJobStore | null;
  storeParentReport?: (
    input: ParentScreenReportInput,
    userLogin: string,
  ) => Promise<ParentScreenReportOutcome>;
  nowMs: () => number;
  traceHop?: (
    command: WorkflowJobCommand,
    event: { kind: "workflow-step" | "projection"; operation: string },
  ) => Promise<void>;
}

/**
 * Issue #6836 — read the persisted screen command for a job
 * from the D1 artifact store (claim-check: the generic host
 * reads its command facts from D1 at run start, never from
 * the workflow payload). Absent → the job is not a screen
 * dispatch (a generic pipeline job); present-but-invalid
 * fails loudly through assertWorkflowJobCommand — a corrupt
 * command artifact must never collate as a generic job.
 */
export async function screenCommandFromArtifact(
  stores: JobPipelineStores,
  jobId: string,
): Promise<WorkflowJobCommand | null> {
  const value = await stores.artifacts.getArtifact(jobId, SCREENER_COMMAND_ARTIFACT_KEY);
  if (value === null || value === undefined) return null;
  return assertWorkflowJobCommand(value as WorkflowJobCommand);
}

/**
 * Compose the collation for a settled engine run: read the
 * persisted stage-output artifacts + the stage ledger, map
 * each shard, and finalize (project-final legs + parent
 * canonical row + collation artifact).
 */

// ---- surviving flow pieces (#4192) -------------------------------------------
// The pure request/response vocabulary + request builders from the retired
// child-workflow flow (screenerWorkflowFlow.ts, deprecated 2026-11-12).
// They survive because the in-memory adapter + the goal/mesh test suites
// still drive screens through canned ScreenRunners: the vocabulary is
// the contract those fixtures speak, and the builders are pure.
// The deprecated file imports them back; nothing else imports the
// deprecated file (superseded by this module + the engine path).

/** The screen request one shard executes (structural subset of the agent's request). */
export interface ShardScreenRequest {
  trigger: JobRunTrigger;
  universe?: string;
  symbols?: unknown[];
  provider?: string;
  filters?: Record<string, unknown>;
  userLogin: string;
  environment?: TradingMode;
  portfolioContext?: boolean;
  maxItems?: number;
  maxSymbols?: number;
  /**
   * Issue #2860 (Factor 14): the workflow run's W3C traceparent,
   * carried from the WorkflowJobCommand so the funnel trace_id is
   * the workflow trace-id (funnelTraceIdForRun). Absent on runs
   * that did not arrive through the workflow (manual/scheduled
   * direct runs keep a fresh UUID funnel id).
   */
  traceparent?: string;
}

/**
 * Issue #1996 (#1972 slice 1) — the goal-screen request one
 * shard executes. Mirrors the agent's runGoalScreen inputs;
 * the idempotency key is the RUN's key (the parent job id),
 * so a retried child step re-adopts the agent ledger record
 * instead of screening twice.
 */
export interface GoalShardRequest {
  scenario: ScenarioDefinition;
  scenarioSource: "built" | "stored";
  trigger: JobRunTrigger;
  idempotencyKey: string;
  userLogin: string;
  environment?: TradingMode;
  assetClasses?: ("stocks" | "options")[];
  symbols?: string[];
  provider?: "yahoo";
  yahooDataMode?: import("./stockScreenPlanner").YahooDataMode;
}

/** Executes one shard's screen (the agent stub, adapted, in production). */
export interface ScreenRunner {
  runScreen(req: ShardScreenRequest): Promise<ShardScreenResult>;
  /**
   * Issue #1996 — goal-screen execution. Optional so existing
   * market runners keep compiling; a goal command reaching a
   * runner without it FAILS CLOSED (runShardFlow throws) —
   * a goal run must never silently execute as a market screen.
   */
  runGoalScreen?(req: GoalShardRequest): Promise<ShardScreenResult>;
}

/** Dependencies the flows receive (all injected; no bindings here). */
export interface ScreenerWorkflowDeps {
  screenRunner: ScreenRunner;
  /** Projection store, or null when unbound (projection skipped, run continues). */
  shardStore: ShardJobStore | null;
  /**
   * Canonical-report persist (the route's persist, via the
   * owner's door). Payload is the OPAQUE full agent result
   * (the child's `full`, falling back to the summary when a
   * runner provides none) — the flow never inspects it.
   * Keyed by screener:<timestamp>, so a retried store step
   * overwrites the same canonical row (idempotent).
   * Issue #1997: a door MAY return the canonical report id
   * (the goal door does); the flow surfaces it on the shard
   * row so the panel can fetch the stored run by id. The
   * market door returns void (no id to surface).
   */
  storeReport: (payload: unknown, userLogin: string) => Promise<string | void>;
  /**
   * Issue #2910 (G3): the PARENT canonical row's persist
   * (the orchestrator's parent door in production). The
   * payload is the collation + linkage, never bulk data:
   * the children already stored their full rows. Optional
   * so older fakes keep compiling: when absent the parent
   * flow skips the store step and the collation simply
   * carries no parentReport outcome. A throwing store is
   * caught by the flow and recorded as a storeError — the
   * screen outcome stands, exactly like a child store
   * error. The parent store NEVER delivers.
   */
  storeParentReport?: (
    input: ParentScreenReportInput,
    userLogin: string,
  ) => Promise<ParentScreenReportOutcome>;
  /**
   * Tracked-pipeline delivery (the route's deliver decision,
   * via the owner's door). Same opaque payload. The door
   * stamps a deterministic deliveryId
   * (workflow:<jobId>:<shardId>) so re-delivery converges
   * in the outcome sink.
   */
  deliverOutcome: (payload: unknown, userLogin: string) => Promise<void>;
  nowMs: () => number;
  /**
   * Issue #2428 (Agent Mesh S17): trace hop recorder for this
   * run's steps. Optional and purely observational: called
   * AFTER a step's journaled result returns (never inside a
   * step callback, so durable replay cannot re-run it as a
   * side effect — and the recorder's deterministic spans make
   * a re-record converge in the store regardless). Absent →
   * no step hops: the trace break the registry records for
   * unwired runners. A throwing recorder must never fail a
   * step; call sites go through traceStep(), which swallows.
   */
  traceHop?: (
    command: WorkflowJobCommand,
    event: { kind: "workflow-step" | "projection"; operation: string },
  ) => Promise<void>;
  /**
   * Issue #2530 — whether the SCREENER_ND_MODE gate is open
   * in this run's environment (the workflow class resolves
   * it from env via src/config/screenerModes.ts). Consulted
   * ONLY for non-deterministic commands: absent/false refuses
   * them in the parent flow, so a direct workflow start
   * cannot bypass the flag. Deterministic runs never read it.
   */
  ndModeEnabled?: boolean;
  /**
   * Issue #2530 — the interpretation port for ND runs
   * (production: the gateway-backed interpreter the workflow
   * class builds from env; absent when no model seam is
   * configured). An ND command reaching a flow without one
   * FAILS CLOSED — the parent never invents criteria and
   * never falls back to a deterministic execution the caller
   * did not ask for.
   */
  intentInterpreter?: ScreenIntentInterpreter;
  /**
   * Issue #2530 — the mas_events audit sink for ND runs
   * (production: the orchestrator's workflow-door audit
   * method). Required for ND runs: the interpretation record
   * is a journaled step, and a run whose audit cannot be
   * recorded fails before any shard executes — no audit, no
   * execution.
   */
  auditInterpretation?: (record: ScreenInterpretationAuditRecord) => Promise<void>;
}

/** Shard row summary: what a child's row (and the parent's collation) carries. */
export interface ShardRowSummary {
  shardId: string;
  status: "completed" | "failed" | "timed_out";
  totalScanned: number;
  expectedCount: number;
  matchedCount: number;
  pdfKey?: string;
  xlsxKey?: string;
  csvKey?: string;
  error?: string;
  timestamp: string;
}

/** Build a shard row summary from a screen result. */
export function shardSummaryFromResult(
  shardId: string,
  result: ShardScreenResult,
): ShardRowSummary {
  return {
    shardId,
    status: result.success ? "completed" : "failed",
    totalScanned: result.totalScanned,
    expectedCount: result.expectedCount,
    matchedCount: result.matchedCount,
    ...(result.pdfKey ? { pdfKey: result.pdfKey } : {}),
    ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
    ...(result.csvKey ? { csvKey: result.csvKey } : {}),
    ...(result.error ? { error: result.error } : {}),
    timestamp: result.timestamp,
  };
}

/** Build a shard command from a parent command + shard descriptor. */
export function shardCommandFor(
  parent: WorkflowJobCommand,
  shard: WorkflowJobCommand["shards"][number],
): WorkflowJobCommand {
  return {
    ...parent,
    role: "shard",
    parentJobId: parent.jobId,
    shard,
    shards: [shard],
    jobId: `${parent.jobId}:shard:${shard.shardId}`,
  };
}

/** Issue #1996 — the goal-screen request one shard executes. */
export function goalShardRequest(command: WorkflowJobCommand): GoalShardRequest {
  const g = command.goalScreen;
  if (!g) {
    throw new Error("goalShardRequest called for a command without a goalScreen descriptor.");
  }
  return {
    scenario: g.scenario,
    scenarioSource: g.scenarioSource,
    trigger: command.trigger,
    idempotencyKey: command.parentJobId ?? command.jobId,
    userLogin: command.userLogin,
    ...(command.environment ? { environment: command.environment } : {}),
    ...(g.assetClasses ? { assetClasses: g.assetClasses } : {}),
    ...(g.symbols ? { symbols: g.symbols } : {}),
    ...(g.provider ? { provider: g.provider } : {}),
    ...(g.yahooDataMode ? { yahooDataMode: g.yahooDataMode } : {}),
  };
}

/**
 * Issue #1996 — map a goal-driven screen result onto the
 * shard result shape the parent collates. Counts: a goal run
 * scans stocks + option underlyings; hits are the matches.
 * `full` is the OPAQUE envelope the child's store/deliver
 * steps consume (task id + scenario source + trigger +
 * result); it is STRIPPED from the child output before
 * return, exactly like market results. A "partial" goal run
 * is success with qualification (the #462 vocabulary), never
 * a failure; only "failed" fails the shard, loudly.
 */
export function goalResultToShardResult(input: {
  taskId: string;
  scenarioSource: "built" | "stored";
  trigger: "manual" | "scheduled";
  result: GoalDrivenScreenResult;
  /** Issue #1998: caller run id (D2) the run's captures are keyed by. */
  idempotencyKey?: string;
  /** Issue #4436: carried so the store door can stamp it when the result lacks it. */
  provider?: "yahoo";
  yahooDataMode?: import("./stockScreenPlanner").YahooDataMode;
}): ShardScreenResult {
  const { result } = input;
  const totalScanned = result.counts.stocksScanned + result.counts.optionsUnderlyingsScanned;
  return {
    success: result.status !== "failed",
    timestamp: result.completedAt,
    totalScanned,
    expectedCount: totalScanned,
    matchedCount: result.counts.hits,
    ...(result.pdfKey ? { pdfKey: result.pdfKey } : {}),
    ...(result.xlsxKey ? { xlsxKey: result.xlsxKey } : {}),
    ...(result.csvKey ? { csvKey: result.csvKey } : {}),
    ...(result.status === "failed"
      ? { error: `Goal screen failed (${result.goalKind}/${result.outlook}).` }
      : {}),
    full: {
      taskId: input.taskId,
      scenarioSource: input.scenarioSource,
      trigger: input.trigger,
      result,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      ...(input.provider ? { provider: input.provider } : {}),
      ...(input.yahooDataMode ? { yahooDataMode: input.yahooDataMode } : {}),
    },
  };
}

/** The screen request one shard executes. */
export function shardScreenRequest(command: WorkflowJobCommand): ShardScreenRequest {
  const shard = command.shard;
  return {
    trigger: command.trigger,
    ...(shard?.universe ? { universe: shard.universe } : {}),
    ...(shard?.symbols ? { symbols: shard.symbols } : {}),
    ...(command.provider ? { provider: command.provider } : {}),
    ...(command.filters ? { filters: command.filters } : {}),
    userLogin: command.userLogin,
    ...(command.environment ? { environment: command.environment } : {}),
    ...(command.portfolioContext !== undefined
      ? { portfolioContext: command.portfolioContext }
      : {}),
    ...(command.maxItems !== undefined ? { maxItems: command.maxItems } : {}),
    ...(command.maxSymbols !== undefined ? { maxSymbols: command.maxSymbols } : {}),
    ...(command.traceparent ? { traceparent: command.traceparent } : {}),
  };
}

export async function composeScreenerCollation(
  deps: ScreenerCollationDeps,
  command: WorkflowJobCommand,
  runId: string,
  outcome: JobRunOutcome,
): Promise<WorkflowCollation> {
  const nowMs = deps.nowMs();
  // Issue #7146 — the collation reads the STABLE definition (the
  // seeded `screener` / `goalScreen` spec) for the node paths and
  // shapes, and the stable job's instance for the run's start
  // time. The command's job id is the run identity (the chain
  // id), not an engine job — it has no definition.
  const view = await deps.control.getJob(screenerDefinitionJobId(command));
  const paths = screenerNodePaths(view.definition);
  const startedAtMs = view.instance?.runStartedAt ? Date.parse(view.instance.runStartedAt) : nowMs;
  // Read each node's composed stage-output artifact; a read
  // failure is treated as absent for that node (the ledger
  // still names the failure) and recorded on the shard.
  // Shape: the engine composes a sharded node's output as a
  // per-unit map keyed by unit id and a monolith node's
  // output FLAT (the single unit's output, no wrapper). The
  // definition's effective shape per node is the contract —
  // never a field sniff: the generic chain's flat outputs do
  // not all carry a top-level `timestamp` (only enrich does),
  // so sniffing for one misread monolith analyze/generate/
  // deliver outputs as maps and lost their payload (#6738).
  const shapes = screenerNodeShapes(view.definition);
  const maps = new Map<ScreenerNodeKind, StageOutputMap>();
  const flat = new Map<ScreenerNodeKind, Record<string, unknown>>();
  const readErrors = new Map<ScreenerNodeKind, string>();
  for (const kind of screenerStageKinds()) {
    const path = paths.get(kind);
    if (path === undefined) continue;
    try {
      const value = await deps.stores.artifacts.getArtifact(runId, screenerStageOutputKey(path));
      if (value && typeof value === "object") {
        if (shapes.get(kind) === "monolith") {
          flat.set(kind, value as Record<string, unknown>);
        } else {
          maps.set(kind, value as StageOutputMap);
        }
      }
    } catch (err) {
      readErrors.set(kind, err instanceof Error ? err.message : String(err));
    }
  }
  const outcomes: ShardOutcome[] = [];
  const stageTransitions: StageTransition[] = [];
  // Monolith: a definition with <= 1 shard runs ONE unit whose
  // id is engine-generated (the run id), not the shard id — so
  // neither the stage-output maps nor the ledger are keyed by
  // the shard id. When the command has exactly one shard and
  // the view carries exactly one unit id, that unit IS the
  // shard's unit. (A sharded run keeps per-shard keys.)
  const unitIds = new Set<string>();
  for (const stage of view.stages) {
    for (const unit of stage.units) unitIds.add(unit.unitId);
  }
  const monolithUnitId = command.shards.length === 1 && unitIds.size === 1 ? [...unitIds][0] : null;
  const outputFor = (kind: ScreenerNodeKind, lookupKey: string): Record<string, unknown> | null => {
    const flatEntry = flat.get(kind);
    if (flatEntry) return flatEntry;
    const entry = maps.get(kind)?.[lookupKey];
    return entry && typeof entry === "object" ? entry : null;
  };
  for (const shard of command.shards) {
    const lookupKey = monolithUnitId ?? shard.shardId;
    const entries = ledgerForShard(view.stages, lookupKey);
    let deepest: Record<string, unknown> | null = null;
    for (const kind of screenerStageKinds()) {
      const entry = outputFor(kind, lookupKey);
      if (entry) deepest = entry;
    }
    const shardOutcome = shardOutcomeFromStageOutputs(
      shard.shardId,
      deepest,
      entries,
      // Issue #5922: the generic chain's deepest output carries
      // no expectedCount — the shard's asked-to-consider count
      // rides the command (its explicit symbols; absent for
      // universe shards, where the count stays unknown).
      shard.symbols?.length,
      // Issue #6744: capture/provider linkage lives on the
      // feed output, not the deepest (deliver) output.
      linkageFromStageOutputs(outputFor("feed", lookupKey), deepest),
    );
    if (deepest === null && readErrors.size > 0 && !shardOutcome.error?.includes("never ran")) {
      // An artifact read failed and the shard has no other
      // signal: name the read failure, never a silent gap.
      const first = [...readErrors.values()][0];
      outcomes.push({
        ...shardOutcome,
        error: `${shardOutcome.error ?? "Shard failed."} (stage-output read failed: ${first})`,
      });
    } else {
      outcomes.push(shardOutcome);
    }
    stageTransitions.push(...stageTransitionsForLedger(entries, shardOutcome, nowMs));
  }
  const collation = await finalizeScreenerCollation(
    {
      shardStore: deps.shardStore,
      storeParentReport: deps.storeParentReport,
      stores: deps.stores,
      nowMs: deps.nowMs,
      ...(deps.traceHop ? { traceHop: deps.traceHop } : {}),
    },
    {
      command,
      outcomes,
      lifecycleTransitions: [
        { lifecycle: "Idle", atMs: startedAtMs },
        { lifecycle: "Running", atMs: startedAtMs },
      ],
      stageTransitions,
      screenMode: command.screenMode ?? "deterministic",
      startedAtMs,
      runId,
    },
  );
  // The run-level error is the fallback when no shard names
  // one (the run failed but every shard's signal is empty).
  if (collation.lifecycle === "Failed" && !collation.error && outcome.error) {
    collation.error = outcome.error;
  }
  return collation;
}

export interface ScreenerFinalizeArgs {
  command: WorkflowJobCommand;
  outcomes: ShardOutcome[];
  lifecycleTransitions: Array<{ lifecycle: WorkflowRunLifecycle; atMs: number }>;
  stageTransitions: StageTransition[];
  screenMode: ScreenMode;
  startedAtMs: number;
  /** When set, the collation is written as an artifact on this run. */
  runId?: string;
}

/**
 * Issue #6762 — build the run's resolved dispatch context
 * once, where the command and the collation meet: input from
 * the command (symbols/universe/sector as dispatched, the
 * feed's resolved set as the fallback), defaults the
 * definition builder applied, provenance from the command's
 * broker/mode/schedule tuple, and lineage aggregated from
 * the shard outcomes' feed linkage. The store seam stamps
 * it onto the parent canonical body; fields this builder
 * cannot resolve stay absent here and stamp explicit
 * not-applicable values at the seam.
 */
export function resolvedRunContextForParent(
  command: WorkflowJobCommand,
  collation: WorkflowCollation,
  outcomes: ShardOutcome[],
): ResolvedRunContext {
  const symbols = [
    ...new Set([
      ...command.shards.flatMap((s) =>
        (s.symbols ?? [])
          .map((v) =>
            typeof v === "string"
              ? v
              : typeof (v as { symbol?: unknown })?.symbol === "string"
                ? (v as { symbol: string }).symbol
                : null,
          )
          .filter((v): v is string => v !== null),
      ),
      ...outcomes.flatMap((o) => o.requestedSymbols ?? []),
    ]),
  ];
  const universe =
    command.shards.find((s) => s.universe)?.universe ?? outcomes.find((o) => o.universe)?.universe;
  const requestedMode = command.executionMode;
  const shape = requestedMode?.shape ?? (command.shards.length > 1 ? "sharded" : "monolith");
  const defaultsApplied: Array<{ field: string; value: unknown }> = [];
  if (!requestedMode) {
    defaultsApplied.push({
      field: "executionMode",
      value: { ...screenerDefaultExecutionMode(), shape },
    });
  }
  if (command.deliver === undefined) {
    defaultsApplied.push({ field: "deliver", value: false });
  }
  if (!command.screenMode) {
    defaultsApplied.push({ field: "screenMode", value: "deterministic" });
  }
  const lineageShard = outcomes.find((o) => o.connector || o.snapshotId);
  const captureIds = [...new Set(outcomes.flatMap((o) => o.captureIds ?? []))];
  return {
    input: {
      ...(symbols.length > 0 ? { symbols } : {}),
      ...(universe ? { universe } : {}),
      ...(command.sector ? { sector: command.sector } : {}),
      ...(command.filters ? { filters: command.filters } : {}),
      ...(command.maxItems !== undefined ? { maxItems: command.maxItems } : {}),
      ...(command.maxSymbols !== undefined ? { maxSymbols: command.maxSymbols } : {}),
    },
    defaultsApplied,
    provenance: {
      executionMode: shape,
      syncAsync: "async",
      interface: command.source,
      parallelism: shape,
      parallelCount: outcomes.length,
      submittedVia: command.source,
      ...(collation.deliveredShards.length > 0 ? { deliveredVia: "deliver-stage" } : {}),
      ...(command.scheduleId ? { scheduleId: command.scheduleId } : {}),
      ...(command.goalId ? { goalId: command.goalId } : {}),
      jobType: command.goalScreen ? "goalScreen" : "screener",
      ...(command.broker ? { brokerId: command.broker } : {}),
      ...(command.mode ? { tradingMode: command.mode } : {}),
      workflowId: collation.workflowId,
      workflowName: `${command.goalScreen ? "Goal screen" : "Screener"} — ${command.jobId}`,
      workflowType: command.goalScreen ? "goalScreen" : "screener",
    },
    lineage: {
      ...((lineageShard?.connector ?? command.provider)
        ? { connector: lineageShard?.connector ?? command.provider }
        : {}),
      ...(lineageShard?.connectorVersion
        ? { connectorVersion: lineageShard.connectorVersion }
        : {}),
      ...(lineageShard?.snapshotId ? { snapshotId: lineageShard.snapshotId } : {}),
      ...(lineageShard?.freshness ? { freshness: lineageShard.freshness } : {}),
      captureIds,
    },
  };
}

/**
 * The flow's tail, shared by the engine composer and the ND
 * refusal path: collate → linkage → project-final legs →
 * store-parent → (when a runId is given) collation artifact.
 * Projection and parent-store failures never fail the run:
 * a failed project or store is recorded in the result and
 * the run continues.
 */
export async function finalizeScreenerCollation(
  deps: ScreenerFinalizeDeps,
  args: ScreenerFinalizeArgs,
): Promise<WorkflowCollation> {
  const { command, outcomes, stageTransitions } = args;
  const nowMs = deps.nowMs();
  const workflowId = workflowIdForJob(command.jobId);
  const lifecycleTransitions = [...args.lifecycleTransitions];
  if (outcomes.some((o) => o.status !== "completed")) {
    lifecycleTransitions.push({ lifecycle: "BudgetConstrained", atMs: nowMs });
  }
  const collation: WorkflowCollation = collateShards(
    command.jobId,
    workflowId,
    outcomes,
    lifecycleTransitions,
    stageTransitions,
  );
  lifecycleTransitions.push({
    lifecycle: collation.lifecycle,
    atMs: nowMs,
  });
  collation.lifecycleTransitions = [...lifecycleTransitions];
  // Issue #2530: the mode the run executed in, on the run's
  // collation record (always set by the finalize tail).
  collation.screenMode = args.screenMode;
  // Issue #2910 (G3): parent/child linkage, set before
  // projection so the projected parent row carries it too.
  // Market shards link by canonical run id
  // (`screener:<timestamp>`); goal shards link by report
  // id (their rows key on `goal-screen:<taskId>`, not on a
  // timestamp, so no run id is derived for them).
  collation.childRunIds = command.goalScreen
    ? []
    : outcomes
        .map((o) => (o.timestamp ? `screener:${o.timestamp}` : null))
        .filter((id): id is string => id !== null);
  collation.childReportIds = outcomes
    .map((o) => o.reportId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  // Project the final parent row + one row per shard. The
  // collation already carries the final lifecycle (computed
  // from the child outputs' stored flags) and the error maps,
  // so this single write closes the run — no second
  // project-close step. The parent collates what the engine
  // did, and (since #2910) stores one parent canonical row
  // from that collation in the step below. It never delivers.
  const legs: LegOutcome[] = [
    {
      stepId: "parent",
      capabilityId: SCREENER_SCREEN_CAPABILITY,
      stage: "deliver",
      status: collation.lifecycle === "Failed" ? "failed" : "completed",
      detail: collationDetail(collation),
      result: { shardJobIds: [command.jobId], result: collation },
    },
  ];
  // One row per shard. A shard the engine already projected
  // replays as a no-op (same status); a shard with no row
  // (projection failed, errored before projection, or timed
  // out) gains its record here.
  for (const o of outcomes) {
    if (o.status === "completed") {
      legs.push({
        stepId: o.shardId,
        capabilityId: SCREENER_SCREEN_CAPABILITY,
        stage: "analysis",
        status: "completed",
        detail: `Shard ${o.shardId} completed.`,
        ...(o.workflowRunId ? { workflowRunId: o.workflowRunId } : {}),
        result: {
          shardJobIds: [`shard:${o.shardId}`],
          result: {
            shardId: o.shardId,
            status: "completed",
            totalScanned: o.totalScanned ?? 0,
            expectedCount: o.expectedCount ?? 0,
            matchedCount: o.matchedCount ?? 0,
            pdfKey: o.pdfKey,
            ...(o.xlsxKey ? { xlsxKey: o.xlsxKey } : {}),
            ...(o.csvKey ? { csvKey: o.csvKey } : {}),
            stored: o.stored ?? false,
            delivered: o.delivered ?? false,
            ...(o.captureIds ? { captureIds: o.captureIds } : {}),
            ...(o.provider ? { provider: o.provider } : {}),
            ...(o.generatedArtifactId ? { generatedArtifactId: o.generatedArtifactId } : {}),
            ...(o.canonicalStatus ? { canonicalStatus: o.canonicalStatus } : {}),
            ...(o.formatsGenerated ? { formatsGenerated: o.formatsGenerated } : {}),
            ...(o.opportunityCount !== undefined ? { opportunityCount: o.opportunityCount } : {}),
            ...(o.universe ? { universe: o.universe } : {}),
            ...(o.storeError ? { storeError: o.storeError } : {}),
            ...(o.deliverError ? { deliverError: o.deliverError } : {}),
            ...(o.deliverSkipped ? { deliverSkipped: true } : {}),
            ...(o.deliverSkipReason ? { deliverSkipReason: o.deliverSkipReason } : {}),
          },
        },
      });
      continue;
    }
    legs.push({
      stepId: o.shardId,
      capabilityId: SCREENER_SCREEN_CAPABILITY,
      stage: "analysis",
      status: "failed",
      detail:
        o.status === "timed_out"
          ? `Shard ${o.shardId} timed out: ${o.error ?? "deadline exceeded"}.`
          : `Shard ${o.shardId} failed: ${o.error ?? "screen failed"}`,
      ...(o.workflowRunId ? { workflowRunId: o.workflowRunId } : {}),
      result: {
        shardJobIds: [`shard:${o.shardId}`],
        result: {
          shardId: o.shardId,
          status: o.status,
          ...(o.status === "timed_out" ? { timedOut: true } : {}),
          totalScanned: o.totalScanned ?? 0,
          expectedCount: o.expectedCount ?? 0,
          matchedCount: o.matchedCount ?? 0,
          error: o.error,
        },
      },
    });
  }
  warnUnprojected(
    command.jobId,
    "deliver",
    await projectBestEffort(deps.shardStore, command.tenantId, command.jobId, legs, nowMs),
  );
  // Issue #2428 (Agent Mesh S17): one "projection" hop per
  // shard leg + one for the final parent leg, mirroring the
  // retired child flow's project step (project-shard, one
  // per child) and the parent flow's project-final. The
  // mesh read surface assembles one trace from these hops +
  // the rows; without them the trace breaks at projection.
  // Best-effort: a throwing recorder never fails the run.
  if (deps.traceHop) {
    for (const o of outcomes) {
      try {
        await deps.traceHop(command, { kind: "projection", operation: "project-shard" });
      } catch {
        // Tracing degrades; the run does not (the #1743 rule).
      }
    }
    try {
      await deps.traceHop(command, { kind: "projection", operation: "project-final" });
    } catch {
      // Tracing degrades; the run does not (the #1743 rule).
    }
  }

  // Issue #2910 (G3): one canonical mas_reports row for the
  // parent run (generationId = jobId), carrying the
  // collation summary, partial qualification, per-format
  // keys, and the child linkage above — summary only, no
  // bulk data, no fabricated results. Best-effort like a
  // child store: a store error is recorded on the
  // collation and the run continues; when no parent store
  // is configured the step is skipped and the collation
  // simply carries no parentReport outcome. The parent
  // store never delivers (children own delivery).
  if (deps.storeParentReport) {
    try {
      collation.parentReport = await deps.storeParentReport(
        {
          jobId: command.jobId,
          userLogin: command.userLogin,
          trigger: command.trigger,
          goalScreen: Boolean(command.goalScreen),
          collation,
          childRunIds: collation.childRunIds ?? [],
          childReportIds: collation.childReportIds ?? [],
          ...(command.shards.find((s) => s.universe)?.universe
            ? { universe: command.shards.find((s) => s.universe)!.universe }
            : outcomes.find((o) => o.universe)?.universe
              ? { universe: outcomes.find((o) => o.universe)!.universe }
              : {}),
          // Issue #6752: the parent record carries the run's
          // full requested symbol set — the command's explicit
          // symbols when it named them, else the feed's resolved
          // universe symbols from the shard outcomes. A universe
          // run's record never presents one partition as the run.
          ...(() => {
            const symbols = [
              ...new Set([
                ...command.shards.flatMap((s) =>
                  (s.symbols ?? [])
                    .map((v) =>
                      typeof v === "string"
                        ? v
                        : typeof (v as { symbol?: unknown })?.symbol === "string"
                          ? (v as { symbol: string }).symbol
                          : null,
                    )
                    .filter((v): v is string => v !== null),
                ),
                ...outcomes.flatMap((o) => o.requestedSymbols ?? []),
              ]),
            ];
            return symbols.length > 0 ? { symbols } : {};
          })(),
          // Issue #6762: the resolved dispatch context, built
          // once here and stamped at the store seam.
          resolvedRunContext: resolvedRunContextForParent(command, collation, outcomes),
          createdAt: new Date(nowMs).toISOString(),
        },
        command.userLogin,
      );
    } catch (err) {
      collation.parentReport = {
        stored: false,
        storeError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  if (args.runId && deps.stores) {
    await deps.stores.artifacts.putArtifact(args.runId, SCREENER_COLLATION_ARTIFACT_KEY, collation);
  }
  return collation;
}

/**
 * Announce: the parent row exists from the start, so
 * jobs/history shows progress while the run executes. The
 * submitted leg keys on result.jobId (the projector's
 * submitted rule); the final leg keys on shardJobIds —
 * both resolve to the parent job id, so announce and
 * final are versions of ONE row, not two rows.
 */
export async function projectScreenerAnnounce(
  deps: { shardStore: ShardJobStore | null; nowMs: () => number },
  command: WorkflowJobCommand,
  screenMode: ScreenMode = "deterministic",
): Promise<{ projected: boolean; error?: string }> {
  const result = await projectBestEffort(
    deps.shardStore,
    command.tenantId,
    command.jobId,
    [
      {
        stepId: "parent",
        capabilityId: SCREENER_SCREEN_CAPABILITY,
        stage: "feed",
        status: "submitted",
        detail: `Workflow started: ${command.shards.length} shard(s), trigger ${command.trigger}, mode ${screenMode}.`,
        result: { jobId: command.jobId },
      },
    ],
    deps.nowMs(),
  );
  warnUnprojected(command.jobId, "feed", result);
  return result;
}
