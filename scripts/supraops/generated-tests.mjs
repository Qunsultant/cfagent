// SupraOps generation pipeline step (#8612, pipeline #8163):
// gen:check is the CI drift gate for generated operation-contract
// tests; gen:all regenerates the artifact through the same suite.
// One component, one runner — no lane-local generation script.
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Mirror the suite pretest so a bare QA checkout has the same
// generated index the normal test run produces.
execSync("node scripts/generate/generate-ctrlk-index.mjs", { cwd: REPO_ROOT, stdio: "inherit" });
execSync(
  "npx vitest run tests/supra/supraops/component/operation-contract-generated.contract.small.i3.test.ts",
  {
    cwd: REPO_ROOT,
    stdio: "inherit",
  },
);
