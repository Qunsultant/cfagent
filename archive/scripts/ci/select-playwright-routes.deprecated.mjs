// @deprecated superseded-by: scripts/ci/selection/playwright-routes.mjs (#8758 slice 3)
#!/usr/bin/env node
// CI selector for Playwright rendered-page tracking (#8168).
// stdin: changed paths, one per line. --event <github event name>.
// stdout: JSON {needed, mode, routes, related, smoke, shards,
// shardList, reason, budget} generated from the one route catalogue
// and config/quality-gates.json ci.playwright (see
// playwright-route-universe.mjs). Nightly: all configured routes.
// PR/merge-group: related routes only + shared/global critical smoke.
import {
  loadCiConfig,
  loadPlaywrightConfig,
  routeUniverse,
  selectRoutes,
  shardPlan,
  durationBudget,
} from "./playwright-route-universe.mjs";

const eventIdx = process.argv.indexOf("--event");
const event = eventIdx >= 0 ? process.argv[eventIdx + 1] : "pull_request";
let input = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) input += chunk;
const changedPaths = input.split("\n").map((s) => s.trim()).filter(Boolean);

const cfg = loadPlaywrightConfig();
const universe = routeUniverse(undefined, cfg);
const selection = selectRoutes({ event, changedPaths, universe, cfg });
const plan = shardPlan(selection.routes.length, cfg);
const budget = durationBudget({
  selectedCount: selection.routes.length,
  cfg,
  jobTimeoutMinutes: loadCiConfig().ci.timeoutsMinutes.playwright,
});
console.log(
  JSON.stringify({
    ...selection,
    universeCount: universe.length,
    shards: plan.count,
    shardList: plan.shards,
    budget,
  }),
);
