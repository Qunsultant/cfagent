// Preflight verdicts (#8758 slice 5): extracted from preflight.mjs.
import { classify, pinImpact, selectAffected, fullThreshold } from "../build/select-affected-tests.mjs";
export { classify, pinImpact, selectAffected, fullThreshold };

// Preflight gate (quality way suprahub-SW-21, owner 2026-12-15): every
// PR merges on the first attempt. Before push, locally replicate CI:
//   1. stale-base check — branch must sit on current base head; a stale
//      base is the top first-attempt killer (dirty PR, pin drift).
//   2. pin impact preview — which pin/census suites this diff triggers
//      (config/pin-registry.json), shown before any test runs.
//   3. pin discipline — Policy Gate check (n) (suprahub-SW-23) runs in
//      the fast gates below: literal-count/hand-list pins rejected.
//   4. affected-test replication — same classify/select as CI; full
//      shards only when CI would run full (or --full).
// Flags: --base <ref> --pr <n> --full --preview-only --allow-stale
//        --no-fetch
export function staleBaseVerdict(behindCount, allowStale = false) {
  if (behindCount <= 0) return { ok: true, reason: "branch is on current base head" };
  return {
    ok: allowStale,
    reason: `stale base: branch is ${behindCount} commit(s) behind base head — rebase onto fresh base before push (first-attempt merge rule)`,
  };
}

// Impacted-test proof (#7903): a passing preflight records exactly
// what ran for this head; filing verifies the record or fails closed.
// --preview-only never writes proof.
export const PROOF_FILE = ".preflight-proof.json";
export function proofVerdict(proof, expected) {
  if (!proof)
    return {
      ok: false,
      reason: "no impacted-test proof recorded — run npm run preflight (preview-only is not proof)",
    };
  if (proof.head !== expected.head)
    return {
      ok: false,
      reason: `stale proof: recorded head ${proof.head} != HEAD ${expected.head} — rerun preflight`,
    };
  if (proof.base !== expected.base)
    return { ok: false, reason: "stale proof: base moved — rerun preflight" };
  if (JSON.stringify(proof.changed) !== JSON.stringify(expected.changed))
    return { ok: false, reason: "stale proof: changed-file set differs — rerun preflight" };
  if (proof.mode !== expected.mode)
    return {
      ok: false,
      reason: `proof mode ${proof.mode} != required ${expected.mode} (cross-cutting = full shards)`,
    };
  if (JSON.stringify(proof.affected) !== JSON.stringify(expected.affected))
    return { ok: false, reason: "stale proof: impacted test list differs — rerun preflight" };
  if (proof.result !== "passed") return { ok: false, reason: "proof result is not passed" };
  return {
    ok: true,
    reason: `impacted-test proof ok: mode=${proof.mode} impacted=${proof.affected.length} head=${proof.head}`,
  };
}

export function formatPinImpact(hits) {
  if (!hits.length) return "Pin impact: no pin/census suite triggered by this diff.";
  const lines = hits.map((h) => `  ${h.test}  <- ${h.triggers.join(", ")}`);
  return `Pin impact: ${hits.length} pin/census suite(s) triggered:\n${lines.join("\n")}`;
}
