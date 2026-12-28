// Scorecard rendering (#1893, #8758 slice 5): extracted from governance-scorecard.mjs.
import {
  classifyCheckRuns,
  firstPassForCommits,
  parseLedger,
  usesTemplate,
  hasJourney,
  medianHours,
  escapeHtml,
  REQUIRED_CHECKS,
  TYPE_LABELS,
} from "./governance-scorecard.mjs";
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

// Standalone HTML rendering of the same data (no external resources, no
// scripts — safe to serve statically from GitHub Pages). All dynamic
// text is escaped; links come from API data and are escaped as well.
export function buildScorecardHtml(input) {
  const d = buildScorecardData(input);
  const li = (items) => items.map((x) => `      <li>${x}</li>`).join("\n");
  const linkList = (items) =>
    items
      .map(
        (i) =>
          `      <li><a href="${escapeHtml(i.url)}">#${i.number}</a> ${escapeHtml(i.title)}</li>`,
      )
      .join("\n");
  const sections = [];
  sections.push(`    <h2 id="financial">Financial — value for governance effort (EDM02, EDM04, APO)</h2>
    <ul>
${li([
  `Delivery volume: ${d.prs.length} merged PRs in window.`,
  `Closed in window: ${escapeHtml(TYPE_LABELS.map((l) => `${l} ${d.closedCounts[l]}`).join(", "))}.`,
  `Open backlog: ${escapeHtml(TYPE_LABELS.map((l) => `${l} ${d.openCounts[l]}`).join(", "))} (open issues: ${d.openIssues.length}).`,
  d.ciMinutes === null
    ? "CI minutes in window: not collected."
    : `CI minutes in window: ${d.ciMinutes} (approx wall-clock across completed workflow runs).`,
  "Paid-service costs: not recorded (costs live outside the repo).",
])}
    </ul>`);
  sections.push(`    <h2 id="customer">Customer — delivery serving users (DSS, EDM05)</h2>
    <ul>
${li([
  "Merged value: see Financial delivery volume.",
  d.journeyCoverage === null
    ? "User-journey coverage: not collected."
    : `User-journey coverage: ${d.journeyCoverage.withJourney} of ${d.journeyCoverage.total} closed issues carry a non-empty User journey section (${pct(d.journeyCoverage.withJourney, d.journeyCoverage.total)}).`,
])}
    </ul>`);
  const internal = [
    `Merged PRs: ${d.prs.length} (first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}).`,
    `First-pass rate: ${pct(d.pass, d.prs.length)} of all PRs; ${pct(d.pass, d.decisive)} of decisive PRs (pass + fail).`,
    "Classification: a cancelled-only or incomplete first head is skipped, never counted as a failure; unknown PRs are listed below, not hidden in either rate.",
    `Closed issues in window: ${d.issues.length}; with a Follow-ups ledger: ${d.ledgerCount} (${pct(d.ledgerCount, d.issues.length)}).`,
    d.postMerge === null
      ? "Post-merge red rate: not collected."
      : `Post-merge red rate: ${d.postMerge.red} of ${d.postMerge.total} decisive main heads red (${pct(d.postMerge.red, d.postMerge.total)}).`,
    d.timeToMergeMedianHours === null
      ? "Time-to-merge: not collected."
      : `Time-to-merge: median ${d.timeToMergeMedianHours} hours (issue open to merge).`,
  ];
  let internalHtml = `    <h2 id="internal">Internal process — how well the machine runs (BAI, MEA01)</h2>
    <ul>
${li(internal)}
    </ul>`;
  if (d.failedPrs.length)
    internalHtml += `
    <h3>First-pass failures</h3>
    <ul>
${linkList(d.failedPrs)}
    </ul>`;
  if (d.unknownPrs.length)
    internalHtml += `
    <h3>First-pass unknown</h3>
    <ul>
${linkList(d.unknownPrs)}
    </ul>`;
  if (d.noLedger.length) {
    internalHtml += `
    <h3>Closed without a ledger</h3>
    <ul>
${linkList(d.noLedger)}
    </ul>`;
    if (d.noLedgerExtra > 0)
      internalHtml += `
    <p>…and ${d.noLedgerExtra} more.</p>`;
  }
  sections.push(internalHtml);
  sections.push(`    <h2 id="learning">Learning &amp; growth — is the system improving (MEA, BAI08, EDM01)</h2>
    <ul>
${li([
  d.adrCommits === null
    ? "ADRs added in window: not collected."
    : `ADRs added in window: ${d.adrCommits} commits touched docs/architecture/adr/.`,
  d.templateAdoption === null
    ? "Template adoption: not collected."
    : `Template adoption: ${d.templateAdoption.adopted} of ${d.templateAdoption.total} merged PRs use the v2 template shape (${pct(d.templateAdoption.adopted, d.templateAdoption.total)}).`,
  "Audit closure: ledger compliance above; backfill count reported when the manual audit runs (not estimated).",
])}
    </ul>`);
  const limits = [
    "Metrics do not prove causation; PR mix is not classified here, so read the failed/unknown lists alongside the rates.",
    "Numbers are small; counts always accompany percentages.",
  ];
  if (d.truncated.length)
    limits.push(`Truncated collections (counts are lower bounds): ${d.truncated.join(", ")}.`);
  const chartMax = Math.max(1, d.pass, d.fail, d.unknown, d.openIssues.length);
  const bar = (label, value, y) => `<text x="0" y="${y + 14}">${label}</text><rect x="150" y="${y}" width="${Math.round((value / chartMax) * 300)}" height="18" fill="#2563eb"></rect><text x="${158 + Math.round((value / chartMax) * 300)}" y="${y + 14}">${value}</text>`;
  const chart = `<svg role="img" aria-label="First-pass and backlog chart" width="560" height="110" viewBox="0 0 560 110">${bar("First-pass pass", d.pass, 5)}${bar("First-pass fail", d.fail, 30)}${bar("First-pass unknown", d.unknown, 55)}${bar("Open backlog", d.openIssues.length, 80)}</svg>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Org dashboard ${escapeHtml(d.windowStart)} to ${escapeHtml(d.windowEnd)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;line-height:1.5}h1{font-size:1.5rem}h2{font-size:1.2rem;margin-top:2rem}code{background:#f0f0f0;padding:0 .2rem}</style>
</head>
<body>
<nav aria-label="Org dashboard"><a href="index.html">Home / archive</a> | <a href="#financial">Financial</a> | <a href="#customer">Customer</a> | <a href="#internal">Internal process</a> | <a href="#learning">Learning &amp; growth</a> | <a href="#limits">Limits</a></nav>
<h1 id="home">Org dashboard (COBIT balanced scorecard)</h1>
<p>Window: ${escapeHtml(d.windowStart)} to ${escapeHtml(d.windowEnd)} (merged/closed in window, base main).<br>
Mapping: docs/operations/cobit-balanced-scorecard.md. Every number traces to a link; gaps are stated, not filled.</p>
${chart}
<section id="executive-summary"><h2>Executive summary</h2><p id="executive-summary-text">Org dashboard ${escapeHtml(d.windowStart)} to ${escapeHtml(d.windowEnd)}: ${d.prs.length} merged PRs, first-pass pass ${d.pass}, fail ${d.fail}, unknown ${d.unknown}; open backlog ${d.openIssues.length}; closed issues ${d.issues.length}.</p><button type="button" id="copy-executive-summary">Copy executive summary</button> <span id="copy-feedback" role="status" aria-live="polite"></span></section>
<script>
document.getElementById("copy-executive-summary").addEventListener("click", async () => {
  const text = document.getElementById("executive-summary-text").innerText;
  const feedback = document.getElementById("copy-feedback");
  try {
    if (!navigator.clipboard || !window.isSecureContext) throw new Error("clipboard unavailable");
    await navigator.clipboard.writeText(text);
    feedback.textContent = "Copied.";
  } catch {
    const area = document.createElement("textarea");
    area.value = text; area.setAttribute("readonly", ""); area.style.position = "fixed"; area.style.opacity = "0";
    document.body.appendChild(area); area.focus(); area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    if (ok) { area.remove(); feedback.textContent = "Copied."; }
    else { area.style.position = "static"; area.style.opacity = "1"; feedback.textContent = "Copy failed — summary selected below, press Ctrl/Cmd+C."; }
  }
});
</script>
${sections.join("\n")}
<p><a href="#home">Back to top</a> | <a href="index.html">Archive home</a></p>
<h2 id="limits">Limits</h2>
<ul>
${li(limits)}
</ul>
</body>
</html>
`;
}

// Org dashboard archive index: filenames are
// org-dashboard-YYYY-MM-DD.html (lexicographic order is chronological).
// The latest run is always org-dashboard.html; dated reports are immutable.
export function buildScorecardIndex(filenames) {
  const dated = [...new Set(filenames || [])]
    .filter((f) => /^org-dashboard-\d{4}-\d{2}-\d{2}.*\.html$/.test(f))
    .sort()
    .reverse();
  const items = dated
    .map(
      (f) =>
        `      <li><a href="${escapeHtml(f)}">${escapeHtml(f.replace(/^org-dashboard-/, "").replace(/\.html$/, ""))}</a></li>`,
    )
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Org dashboard archive</title>
<style>body{font-family:system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;line-height:1.5}</style>
</head>
<body>
<nav aria-label="Org dashboard archive"><a href="org-dashboard.html">Latest dashboard</a></nav>
<h1>Org dashboard archive</h1>
<p><a href="org-dashboard.html">Latest dashboard</a> — monthly COBIT balanced scorecard; previous reports below, newest first (see docs/operations/cobit-balanced-scorecard.md for the mapping).</p>
<ul>
${items}
</ul>
</body>
</html>
`;
}
