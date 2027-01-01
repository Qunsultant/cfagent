/**
 * Merged-artifact row merge (plan Slice 3): primary fields win,
 * gap-fill completes only missing fields, and every delivered
 * field carries source, role, as-of, live/delayed, and stale
 * provenance. Silent substitution is impossible by construction.
 */
import type {
  AcquisitionSourceRow,
  AcquisitionTimeliness,
} from "../../ports/acquisitionPorts";
import type {
  AcquisitionConcurrency,
  AcquisitionParameters,
} from "./acquisitionDefinition";
import type { DatasetStrategy } from "./datasetStrategies";

export interface MergedFieldProvenance {
  sourceId: string;
  role: "primary" | "gapFill";
  asOf: string;
  timeliness: AcquisitionTimeliness;
  /** Age beyond the declared freshness budget at run time. */
  stale: boolean;
}

export interface MergedSymbolRow {
  symbol: string;
  fields: Record<string, unknown>;
  provenance: Record<string, MergedFieldProvenance>;
  missingFields: string[];
  complete: boolean;
  /** Any delivered field is delayed-classified. */
  delayed: boolean;
}

export interface MergedAcquisitionArtifact {
  jobId: "supratap-acquisition";
  universe: string;
  universeSnapshotId: string;
  dataset: string;
  primarySource: string;
  gapFillSource: string | null;
  freshnessBudgetMs: number;
  shardSize: number;
  concurrency: AcquisitionConcurrency;
  maxParallel: number;
  shards: string[];
  completedShards: string[];
  skippedShards: string[];
  rows: MergedSymbolRow[];
  completeness: {
    requested: number;
    primaryComplete: number;
    gapFilled: number;
    complete: number;
    missing: number;
    missingSymbols: string[];
    delayedSymbols: string[];
    staleSymbols: string[];
    verdict: "complete" | "complete-delayed" | "partial";
    freshnessVerdict: "fresh" | "stale";
  };
  asOf: string;
}

export function mergeShardRows(args: {
  symbols: readonly string[];
  strategy: DatasetStrategy;
  primary: Map<string, AcquisitionSourceRow>;
  gapFill: Map<string, AcquisitionSourceRow>;
  params: AcquisitionParameters;
  now: Date;
}): MergedSymbolRow[] {
  const { strategy, params, now } = args;
  return args.symbols.map((symbol) => {
    const fields: Record<string, unknown> = {};
    const provenance: Record<string, MergedFieldProvenance> = {};
    const legs = [
      {
        row: args.primary.get(symbol),
        role: "primary" as const,
        sourceId: params.primarySource,
      },
      ...(params.gapFillSource
        ? [
            {
              row: args.gapFill.get(symbol),
              role: "gapFill" as const,
              sourceId: params.gapFillSource,
            },
          ]
        : []),
    ];
    for (const field of strategy.requiredFields) {
      for (const leg of legs) {
        const value = leg.row?.fields[field];
        if (value === null || value === undefined) continue;
        fields[field] = value;
        provenance[field] = {
          sourceId: leg.sourceId,
          role: leg.role,
          asOf: leg.row!.asOf,
          timeliness: leg.row!.timeliness,
          stale:
            now.getTime() - Date.parse(leg.row!.asOf) >
            params.freshnessBudgetMs,
        };
        break;
      }
    }
    const missingFields = strategy.requiredFields.filter((f) => !(f in fields));
    return {
      symbol,
      fields,
      provenance,
      missingFields,
      complete: missingFields.length === 0,
      delayed: Object.values(provenance).some(
        (p) => p.timeliness === "delayed",
      ),
    };
  });
}
