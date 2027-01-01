/**
 * SupraTap manual-surface service (#7683 slice C): the deterministic
 * reads behind the DataHub manual tabs — Universes, Yahoo-only,
 * Broker + gap-fill, Runs provenance. Every row derives from the
 * one seed definitions (seeds/universes, seeds/providers,
 * seeds/feedJobs) or the stored feed-dataset artifacts; nothing is
 * copied into a second list and no source is fetched on a read.
 * Scheduling is not here: SupraTik owns when (identical operation
 * name), SupraFlo executes, ExpHub renders — this service names no
 * cadence, cron, or next-run field.
 */
import {
  UNIVERSE_DEFINITIONS,
  type UniverseKind,
  type UniverseSource,
} from "../seeds/universes";
import { PROVIDER_DEFINITIONS } from "../seeds/providers";
import { FEED_JOB_SEEDS } from "../seeds/feedJobs";
import {
  yahooDataModeLabel,
  type YahooDataMode,
} from "../adapters/providers/yahoo/yahooDataMode";
import {
  feedDatasetRowCount,
  type FeedDatasetArtifact,
  type FeedDatasetStore,
} from "../feed/ports/feedDatasetPorts";

export interface UniverseRow {
  id: string;
  label: string;
  pickerLabel: string;
  kind: UniverseKind;
  source: UniverseSource;
  minMembers: number;
  alias: string | null;
  screener: boolean;
  description: string | null;
  gicsName: string | null;
  spdrEtf: string | null;
}

export function listUniverses(input: {
  kind?: UniverseKind;
  source?: UniverseSource;
  screenerOnly?: boolean;
}): UniverseRow[] {
  return UNIVERSE_DEFINITIONS.filter(
    (u) =>
      (input.kind === undefined || u.kind === input.kind) &&
      (input.source === undefined || u.source === input.source) &&
      (!input.screenerOnly || u.screener === true),
  ).map((u) => ({
    id: u.id,
    label: u.label ?? u.pickerLabel,
    pickerLabel: u.pickerLabel,
    kind: u.kind,
    source: u.source,
    minMembers: u.minMembers,
    alias: u.alias ?? null,
    screener: u.screener === true,
    description: u.description ?? null,
    gicsName: u.gicsName ?? null,
    spdrEtf: u.spdrEtf ?? null,
  }));
}

export type TapDataModeId = "yahoo-only" | "broker-yahoo";

export interface TapDataModeRow {
  id: TapDataModeId;
  label: string;
  /** Provider that serves the dataset in this mode. */
  providerId: string;
  /** Broker selectable in this mode; null in Yahoo-only (no broker). */
  brokerIds: string[];
  /** Gap-fill provider for missing rows; null when nothing fills. */
  gapFillProviderId: string | null;
  /** Yahoo delayed-quote vocabulary carried on the run record. */
  yahooMode: YahooDataMode;
  yahooModeLabel: string;
  description: string;
}

/**
 * The two manual data modes, derived from the provider definitions:
 * Yahoo-only serves the full dataset from Yahoo (full-dataset
 * testing mode, no broker, no gap-fill); Broker + gap-fill serves
 * from the selected broker and fills gaps from Yahoo (gap-fill
 * mode). Broker ids are the adapter-backed broker definitions —
 * never a hand list.
 */
export function listDataModes(input: {
  mode?: TapDataModeId;
}): TapDataModeRow[] {
  const brokerIds = PROVIDER_DEFINITIONS.filter(
    (p) => p.kind === "broker" && p.adapterBacked,
  ).map((p) => p.id);
  const rows: TapDataModeRow[] = [
    {
      id: "yahoo-only",
      label: "Yahoo only (no broker)",
      providerId: "yahoo",
      brokerIds: [],
      gapFillProviderId: null,
      yahooMode: "full-dataset",
      yahooModeLabel: yahooDataModeLabel("full-dataset"),
      description:
        "Entire dataset from Yahoo delayed quotes, stocks only; no broker is contacted and no gap-fill runs.",
    },
    {
      id: "broker-yahoo",
      label: "Broker + Yahoo gap-fill",
      providerId: "broker",
      brokerIds,
      gapFillProviderId: "yahoo",
      yahooMode: "gap-fill",
      yahooModeLabel: yahooDataModeLabel("gap-fill"),
      description:
        "Selected broker serves first; gaps in the broker dataset are filled from Yahoo delayed quotes, stocks only, and the run record names the mode.",
    },
  ];
  return input.mode ? rows.filter((r) => r.id === input.mode) : rows;
}

export interface ProviderRow {
  id: string;
  displayName: string;
  kind: "broker" | "pure";
  adapterKind: string;
  lifecycleState: string;
  precedence: number;
  capability: string;
  description: string;
  adapterBacked: boolean;
  executionAdapter: boolean;
}

