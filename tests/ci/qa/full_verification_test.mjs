// Planted tests (#9080): named annotation per failing
// full-verification sub-step. Run: node tests/ci/qa/full_verification_test.mjs
import assert from "node:assert/strict";
import { failureAnnotation, runSteps } from "../../../scripts/ci/full-verification.mjs";

assert.equal(
  failureAnnotation({ id: "format", fix: "Run prettier on changed files" }),
  "::error title=FULL_VERIFICATION_FAIL format::full-verification sub-step 'format' failed — fix: Run prettier on changed files",
);

const lines = [];
const steps = [
  { id: "format", command: ["planted-format"], required: true, fix: "format fix" },
  { id: "typecheck", command: ["planted-typecheck"], required: true, fix: "type fix" },
  { id: "gen-check", command: ["planted-gen"], required: true, fix: "gen fix" },
];
const exec = (cmd) =>
  cmd === "planted-typecheck"
    ? { status: 0, stdout: "", stderr: "" }
    : { status: 1, stdout: "planted failure", stderr: "" };
const result = runSteps(steps, { exec, log: (l) => lines.push(l) });
assert.equal(result.verdict, "fail");
assert.deepEqual(
  result.failures.map((f) => f.id),
  ["format", "gen-check"],
);
// Exactly one named annotation per failing sub-step, none for pass.
const annotations = lines.filter((l) => l.startsWith("::error title=FULL_VERIFICATION_FAIL "));
assert.deepEqual(annotations, [failureAnnotation(steps[0]), failureAnnotation(steps[2])]);
console.log("full-verification planted: all assertions passed");
