// Governance scorecard + OrgHub Operational Excellence Dashboard entry.
// One mechanism: collect.mjs (GitHub + local census) -> render.mjs
// (markdown scorecard + exact dashboard template) -> org-dashboard-archive.
// Definition: docs/operations/cobit-balanced-scorecard.md and
// docs/supra/hubs/orghub.md §6. No second dashboard/script/workflow.
import { pathToFileURL } from "node:url";
import { buildExecutiveDashboardModel } from "./executive-render.mjs";
import { main } from "./collect.mjs";

export {
  buildScorecardData,
  buildScorecard,
  buildScorecardHtml,
  buildOrgDashboardHtml,
  buildOrgDashboardSnapshot,
  buildScorecardIndex,
} from "./render.mjs";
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
  collect,
  collectBacklog,
  collectDashboard,
  collectGapInventory,
  collectRegisteredMeasures,
  parseArgs,
} from "./collect.mjs";
export { buildExecutiveChartOptions } from "./executive-render.mjs";
export {
  validateMeasureRegistry,
  SCORECARD_FRAMEWORKS,
  SCORECARD_MEASURES,
} from "./measures.mjs";
export { buildExecutiveDashboardModel };

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((err) => {
    console.error(`governance-scorecard failed: ${err.message}`);
    process.exit(1);
  });
}
