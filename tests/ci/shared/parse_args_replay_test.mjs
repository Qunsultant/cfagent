// Replay tests for scripts/supraops/shared/parse-args.mjs (#9201):
// blast radius of the three migrated callers, behavior preserved.
import assert from "node:assert";
import { parseFlagArgs } from "../../../scripts/supraops/shared/parse-args.mjs";
import { parseArgs as changelogArgs } from "../../../scripts/ci/reporting/changelog.mjs";
import { parseArgs as budgetArgs } from "../../../scripts/metrics/startup/budget.mjs";
import { parseArgs as liveProofArgs } from "../../../scripts/ci/deploy/live-proof-support.mjs";

assert.deepEqual(changelogArgs(["--tag", "v1", "--fragments-dir", "x"]), {
  tag: "v1",
  fragmentsDir: "x",
});
assert.throws(() => changelogArgs([]), /--tag is required/);
assert.throws(() => changelogArgs(["--bogus", "x"]), /unknown flag: --bogus/);
assert.throws(() => changelogArgs(["pos"]), /unexpected argument: pos/);

assert.equal(budgetArgs([]).runs, 5);
assert.deepEqual(
  budgetArgs(["--runs", "3", "--esbuild-only"]).esbuildOnly,
  true,
);
assert.throws(
  () => budgetArgs(["--runs", "0"]),
  /--runs must be a positive integer/,
);
assert.throws(() => budgetArgs(["--nope"]), /unknown argument: --nope/);
assert.throws(() => budgetArgs(["--out"]), /--out requires a value/);

assert.deepEqual(
  liveProofArgs(["positional", "--suite", "docker", "--dry-run"]),
  {
    suite: "docker",
    "dry-run": "true",
  },
);

assert.deepEqual(
  parseFlagArgs(["--a", "1"], { flags: { a: { type: "integer" } } }),
  { a: 1 },
);
console.log("parse_args replay: ok");
