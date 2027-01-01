// Scorecard rendering (#1893, #8758 slice 5): thin entrypoint.
// Implementation split into <=300-line modules (#9200); this file keeps
// the original path and export surface for every existing importer.
export { buildScorecard, buildScorecardData, countByLabel, pct } from "./render-scorecard.mjs";
export { ORG_DASHBOARD_BASELINE, normalizeDashboard } from "./render-dashboard-data.mjs";
export { buildOrgDashboardSnapshot } from "./render-dashboard-snapshot.mjs";
export {
  buildOrgDashboardHtml,
  buildScorecardHtml,
  buildScorecardIndex,
} from "./render-dashboard-html.mjs";
export { ORG_DASHBOARD_TEMPLATE } from "./render-template.mjs";
