// Scorecard markdown rendering: structured data + markdown scorecard.
// Split from render.mjs (#9200); render.mjs re-exports this surface.
import { medianHours, TYPE_LABELS } from "./core.mjs";

export function countByLabel(items, labels) {
  const counts = {};
  for (const label of labels) counts[label] = 0;
  for (const item of items || []) {
    for (const label of item.labels || []) {
      if (label in counts) counts[label] += 1;
    }
  }
  return counts;
}

export function pct(n, d) {
  if (!d) return "n/a";
  return `${((100 * n) / d).toFixed(1)}%`;
}

// Structured scorecard data: one source of truth for the markdown and
// HTML renderers. Optional inputs (ciMinutes, postMerge, adrCommits,
// templateAdoption, journeyCoverage) render as "not collected" when
// absent, so older callers still produce a valid scorecard.
export function buildScorecardData(input) {
  const {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated,
    ciMinutes = null,
    postMerge = null,
    adrCommits = null,
    templateAdoption = null,
    journeyCoverage = null,
    dashboard = null,
    history = [],
  } = input;
  const pass = prs.filter((p) => p.firstPass === "pass").length;
  const fail = prs.filter((p) => p.firstPass === "fail").length;
  const unknown = prs.filter((p) => p.firstPass === "unknown").length;
  const decisive = pass + fail;
  const ledgerCount = issues.filter((i) => i.ledger).length;
  const closedCounts = countByLabel(issues, TYPE_LABELS);
  const openCounts = countByLabel(openIssues, TYPE_LABELS);
  const failedPrs = prs.filter((p) => p.firstPass === "fail");
  const unknownPrs = prs.filter((p) => p.firstPass === "unknown");
  const noLedger = issues.filter((i) => !i.ledger).slice(0, 20);
  const noLedgerExtra = issues.filter((i) => !i.ledger).length - noLedger.length;
  const mergeHours = prs
    .filter((p) => p.created_at && p.merged_at)
    .map((p) => (Date.parse(p.merged_at) - Date.parse(p.created_at)) / 3600000);
  return {
    windowStart,
    windowEnd,
    prs,
    issues,
    openIssues,
    truncated: truncated || [],
    pass,
    fail,
    unknown,
    decisive,
    ledgerCount,
    closedCounts,
    openCounts,
    failedPrs,
    unknownPrs,
    noLedger,
    noLedgerExtra,
    timeToMergeMedianHours: medianHours(mergeHours),
    ciMinutes,
    postMerge,
    adrCommits,
    templateAdoption,
    journeyCoverage,
    dashboard,
    history,
  };
}

export function buildScorecard(input) {
  const d = buildScorecardData(input);
  const lines = [];
  lines.push("<!-- governance-scorecard -->");
  lines.push("# Governance scorecard (COBIT balanced scorecard)");
  lines.push("");
  lines.push(`Window: ${d.windowStart} to ${d.windowEnd} (merged/closed in window, base main).`);
  lines.push(
    "Mapping: docs/operations/cobit-balanced-scorecard.md. Every number traces to a link; gaps are stated, not filled.",
  );
  lines.push("");
  lines.push("## Financial — value for governance effort (EDM02, EDM04, APO)");
  lines.push("");
  lines.push(`- Delivery volume: ${d.prs.length} merged PRs in window.`);
  lines.push(
    `- Closed in window: ${TYPE_LABELS.map((l) => `${l} ${d.closedCounts[l]}`).join(", ")}.`,
  );
  lines.push(
    `- Open backlog: ${TYPE_LABELS.map((l) => `${l} ${d.openCounts[l]}`).join(", ")} (open issues: ${d.openIssues.length}).`,
  );
  lines.push(
    d.ciMinutes === null
      ? "- CI minutes in window: not collected."
      : `- CI minutes in window: ${d.ciMinutes} (approx wall-clock across completed workflow runs).`,
  );
  lines.push("- Paid-service costs: not recorded (costs live outside the repo).");
  lines.push("");
  lines.push("## Customer — delivery serving users (DSS, EDM05)");
  lines.push("");
  lines.push("- Merged value: see Financial delivery volume.");
  lines.push(
    d.journeyCoverage === null
      ? "- User-journey coverage: not collected."
      : `- User-journey coverage: ${d.journeyCoverage.withJourney} of ${d.journeyCoverage.total} closed issues carry a non-empty User journey section (${pct(d.journeyCoverage.withJourney, d.journeyCoverage.total)}).`,
  );
  lines.push("");
  lines.push("## Internal process — how well the machine runs (BAI, MEA01)");
  lines.push("");
  lines.push(
    `- Merged PRs: ${d.prs.length} (first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}).`,
  );
  lines.push(
    `- First-pass rate: ${pct(d.pass, d.prs.length)} of all PRs; ${pct(d.pass, d.decisive)} of decisive PRs (pass + fail).`,
  );
  lines.push(
    "- Classification: a cancelled-only or incomplete first head is skipped, never counted as a failure; unknown PRs are listed below, not hidden in either rate.",
  );
  if (d.failedPrs.length) {
    lines.push("- First-pass failures:");
    for (const p of d.failedPrs) lines.push(`  - [#${p.number}](${p.url}) ${p.title}`);
  }
  if (d.unknownPrs.length) {
    lines.push("- First-pass unknown (no decisive head found within the examined commits):");
    for (const p of d.unknownPrs) lines.push(`  - [#${p.number}](${p.url}) ${p.title}`);
  }
  lines.push(
    `- Closed issues in window: ${d.issues.length}; with a Follow-ups ledger: ${d.ledgerCount} (${pct(d.ledgerCount, d.issues.length)}).`,
  );
  if (d.noLedger.length) {
    lines.push("- Closed without a ledger:");
    for (const i of d.noLedger) lines.push(`  - [#${i.number}](${i.url}) ${i.title}`);
    if (d.noLedgerExtra > 0) lines.push(`  - ...and ${d.noLedgerExtra} more.`);
  }
  lines.push(
    d.postMerge === null
      ? "- Post-merge red rate: not collected."
      : `- Post-merge red rate: ${d.postMerge.red} of ${d.postMerge.total} decisive main heads red (${pct(d.postMerge.red, d.postMerge.total)}).`,
  );
  lines.push(
    d.timeToMergeMedianHours === null
      ? "- Time-to-merge: not collected."
      : `- Time-to-merge: median ${d.timeToMergeMedianHours} hours (issue open to merge).`,
  );
  lines.push("");
  lines.push("## Learning & growth — is the system improving (MEA, BAI08, EDM01)");
  lines.push("");
  lines.push(
    d.adrCommits === null
      ? "- ADRs added in window: not collected."
      : `- ADRs added in window: ${d.adrCommits} commits touched docs/architecture/adr/.`,
  );
  lines.push(
    d.templateAdoption === null
      ? "- Template adoption: not collected."
      : `- Template adoption: ${d.templateAdoption.adopted} of ${d.templateAdoption.total} merged PRs use the v2 template shape (${pct(d.templateAdoption.adopted, d.templateAdoption.total)}).`,
  );
  lines.push(
    "- Audit closure: ledger compliance above; backfill count reported when the manual audit runs (not estimated).",
  );
  lines.push("");
  lines.push("## Limits");
  lines.push("");
  lines.push(
    "- Metrics do not prove causation; PR mix is not classified here, so read the failed/unknown lists alongside the rates.",
  );
  lines.push("- Numbers are small; counts always accompany percentages.");
  if (d.truncated.length) {
    lines.push(`- Truncated collections (counts are lower bounds): ${d.truncated.join(", ")}.`);
  }
  return lines.join("\n") + "\n";
}
