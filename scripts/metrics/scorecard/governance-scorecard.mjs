// Governance scorecard + OrgHub Operational Excellence Dashboard entry.
// One mechanism: collect.mjs (GitHub + local census) -> render.mjs
// (markdown scorecard + exact dashboard template) -> docs/operations/artifacts/workflow-output-archive.
// Definition: docs/operations/cobit-balanced-scorecard.md and
// docs/supra/hubs/orghub.md §6. No second dashboard/script/workflow.
import { pathToFileURL } from "node:url";
import { main } from "./collect.mjs";

export {
  REQUIRED_CHECKS,
  TYPE_LABELS,
  classifyCheckRuns,
  firstPassForCommits,
  parseLedger,
  usesTemplate,
  hasJourney,
  medianHours,
  escapeHtml,
} from "./core.mjs";
export {
  ORG_DASHBOARD_BASELINE,
  ORG_DASHBOARD_TEMPLATE,
  buildScorecardData,
  buildScorecard,
  buildScorecardHtml,
  buildOrgDashboardHtml,
  buildOrgDashboardSnapshot,
  buildScorecardIndex,
} from "./render.mjs";
export { collect, collectDashboard, parseArgs } from "./collect.mjs";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`governance-scorecard failed: ${err.message}`);
    process.exit(1);
  });
}
