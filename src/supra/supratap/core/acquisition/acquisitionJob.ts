/**
 * The one SupraTap acquisition job (plan Slice 3, #7665).
 *
 * Template Method skeleton: validate parameters -> resolve the
 * declared universe dependency -> plan shards by shardSize ->
 * invoke the primary source per shard -> gap-fill only missing
 * symbols/fields -> merge with per-field provenance -> account
 * completeness, delayed values, and freshness -> persist the one
 * merged artifact. Dataset variation lives in datasetStrategies;
 * source variation lives in adapters behind acquisitionPorts.
 *
 * Single-source, primary plus gap-fill, and Yahoo-only runs are
 * parameterizations of this one implementation: there is no Yahoo
 * branch, no broker branch, and no per-dataset runner. Yahoo as
 * primary with Yahoo (or none) as gap-fill, and a broker primary
 * completed by Yahoo, execute the identical skeleton and produce
 * the identical artifact shape; delayed values are labelled from
 * source provenance, never assumed from the source name.
 *
 * Cadence is not a parameter: freshnessBudgetMs is the declared
 * data-quality budget; when the job runs is the scheduling
 * capability's decision. Deterministic only.
 */
import type {
  AcquisitionArtifactPort,
  AcquisitionSourcePort,
  AcquisitionSourceRow,
  UniverseArtifact,
  UniverseDependencyPort,
} from "../../ports/acquisitionPorts";
import {
  ACQUISITION_ERROR_CODES,
  ACQUISITION_JOB_ID,
  AcquisitionJobError,
  positiveInt,
  validateAcquisitionParameters,
  type AcquisitionParameters,
} from "./acquisitionDefinition";
import type { DatasetStrategy } from "./datasetStrategies";
import {
  mergeShardRows,
  type MergedAcquisitionArtifact,
  type MergedSymbolRow,
} from "./mergedArtifact";

export * from "./acquisitionDefinition";
export type * from "./mergedArtifact";

export interface AcquisitionJobDeps {
  universeDependency: UniverseDependencyPort;
  /** Resolve a registered source id to its adapter port. */
  sourceFor(sourceId: string): AcquisitionSourcePort;
  artifactStore?: AcquisitionArtifactPort<MergedAcquisitionArtifact>;
  now?: () => Date;
  /** Shards a prior attempt completed; never re-executed on retry. */
  completedShardKeys?: readonly string[];
  onShardComplete?: (
    shardKey: string,
    rows: MergedSymbolRow[],
  ) => Promise<void> | void;
  /** Rows carried from checkpointed shards, merged into the artifact. */
  checkpointRows?: readonly MergedSymbolRow[];
}

/** Divide symbols into named shards of the declared size, order preserved. */
export function planAcquisitionShards(
  symbols: readonly string[],
  shardSize: number,
): Array<{ shardKey: string; symbols: string[] }> {
  positiveInt(shardSize, "shardSize");
  const shards: Array<{ shardKey: string; symbols: string[] }> = [];
  for (let i = 0; i < symbols.length; i += shardSize) {
    shards.push({
      shardKey: `s${shards.length}`,
      symbols: symbols.slice(i, i + shardSize),
    });
  }
  return shards;
}

async function resolveUniverse(
  params: AcquisitionParameters,
  deps: AcquisitionJobDeps,
  now: Date,
): Promise<UniverseArtifact> {
  const fresh = (
    artifact: UniverseArtifact | null,
  ): artifact is UniverseArtifact =>
    artifact !== null &&
    now.getTime() - Date.parse(artifact.asOf) <= params.freshnessBudgetMs;
  let artifact = await deps.universeDependency.resolve(params.universe);
  if (!fresh(artifact) && params.universeDependency === "dispatch-and-wait") {
    await deps.universeDependency.dispatchHydration(params.universe);
    artifact = await deps.universeDependency.resolve(params.universe);
  }
  if (!artifact) {
    throw new AcquisitionJobError(
      ACQUISITION_ERROR_CODES.universeMissing,
      `Universe "${params.universe}" has no stored artifact; hydration is a declared dependency, never embedded in a data run.`,
    );
  }
  if (now.getTime() - Date.parse(artifact.asOf) > params.freshnessBudgetMs) {
    throw new AcquisitionJobError(
      ACQUISITION_ERROR_CODES.universeStale,
      `Universe "${params.universe}" artifact ${artifact.snapshotId} is older than the declared freshness budget (${params.freshnessBudgetMs}ms).`,
    );
  }
  if (artifact.symbols.length === 0) {
    throw new AcquisitionJobError(
      ACQUISITION_ERROR_CODES.emptyUniverse,
      `Universe "${params.universe}" artifact ${artifact.snapshotId} carries no symbols.`,
    );
  }
  return artifact;
}

function verifyRows(
  rows: readonly AcquisitionSourceRow[],
  sourceId: string,
): Map<string, AcquisitionSourceRow> {
  const bySymbol = new Map<string, AcquisitionSourceRow>();
  for (const row of rows) {
    if (row.sourceId !== sourceId) {
      throw new AcquisitionJobError(
        ACQUISITION_ERROR_CODES.sourceIdentity,
        `Source envelope named "${row.sourceId}" for a "${sourceId}" acquisition; the result was refused, not relabelled.`,
      );
    }
    bySymbol.set(row.symbol, row);
  }
  return bySymbol;
}

