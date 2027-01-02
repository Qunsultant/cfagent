/**
 * Issue #8719 / #8290 — daily mechanically generated SupraOne proof.
 *
 * One component in the one generation pipeline (#8163): it consumes
 * the existing archive census (`scripts/ci/archive-census.mjs`, the
 * #8290 census layer — no parallel census) and derives the proof
 * verdict, evidence-record gaps, and delta vs the existing census baseline
 * (config/archive-census-baseline.json, the one authoritative
 * count store — never the artifact itself). No hand-maintained list: every count and named gap is
 * derived from the tree census. An unnamed/unowned gap fails the
 * proof verdict; a gap count that rises vs the baseline fails
 * the verdict and the drift check; absolute gaps are named in
 * failures. Verdict PASS only at zero failures/gaps (fail-on-unnamed-gap):
 * any failure, gap, or rise vs baseline is an honest FAIL. gen:check passes
 * on an honest FAIL artifact when there is no ratchet rise and no drift.
 */
export interface SupraOneCensus {
  entries: number;
  marked: number;
  unmarked: number;
  missingSuccessor: number;
  successorLess: number;
  deprecatedSuccessor: number;
  duplicateGroups: number;
  duplicateExtra: number;
  archiveEqualsLive: number;
  detail: {
    unmarked: string[];
    missingSuccessor: string[];
    deprecatedSuccessor: string[];
    duplicateGroups: string[][];
    archiveEqualsLive: string[];
  };
}

export interface SupraOneProof {
  generator: "supraone-proof";
  verdict: "PASS" | "FAIL";
  counts: Omit<SupraOneCensus, "detail"> & { evidenceRecordGaps: number };
  gaps: {
    successorLess: string[];
    deprecatedSuccessor: string[];
    duplicateGroups: string[][];
    archiveEqualsLive: string[];
    evidenceRecordGaps: string[];
  };
  deltaVsPrior: Record<string, number> | null;
  failures: string[];
}

const RATCHET = [
  "successorLess",
  "unmarked",
  "missingSuccessor",
  "deprecatedSuccessor",
  "duplicateExtra",
  "archiveEqualsLive",
  "evidenceRecordGaps",
] as const;

/**
 * Derive the proof. `evidenceRecordGaps` names marked entries whose
 * header carries no section-10 evidence record fields (approver /
 * observation) — derived by the generate script from entry heads,
 * never hand-listed. `prior` is the existing census baseline counts
 * (config/archive-census-baseline.json), or null if absent.
 */
export function deriveSupraOneProof(
  census: SupraOneCensus,
  evidenceRecordGaps: string[],
  prior: Record<string, number> | null,
): SupraOneProof {
  const { detail, ...counts } = census;
  const fullCounts = {
    ...counts,
    evidenceRecordGaps: evidenceRecordGaps.length,
  };
  const failures: string[] = [];
  if (counts.successorLess > 0)
    failures.push(
      `successor-less archive entries: ${counts.successorLess} (unnamed survivor fails the proof)`,
    );
  if (counts.deprecatedSuccessor > 0)
    failures.push(`deprecated successors: ${counts.deprecatedSuccessor}`);
  if (counts.duplicateExtra > 0)
    failures.push(`duplicate archive copies: ${counts.duplicateExtra} extra`);
  if (counts.archiveEqualsLive > 0)
    failures.push(
      `archive copy identical to live file: ${counts.archiveEqualsLive}`,
    );
  if (evidenceRecordGaps.length > 0)
    failures.push(`evidence-record gaps: ${evidenceRecordGaps.length}`);
  const deltaVsPrior: Record<string, number> | null = prior
    ? Object.fromEntries(
        RATCHET.filter((k) => typeof prior[k] === "number").map((k) => [
          k,
          fullCounts[k] - prior[k],
        ]),
      )
    : null;
  if (deltaVsPrior) {
    for (const k of RATCHET) {
      if (deltaVsPrior[k] > 0)
        failures.push(
          `gap count rose vs census baseline: ${k} +${deltaVsPrior[k]}`,
        );
    }
  }
  const rose = deltaVsPrior
    ? RATCHET.some((k) => (deltaVsPrior[k] ?? 0) > 0)
    : false;
  return {
    generator: "supraone-proof",
    // PASS = mechanically generated proof is intact and no gap
    // count rose vs the census baseline; absolute gaps stay named
    // in failures/gaps until they reach zero.
    verdict: rose || failures.length > 0 ? "FAIL" : "PASS",
    counts: fullCounts,
    gaps: {
      successorLess: [...detail.unmarked, ...detail.missingSuccessor].sort(),
      deprecatedSuccessor: detail.deprecatedSuccessor,
      duplicateGroups: detail.duplicateGroups,
      archiveEqualsLive: detail.archiveEqualsLive,
      evidenceRecordGaps: [...evidenceRecordGaps].sort(),
    },
    deltaVsPrior,
    failures,
  };
}

/** Planted-drift check: a proof whose gaps rose must never pass. */
export function supraOneProofRatchetFailures(proof: SupraOneProof): string[] {
  if (!proof.deltaVsPrior) return [];
  return RATCHET.filter((k) => (proof.deltaVsPrior?.[k] ?? 0) > 0).map(
    (k) =>
      `SUPRAONE_PROOF_FAIL ${k} rose +${proof.deltaVsPrior?.[k]} vs census baseline (#8719)`,
  );
}
