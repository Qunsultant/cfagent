/**
 * Comparison result types (leaf): the production comparison
 * outcome shape host dispatch and NLQ consumers read, without
 * importing the runner/kernel graph. The artifact is the
 * structural subset consumers project (run id, per-arm ranked
 * candidates, overlap, stats); the concrete ComparisonArtifact
 * (recommendationKernel) satisfies it.
 */
export type ComparisonArmName = "llm" | "quant" | "hybrid";

export interface ComparisonRankedCandidate {
  structure: string;
  label: string;
  status: string;
  score?: number;
  provenance: unknown;
}

export interface ComparisonArtifactShape {
  runId: string;
  arms: Record<
    ComparisonArmName,
    {
      attrition: {
        generated: number;
        gatePassed: number;
        priced: number;
        falsified: number;
        ranked: number;
      };
      ranked: ComparisonRankedCandidate[];
    }
  >;
  overlap: {
    sharedStructures: string[];
    armUnique: Record<ComparisonArmName, string[]>;
  };
  stats: {
    armRankedCounts: Record<ComparisonArmName, number>;
    sharedStructureCount: number;
  };
}

export interface ProductionComparisonResult {
  artifact: ComparisonArtifactShape;
  generationNotes: {
    model: string | null;
    citedCount: number;
    droppedCount: number;
    llmGenerated: number;
    llmBuilderLimitations: string[];
    skippedReason: string | null;
  };
}