async function runShard(
  shard: { shardKey: string; symbols: string[] },
  params: AcquisitionParameters,
  strategy: DatasetStrategy,
  deps: AcquisitionJobDeps,
  now: Date,
): Promise<{ rows: MergedSymbolRow[]; primaryComplete: number }> {
  const primaryRows = verifyRows(
    await deps.sourceFor(params.primarySource).fetch({
      sourceId: params.primarySource,
      dataset: strategy.dataset,
      symbols: shard.symbols,
      fields: strategy.requiredFields,
      shardKey: shard.shardKey,
    }),
    params.primarySource,
  );
  const primaryComplete = shard.symbols.filter((s) =>
    strategy.isComplete(primaryRows.get(s)),
  ).length;
  const gapFillRows = new Map<string, AcquisitionSourceRow>();
  if (params.gapFillSource) {
    const wanted = shard.symbols
      .map((symbol) => ({
        symbol,
        fields: strategy.missingFields(primaryRows.get(symbol)),
      }))
      .filter((entry) => entry.fields.length > 0);
    if (wanted.length > 0) {
      const fields = [...new Set(wanted.flatMap((entry) => entry.fields))];
      for (const [symbol, row] of verifyRows(
        await deps.sourceFor(params.gapFillSource).fetch({
          sourceId: params.gapFillSource,
          dataset: strategy.dataset,
          symbols: wanted.map((entry) => entry.symbol),
          fields,
          shardKey: shard.shardKey,
        }),
        params.gapFillSource,
      )) {
        gapFillRows.set(symbol, row);
      }
    }
  }
  return {
    rows: mergeShardRows({
      symbols: shard.symbols,
      strategy,
      primary: primaryRows,
      gapFill: gapFillRows,
      params,
      now,
    }),
    primaryComplete,
  };
}

/** Run shards sequentially, or in parallel under the declared cap. */
async function runShards<T>(
  shards: readonly { shardKey: string; symbols: string[] }[],
  params: AcquisitionParameters,
  run: (shard: { shardKey: string; symbols: string[] }) => Promise<T>,
): Promise<T[]> {
  const cap = params.concurrency === "sequential" ? 1 : params.maxParallel;
  const results = new Array<T>(shards.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < shards.length) {
      const index = next++;
      results[index] = await run(shards[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(cap, shards.length) }, worker),
  );
  return results;
}

/** The one acquisition job: every source pattern runs this skeleton. */
export async function runAcquisitionJob(
  params: AcquisitionParameters,
  deps: AcquisitionJobDeps,
): Promise<MergedAcquisitionArtifact> {
  const { strategy } = validateAcquisitionParameters(params);
  const now = deps.now?.() ?? new Date();
  const universe = await resolveUniverse(params, deps, now);
  const symbols = [...new Set(universe.symbols)];
  const shards = planAcquisitionShards(symbols, params.shardSize);
  const done = new Set(deps.completedShardKeys ?? []);
  const pending = shards.filter((shard) => !done.has(shard.shardKey));
  const shardResults = await runShards(pending, params, async (shard) => {
    const result = await runShard(shard, params, strategy, deps, now);
    await deps.onShardComplete?.(shard.shardKey, result.rows);
    return result;
  });
  const bySymbol = new Map<string, MergedSymbolRow>();
  for (const row of deps.checkpointRows ?? []) bySymbol.set(row.symbol, row);
  for (const result of shardResults) {
    for (const row of result.rows) bySymbol.set(row.symbol, row);
  }
  const rows = symbols.map(
    (symbol) =>
      bySymbol.get(symbol) ?? {
        symbol,
        fields: {},
        provenance: {},
        missingFields: [...strategy.requiredFields],
        complete: false,
        delayed: false,
      },
  );
  const complete = rows.filter((row) => row.complete);
  const delayedSymbols = rows
    .filter((row) => row.delayed)
    .map((row) => row.symbol);
  const staleSymbols = rows
    .filter((row) => Object.values(row.provenance).some((p) => p.stale))
    .map((row) => row.symbol);
  const artifact: MergedAcquisitionArtifact = {
    jobId: ACQUISITION_JOB_ID,
    universe: params.universe,
    universeSnapshotId: universe.snapshotId,
    dataset: strategy.dataset,
    primarySource: params.primarySource,
    gapFillSource: params.gapFillSource,
    freshnessBudgetMs: params.freshnessBudgetMs,
    shardSize: params.shardSize,
    concurrency: params.concurrency,
    maxParallel: params.maxParallel,
    shards: shards.map((shard) => shard.shardKey),
    completedShards: pending.map((shard) => shard.shardKey),
    skippedShards: shards
      .filter((s) => done.has(s.shardKey))
      .map((s) => s.shardKey),
    rows,
    completeness: {
      requested: rows.length,
      primaryComplete: shardResults.reduce(
        (sum, r) => sum + r.primaryComplete,
        0,
      ),
      gapFilled: rows.filter((row) =>
        Object.values(row.provenance).some((p) => p.role === "gapFill"),
      ).length,
      complete: complete.length,
      missing: rows.length - complete.length,
      missingSymbols: rows
        .filter((row) => !row.complete)
        .map((row) => row.symbol),
      delayedSymbols,
      staleSymbols,
      verdict:
        complete.length < rows.length
          ? "partial"
          : delayedSymbols.length > 0
            ? "complete-delayed"
            : "complete",
      freshnessVerdict: staleSymbols.length > 0 ? "stale" : "fresh",
    },
    asOf: now.toISOString(),
  };
  await deps.artifactStore?.persist(artifact);
  return artifact;
}
