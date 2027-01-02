/**
 * Stock-screen run spec contract (leaf): the normalized spec,
 * provenance, delivery envelope, and pure spec derivations shared
 * by routes, goal dispatch, and the workflow broker without
 * pulling the spec builder graph into type consumers.
 */
import { normalizeJobRunTrigger, type JobRunTrigger   } from "@supra/flo/data/ports/jobRunRecordPorts";
import type { StockScreenProvider } from "../supra/suprareg/client/stockScreenProviders";
import type { StageChainConfig, StockScreenerFilter } from "../types";
import type { DeliverSkipReason } from "@supra/set";

/** The per-request delivery envelope, defined once here. */
export interface StockScreenDelivery {
  emailTo?: string;
  pushToSlack?: boolean;
  slackChannel?: string;
  webhookUrl?: string;
  generatePdf?: boolean;
}

export type StockScreenSource =
  | "etrade"
  | "market-data"
  | "goal"
  | "nlq"
  | "mesh"
  | "research"
  | "premium"
  | "scheduled"
  | "broker";

/**
 * Issue #2908 (G1 under #2764) — the run's trigger vocabulary.
 * The workflow command's trigger stays "manual" | "scheduled"
 * (workflowPorts validation); this richer trigger is the spec's
 * provenance record and maps to the workflow trigger via
 * workflowTriggerForSpec. "research" is the research-tab
 * screener (the market-data screen route); "nlq" / "mesh"
 * are the chat / mesh-door screens, whose commands carry
 * specTrigger (workflowPorts) so the provenance survives
 * the workflow hop instead of collapsing to "manual".
 */
export type StockScreenTrigger = JobRunTrigger | "nlq" | "mesh" | "goal" | "research";

/** Issue #2908 (G1) — a pattern pinned at run creation: id + version, never re-resolved downstream. */
export interface StockScreenPatternRef {
  patternId: string;
  version: string;
}

/** Issue #2908 (G1) — a preset resolved at run time: id + resolution timestamp. */
export interface StockScreenPresetRef {
  presetId: string;
  resolvedAt: string;
}

/** Issue #2908 (G1) — the provenance fields every path populates; all but trigger are optional because a path records only what it knows (genuinely unavailable fields stay absent, never fabricated). */
export interface StockScreenRunProvenance {
  trigger?: StockScreenTrigger;
  userLogin?: string;
  scheduleId?: string;
  jobId?: string;
  goalId?: string;
  patternRef?: StockScreenPatternRef;
  presetRef?: StockScreenPresetRef;
  /**
   * Issue #2909 (G2): run qualifications for pattern guardrails
   * with no filter field — human lines naming each guardrail
   * and stating it is not enforced. Recorded on the canonical
   * body and shown on replay; never converted into filters.
   */
  patternQualifications?: string[];
  /** #7838: Yahoo data mode provenance; brokerInvolved=false = Yahoo only, zero broker calls. */
  dataMode?: "broker-yahoo" | "yahoo-only" | null;
  brokerInvolved?: boolean;
}

/**
 * The normalized run spec both REST routes execute from. `minScore`
 * is carried for compatibility (the #959 envelope field) and is
 * never forwarded into the engine filter — `filters` already
 * excludes it, as parseStockScreenRequest splits it out.
 */
