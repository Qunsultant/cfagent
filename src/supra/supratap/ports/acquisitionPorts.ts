/**
 * SupraTap one-job acquisition ports (plan Slice 3, #7665).
 *
 * The runner skeleton (core/acquisition/acquisitionJob.ts) owns no
 * source, universe, or storage implementation: every varying leg is
 * injected through these ports, so a broker source, a provider
 * source, and Yahoo as primary or gap-fill are the same shape.
 * Deterministic only: nothing for agents or Durable Objects.
 */

/** Live versus delayed classification, carried per value, never inferred. */
export type AcquisitionTimeliness = "live" | "delayed";

/** One source row: canonical fields for one symbol, with provenance. */
export interface AcquisitionSourceRow {
  symbol: string;
  /** Canonical dataset fields; null/absent means the source lacks it. */
  fields: Readonly<Record<string, unknown>>;
  /** Verified against the requested source; a mismatch refuses the run. */
  sourceId: string;
  /** ISO timestamp the value is as of at the source. */
  asOf: string;
  timeliness: AcquisitionTimeliness;
}

export interface AcquisitionSourceRequest {
  sourceId: string;
  dataset: string;
  symbols: readonly string[];
  /** Only these fields are wanted (gap-fill asks for missing fields only). */
  fields: readonly string[];
  shardKey: string;
}

/** A registered source adapter behind the one provider port family. */
export interface AcquisitionSourcePort {
  fetch(request: AcquisitionSourceRequest): Promise<readonly AcquisitionSourceRow[]>;
}

/** The stored universe artifact a run declares as its dependency. */
export interface UniverseArtifact {
  universe: string;
  /** Snapshot identity recorded on the merged artifact. */
  snapshotId: string;
  symbols: readonly string[];
  asOf: string;
}

/**
 * Declared universe dependency: the runner resolves the stored
 * artifact and, when it is missing or stale, either refuses by name
 * or dispatches hydration as its own job and re-resolves once.
 * Hydration is never embedded inside a data run.
 */
export interface UniverseDependencyPort {
  resolve(universe: string): Promise<UniverseArtifact | null>;
  /** Dispatch the universe hydration job; resolves when it settles. */
  dispatchHydration(universe: string): Promise<void>;
}

/** Persistence for the one merged artifact per run. */
export interface AcquisitionArtifactPort<TArtifact> {
  persist(artifact: TArtifact): Promise<void>;
}

/**
 * Structural step-registry port: the acquisition step registers on
 * the host pipeline registry by shape, never by importing the
 * executing capability's internals. The host context carries more
 * fields; the step reads only jobId and declared params.
 */
export interface AcquisitionStepContext {
  jobId: string;
  params: Record<string, unknown>;
}

export interface AcquisitionStepResult {
  output?: unknown;
  descriptor?: string;
}

export interface AcquisitionStepRegistry {
  register(
    name: string,
    handler: (ctx: AcquisitionStepContext) => Promise<AcquisitionStepResult>,
  ): unknown;
}
