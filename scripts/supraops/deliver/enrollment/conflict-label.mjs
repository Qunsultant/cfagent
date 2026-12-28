// Conflict labelling (#1853/#7712, #8758 slice 5): extracted from
// conflict-label-workflow.yml github-script, behavior-identical. Detection
// only: adds/removes `has-conflicts`, never resolves, never pushes.
// conflictLabelMode from config/ci/enrollment.json on the default branch
// (passed as AUTO_MERGE_CONFIG by the thin workflow); fallback 'confirmed'.
import { gh, ghJson } from "../../shared/gh.mjs";

export const LABEL = "has-conflicts";
export function conflictDecision({ mergeable_state, mergeable, hasLabel }, mode) {
  if (mergeable_state === null || mergeable_state === undefined) return "skip-unknown";
  const confirmedConflict = mode !== "confirmed" || mergeable === false;
  if (mergeable_state === "dirty" && !confirmedConflict) return "phantom-guard";
  if (mergeable_state === "dirty" && !hasLabel) return "label";
  if (mergeable_state !== "dirty" && hasLabel) return "unlabel";
  return "none";
}
export function main(env = process.env) {
  const repo = env.GITHUB_REPOSITORY;
  let mode = "confirmed";
  try {
    const parsed = JSON.parse(env.AUTO_MERGE_CONFIG ?? "{}");
    if (typeof parsed.conflictLabelMode === "string") mode = parsed.conflictLabelMode;
  } catch (e) {
    console.log(`config/ci/enrollment.json unreadable (${e.message}); conflictLabelMode=confirmed`);
  }
  console.log(`conflictLabelMode=${mode}`);
  try {
    gh(["api", `repos/${repo}/labels/${LABEL}`]);
  } catch (e) {
    if (/404/.test(`${e.stdout ?? ""}${e.stderr ?? ""}`)) {
      gh([
        "api",
        `repos/${repo}/labels`,
        "-f",
        `name=${LABEL}`,
        "-f",
        "color=d73a4a",
        "-f",
        "description=PR has merge conflicts that must be resolved before merge",
      ]);
    } else throw e;
  }
  const prs = ghJson([
    "api",
    "--paginate",
    `repos/${repo}/pulls?state=open&base=main&per_page=100`,
  ]);
  for (const pr of prs) {
    const data = ghJson(["api", `repos/${repo}/pulls/${pr.number}`]);
    const hasLabel = (data.labels || []).some((l) => l.name === LABEL);
    const decision = conflictDecision(
      { mergeable_state: data.mergeable_state, mergeable: data.mergeable, hasLabel },
      mode,
    );
    if (decision === "skip-unknown") console.log(`PR #${pr.number}: state unknown, skipping`);
    else if (decision === "phantom-guard")
      console.log(
        `PR #${pr.number}: dirty but mergeable=${data.mergeable} — phantom guard, not labelling (confirmed mode)`,
      );
    else if (decision === "label") {
      gh(["api", `repos/${repo}/issues/${pr.number}/labels`, "-f", `labels[]=${LABEL}`]);
      console.log(`PR #${pr.number}: labeled (dirty)`);
    } else if (decision === "unlabel") {
      gh(["api", "-X", "DELETE", `repos/${repo}/issues/${pr.number}/labels/${LABEL}`]);
      console.log(`PR #${pr.number}: unlabeled (${data.mergeable_state})`);
    }
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
