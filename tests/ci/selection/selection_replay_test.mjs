// Replay tests for scripts/ci/selection/ (#8758 slice 3).
// Run: node tests/ci/selection/selection_replay_test.mjs
import assert from "node:assert/strict";
import {
  classify,
  fullThreshold,
  maxDepth,
  shardPartition,
} from "../../../scripts/ci/selection/affected-tests.mjs";
import {
  loadPlaywrightConfig,
  partition,
  routeUniverse,
  selectRoutes,
  shardPlan,
} from "../../../scripts/ci/selection/playwright-route-universe.mjs";

const root = process.cwd();
// Config externalized to config/ci/quality-gates.json; values unchanged.
assert.equal(typeof fullThreshold(root), "number");
assert.equal(typeof maxDepth(root), "number");
assert.equal(classify(["docs/a.md"]).mode, "affected");
assert.equal(classify(["src/x.ts"]).mode, "affected");
assert.deepEqual(shardPartition(["a", "b", "c", "d"], 1, 2), ["a", "c"]);
const cfg = loadPlaywrightConfig(root);
assert.ok(cfg, "ci.playwright config loads from config/ci/quality-gates.json");
assert.deepEqual(partition(["a", "b", "c"], 2, 2), ["b"]);
assert.equal(typeof shardPlan(0, cfg), "object");
assert.equal(
  typeof selectRoutes({
    event: "schedule",
    changedPaths: [],
    universe: routeUniverse(root, cfg),
    cfg,
  }),
  "object",
);
console.log("selection replay: ok");