export interface StockScreenRunSpec extends StockScreenRunProvenance {
  source: StockScreenSource;
  /** Issue #4431 (S5/N3): the tenant-resolved provider the routes stamp. Undefined for goal
   * (goal-owned); never a per-route hardcode. */
  provider?: StockScreenProvider;
  /** Issue #6761: manual sources (market-data, broker, etrade) resolve delivery from envelope > settings > env > default; goal/other sources keep deliver false. */
  deliver: boolean;
  /** Issue #6761: the coded reason delivery is skipped, when deliver is false for a manual source. */
  deliverSkipReason?: DeliverSkipReason;
  filters: StockScreenerFilter;
  universe: string;
  /**
   * Issue #6682: explicit tickers the run screens (the request's
   * symbols envelope). Present ⇒ the command carries a symbols shard
   * and the feed fetches exactly these; absent ⇒ universe-scoped.
   */
  symbols?: string[];
  minScore?: number;
  asyncRequested: boolean;
  delivery: StockScreenDelivery;
  /**
   * Issue #4280 ([One engine] #3550 S5): the stage-chain config the
   * scheduled run was armed with — carried onto the workflow command
   * so the deliver stage bridges serve + deliver with its delays.
   * Absent = the unchained immediate bridge.
   */
  stageChain?: StageChainConfig;
  screenMode?: "non-deterministic";
  screenIntent?: string;
  /** Issue #7838: the caller's validated execution mode (#4363), carried onto the workflow command by the broker. */
  executionMode?: import("../supra/supraflo/core/jobExecutionMode").JobExecutionMode;
  /** Issue #2882: goal provenance, present only on source "goal" specs. Kept as a reference, never flattened into the filter. */
  goal?: {
    goalKind: string;
    outlook: string;
    structures: string[];
  };
  /**
   * Issue #2908 (G1): the run trigger. The builder always sets
   * it (goal source -> "goal", nlq/mesh sources -> "copilot"
   * (#5053: a chat screen is a copilot dispatch), otherwise
   * "manual" unless the caller passes one); hand-built specs must
   * set it too — downstream code never re-derives it, and the UI
   * renders a missing trigger as "unknown", never as "scheduled".
   */
  trigger: StockScreenTrigger;
}

/**
 * Issue #2908 (G1): overlay provenance onto a spec without
 * re-deriving anything. Only defined values win; a path that
 * does not know a field leaves it absent rather than
 * fabricating it. Pure — used by REST (builder), scheduled,
 * NLQ, mesh, goal, and research paths alike.
 */
export function withRunProvenance(
  spec: StockScreenRunSpec,
  provenance: StockScreenRunProvenance,
): StockScreenRunSpec {
  const out: StockScreenRunSpec = { ...spec };
  if (provenance.trigger !== undefined) out.trigger = provenance.trigger;
  if (provenance.userLogin !== undefined) out.userLogin = provenance.userLogin;
  if (provenance.scheduleId !== undefined) out.scheduleId = provenance.scheduleId;
  if (provenance.jobId !== undefined) out.jobId = provenance.jobId;
  if (provenance.goalId !== undefined) out.goalId = provenance.goalId;
  if (provenance.patternRef !== undefined) out.patternRef = provenance.patternRef;
  if (provenance.presetRef !== undefined) out.presetRef = provenance.presetRef;
  if (provenance.patternQualifications !== undefined)
    out.patternQualifications = provenance.patternQualifications;
  if (provenance.dataMode !== undefined) out.dataMode = provenance.dataMode;
  if (provenance.brokerInvolved !== undefined) out.brokerInvolved = provenance.brokerInvolved;
  return out;
}

/** Issue #2908 (G1): the workflow command trigger for a spec — the
 * five dispatch modes pass through (#5052); a source-only spec
 * trigger (nlq / mesh / goal / research) commands as manual, as
 * before. The spec's own trigger rides the command as specTrigger. */
export function workflowTriggerForSpec(spec: StockScreenRunSpec): JobRunTrigger {
  return normalizeJobRunTrigger(spec.trigger);
}

/**
 * Issue #2908 (G1): the spec fields a canonical mas_reports
 * body carries, as a spreadable object (defined fields only).
 * Canonical writers spread this instead of re-deriving
 * trigger/userLogin/refs by hand from the run result.
 */
export function specCanonicalFields(spec: StockScreenRunSpec): Record<string, unknown> {
  return {
    trigger: spec.trigger,
    ...(spec.userLogin !== undefined ? { userLogin: spec.userLogin } : {}),
    ...(spec.scheduleId !== undefined ? { scheduleId: spec.scheduleId } : {}),
    ...(spec.jobId !== undefined ? { jobId: spec.jobId } : {}),
    ...(spec.goalId !== undefined ? { goalId: spec.goalId } : {}),
    ...(spec.patternRef !== undefined ? { patternRef: spec.patternRef } : {}),
    ...(spec.presetRef !== undefined ? { presetRef: spec.presetRef } : {}),
    ...(spec.patternQualifications !== undefined
      ? { patternQualifications: spec.patternQualifications }
      : {}),
    ...(spec.dataMode !== undefined ? { dataMode: spec.dataMode } : {}),
    ...(spec.brokerInvolved !== undefined ? { brokerInvolved: spec.brokerInvolved } : {}),
  };
}

export type BuildStockScreenRunSpecResult =
  { ok: true; spec: StockScreenRunSpec } | { ok: false; error: string };
