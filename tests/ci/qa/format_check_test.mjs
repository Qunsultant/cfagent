// Planted tests (#9080): line-scoped format check with baseline debt.
// Run: node tests/ci/qa/format_check_test.mjs
import assert from "node:assert/strict";
import { formatDebtVerdict, parseDiffRanges } from "../../../scripts/supraops/format-check.mjs";

// Diff hunk parsing, both sides, zero-count hunks implicated.
assert.deepEqual(parseDiffRanges("@@ -10,3 +12,2 @@ fn\n@@ -20 +22,0 @@\n", "-"), [
  { start: 10, end: 12 },
  { start: 20, end: 20 },
]);
assert.deepEqual(parseDiffRanges("@@ -10,3 +12,2 @@ fn\n@@ -20 +22,0 @@\n", "+"), [
  { start: 12, end: 13 },
  { start: 22, end: 22 },
]);

// One-line touch in a file with whole-file debt: untouched debt is
// baseline (named, not blocking), the clean changed line passes.
const debtEverywhere = [{ start: 1, end: 500 }];
const oneLineTouch = formatDebtVerdict(
  [{ start: 250, end: 250 }],
  [
    { start: 1, end: 249 },
    { start: 251, end: 500 },
  ],
);
assert.deepEqual(oneLineTouch.blocking, []);
assert.equal(oneLineTouch.baselineDebt.length, 499);

// A changed line that is itself unformatted blocks, named by line.
const dirtyTouch = formatDebtVerdict([{ start: 250, end: 252 }], debtEverywhere);
assert.deepEqual(dirtyTouch.blocking, [250, 251, 252]);
assert.equal(dirtyTouch.baselineDebt.length, 497);

// New file: every line changed, so all debt blocks.
const newFile = formatDebtVerdict([{ start: 1, end: 10 }], [{ start: 3, end: 4 }]);
assert.deepEqual(newFile.blocking, [3, 4]);
assert.deepEqual(newFile.baselineDebt, []);

// Clean file: no debt anywhere.
assert.deepEqual(formatDebtVerdict([{ start: 1, end: 5 }], []), {
  blocking: [],
  baselineDebt: [],
});
console.log("format-check planted: all assertions passed");
