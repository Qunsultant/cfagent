// Generates hand-workflow YAML in .github/workflows/ from templates in
// config/workflows/, substituting the runner pin from the single CI
// config source config/ci/quality-gates.json ci.runner (owner 2026-12-30:
// runner pins are generated, never manually created). GitHub evaluates
// runs-on before checkout, so the generated file carries the literal —
// generated from config, not hand-edited. Drift fails gen:check.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export const GENERATED_WORKFLOWS = ["supraops-qa.yml", "workflow-output-archive.yml"];

export function ciRunner() {
  const gates = JSON.parse(readFileSync(join(REPO_ROOT, "config/ci/quality-gates.json"), "utf-8"));
  const runner = gates.ci?.runner;
  if (!runner) throw new Error("config/ci/quality-gates.json ci.runner missing");
  return runner;
}

export function generateWorkflow(name, runner = ciRunner()) {
  const template = readFileSync(join(REPO_ROOT, "config/workflows", name), "utf-8");
  if (!template.includes("{{ci_runner}}")) {
    throw new Error(`config/workflows/${name} missing {{ci_runner}} placeholder`);
  }
  const header =
    `# GENERATED from config/workflows/${name} by scripts/ci/workflows/generate.mjs;\n` +
    `# runner pin from config/ci/quality-gates.json ci.runner. Do not hand-edit:\n` +
    `# change config/template, regenerate (gen:check drift-fails).\n`;
  return header + template.replaceAll("{{ci_runner}}", runner);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let drift = false;
  for (const name of GENERATED_WORKFLOWS) {
    const out = generateWorkflow(name);
    const path = join(REPO_ROOT, ".github/workflows", name);
    if (process.argv.includes("--write")) {
      writeFileSync(path, out);
    } else if (process.argv.includes("--check")) {
      if (readFileSync(path, "utf-8") !== out) {
        console.error(`DRIFT .github/workflows/${name}: regenerate via scripts/ci/workflows/generate.mjs --write`);
        drift = true;
      }
    } else process.stdout.write(out);
  }
  if (drift) process.exit(1);
  if (process.argv.includes("--check")) console.log("generated workflows up to date (runner from config ci.runner)");
}
