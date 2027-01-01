// OrgHub dashboard HTML + archive index rendering.
// Split from render.mjs (#9200); render.mjs re-exports this surface.
import { escapeHtml } from "./core.mjs";
import { buildScorecardData } from "./render-scorecard.mjs";
import { csuiteRows, jsonForScript, normalizeDashboard } from "./render-dashboard-data.mjs";
import { buildOrgDashboardSnapshot } from "./render-dashboard-snapshot.mjs";
import { archiveHistory, currentReading, execSummary } from "./render-dashboard-reading.mjs";
import { ORG_DASHBOARD_TEMPLATE } from "./render-template.mjs";

export function buildOrgDashboardHtml(input) {
  const d = buildScorecardData(input);
  const dash = normalizeDashboard(input, d);
  const snapshot = buildOrgDashboardSnapshot(input);
  const vendor = Object.entries(dash.vendorMentions).map(([l, v]) => ({ l, v }));
  return ORG_DASHBOARD_TEMPLATE.replace("__CURRENT_READING__", currentReading(input, d, dash))
    .replace("__ARCHIVE_HISTORY__", archiveHistory(dash))
    .replace("__DEPRECATED_JSON__", jsonForScript(dash.deprecated))
    .replace("__VENDOR_JSON__", jsonForScript(vendor))
    .replace("__CAPS_JSON__", jsonForScript(dash.capabilities))
    .replace("__CSUITE_JSON__", jsonForScript(csuiteRows(dash)))
    .replace("__SNAPSHOT_JSON__", jsonForScript(snapshot))
    .replace("__EXEC_SUMMARY_JSON__", jsonForScript(execSummary(input, d, dash)));
}
// Backwards-compatible name: the scorecard HTML is now the OrgHub dashboard.
export function buildScorecardHtml(input) {
  return buildOrgDashboardHtml(input);
}
export function buildScorecardIndex(inputOrFiles) {
  const input = Array.isArray(inputOrFiles) ? { history: inputOrFiles } : inputOrFiles || {};
  const history = input.history || input.files || [];
  const dated = [
    ...new Map(
      history.map((h) => {
        const file = typeof h === "string" ? h : h.file;
        return [file, typeof h === "string" ? { file } : h];
      }),
    ).values(),
  ]
    .filter((h) => /^org-dashboard-\d{4}-\d{2}-\d{2}.*\.html$/.test(h.file || ""))
    .sort((a, b) => String(b.file).localeCompare(String(a.file)));
  const items = dated
    .map((h) => {
      const label = h.date || h.file.replace(/^org-dashboard-/, "").replace(/\.html$/, "");
      const json = h.json ? ` · <a href="${escapeHtml(h.json)}">snapshot JSON</a>` : "";
      return `      <li><a href="${escapeHtml(h.file)}">${escapeHtml(label)}</a>${json}</li>`;
    })
    .join("\n");
  const window =
    input.windowStart && input.windowEnd
      ? `<p>Latest scorecard window: ${escapeHtml(input.windowStart)} to ${escapeHtml(input.windowEnd)}${input.generatedAt ? ` · generated ${escapeHtml(input.generatedAt)}` : ""}.</p>`
      : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OrgHub dashboard archive — org-dashboard-archive</title>
<style>body{font-family:system-ui,sans-serif;max-width:72ch;margin:2rem auto;padding:0 1rem;line-height:1.5}nav a{margin-right:1rem}</style>
</head>
<body>
<nav aria-label="OrgHub dashboard archive"><a href="org-dashboard.html">⌂ Latest dashboard</a><a href="org-dashboard.html#bsc">BSC</a><a href="org-dashboard.html#csf">CSF</a><a href="org-dashboard.html#standards">Standards</a><a href="org-dashboard.html#s12">Archive</a></nav>
<h1>OrgHub dashboard archive</h1>
<p><a href="org-dashboard.html">Latest OrgHub Operational Excellence Dashboard</a> — daily census, monthly COBIT balanced scorecard, quarterly OKR review, annual assessment. Dated snapshots below are immutable, newest first; compare daily, monthly, quarterly, and annual readings from the snapshot JSON.</p>
${window}
<ul>
${items}
</ul>
<p><a href="org-dashboard.html#home">Back to dashboard home</a></p>
</body>
</html>
`;
}