/** Provider/broker census from the one definition list; no credential reference or config is served. */
export function listProviders(input: {
  kind?: "broker" | "pure";
}): ProviderRow[] {
  return PROVIDER_DEFINITIONS.filter(
    (p) => input.kind === undefined || p.kind === input.kind,
  ).map((p) => ({
    id: p.id,
    displayName: p.displayName,
    kind: p.kind,
    adapterKind: p.adapterKind,
    lifecycleState: p.lifecycleState,
    precedence: p.precedence,
    capability: p.capability,
    description: p.description,
    adapterBacked: p.adapterBacked,
    executionAdapter: p.executionAdapter,
  }));
}

export interface FeedJobRow {
  jobId: string;
  sourceId: string;
  dataset: string;
  family: string | null;
  label: string;
  consumers: string[];
  parameterizedUniverse: boolean;
  indices: string[];
  adapterKind: string | null;
  freshnessDays: number | null;
}

/** Feed-job catalogue from the seed definitions; scheduling fields are deliberately absent. */
export function listFeedJobs(input: {
  sourceId?: string;
  dataset?: string;
}): FeedJobRow[] {
  return FEED_JOB_SEEDS.filter(
    (j) =>
      (input.sourceId === undefined || j.sourceId === input.sourceId) &&
      (input.dataset === undefined || j.dataset === input.dataset),
  ).map((j) => ({
    jobId: j.jobId,
    sourceId: j.sourceId,
    dataset: j.dataset,
    family: j.family ?? null,
    label: j.label,
    consumers: [...(j.consumers ?? [])],
    parameterizedUniverse: j.parameterizedUniverse === true,
    indices: [...(j.indices ?? [])],
    adapterKind: j.adapterKind ?? null,
    freshnessDays: j.freshnessDays ?? null,
  }));
}

export interface RunProvenanceRow {
  artifactId: string;
  jobId: string;
  sourceId: string;
  dataset: string;
  elements: string[];
  providerId: string;
  asOf: string;
  rowsPersisted: number;
  universe: {
    kind: string;
    label: string;
    index: string | null;
    snapshotDate: string | null;
    sourceLabel: string | null;
    size: number;
  };
  run: {
    runId: string;
    trigger: string;
    kind: string | null;
    startedAt: string;
    finishedAt: string;
    status: string;
    requested: number;
    received: number;
    failed: number;
    missingSymbols: string[];
    codedError: string | null;
    errorMessage: string | null;
  };
}

function provenanceRow(artifact: FeedDatasetArtifact): RunProvenanceRow {
  return {
    artifactId: artifact.id,
    jobId: artifact.jobId,
    sourceId: artifact.sourceId,
    dataset: artifact.dataset,
    elements: [...artifact.elements],
    providerId: artifact.providerId,
    asOf: artifact.asOf,
    rowsPersisted: feedDatasetRowCount(artifact),
    universe: {
      kind: artifact.universe.kind,
      label: artifact.universe.label,
      index:
        artifact.universe.kind === "index" ? artifact.universe.index : null,
      snapshotDate: artifact.universe.snapshotDate,
      sourceLabel: artifact.universe.sourceLabel,
      size: artifact.universe.size,
    },
    run: {
      runId: artifact.run.runId,
      trigger: artifact.run.trigger,
      kind: artifact.run.kind ?? null,
      startedAt: artifact.run.startedAt,
      finishedAt: artifact.run.finishedAt,
      status: artifact.run.status,
      requested: artifact.run.requested,
      received: artifact.run.received,
      failed: artifact.run.failed,
      missingSymbols: [...artifact.run.missingSymbols],
      codedError: artifact.run.codedError,
      errorMessage: artifact.run.errorMessage,
    },
  };
}

export interface RunsProvenanceResult {
  configured: boolean;
  error: { code: string; message: string } | null;
  runs: RunProvenanceRow[];
}

/**
 * Runs provenance from stored artifacts only (descriptor, never the
 * dataset rows). An unbound store is a named not-configured result,
 * never an invented empty history presented as fact.
 */
export async function listRunProvenance(
  store: FeedDatasetStore | null,
  input: { sourceId: string; dataset: string; limit?: number },
): Promise<RunsProvenanceResult> {
  if (!store) {
    return {
      configured: false,
      error: {
        code: "FAILURE_FEED_DATASET_STORE_UNBOUND",
        message:
          "Feed dataset store is not bound on this host (AGENT_DB absent); run provenance cannot be read and no history is invented.",
      },
      runs: [],
    };
  }
  const artifacts = await store.listRuns(
    input.sourceId as FeedDatasetArtifact["sourceId"],
    input.dataset,
    input.limit ?? 10,
  );
  return { configured: true, error: null, runs: artifacts.map(provenanceRow) };
}
