/**
 * Issue #7654 — the logical job sequence every jobs surface
 * lists in (never alphabetical): seed -> feed -> enrich ->
 * analyze -> generate -> evaluate -> deliver -> store -> serve,
 * then the composed/other families as code defines them.
 */
export const LOGICAL_JOB_SEQUENCE = [
  "migrate",
  "seed",
  "feed",
  "enrich",
  "analyze",
  "generate",
  "evaluate",
  "deliver",
  "store",
  "serve",
  "chain",
  "research",
  "screener",
  "options",
  "options-chain",
] as const;

export function logicalSequenceRank(family: string): number {
  const i = (LOGICAL_JOB_SEQUENCE as readonly string[]).indexOf(family);
  return i === -1 ? LOGICAL_JOB_SEQUENCE.length : i;
}

/** Sort jobs by logical sequence, then family, then job id. */
export function sortByLogicalSequence<T extends { family: string; jobId: string }>(
  jobs: readonly T[],
): T[] {
  return [...jobs].sort(
    (a, b) =>
      logicalSequenceRank(a.family) - logicalSequenceRank(b.family) ||
      a.family.localeCompare(b.family) ||
      a.jobId.localeCompare(b.jobId),
  );
}
