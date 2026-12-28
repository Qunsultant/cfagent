#!/usr/bin/env node
// @deprecated superseded-by: scripts/supraops/deliver/preflight.mjs
// SupraOps build phase: full verification producer. Composes every gate
// locally before push; verify-tier1 is one step (policy), superseded as
// the whole. Fail-closed: missing mechanism/config/step = failure named.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
export function loadSteps(root) {
  const p = join(root, "config/full-verification.json");
  if (!existsSync(p))
    throw new Error("FULL_VERIFICATION_FAIL config missing config/full-verification.json");
  const cfg = JSON.parse(readFileSync(p, "utf8"));
  if (!Array.isArray(cfg.steps) || !cfg.steps.length)
    throw new Error("FULL_VERIFICATION_FAIL empty steps");
  return cfg.steps;
}
export function runSteps(
  steps,
  { root = process.cwd(), only = null, dryRun = false, exec = spawnSync } = {},
) {
  const selected = only ? steps.filter((s) => only.includes(s.id)) : steps;
  if (only && selected.length !== only.length)
    return { verdict: "fail", failures: [{ id: "unknown-step", fix: "Use --list ids" }] };
  const failures = [];
  for (const s of selected) {
    if (dryRun) {
      console.log(`FULL_VERIFICATION_DRY ${s.id} ${s.command.join(" ")}`);
      continue;
    }
    const r = exec(s.command[0], s.command.slice(1), { cwd: root, encoding: "utf8" });
    const ok = r && r.status === 0;
    console.log(`FULL_VERIFICATION_${ok ? "PASS" : "FAIL"} ${s.id}`);
    if (!ok && s.required !== false)
      failures.push({
        id: s.id,
        fix: s.fix,
        detail: String((r && (r.stdout || r.stderr)) || "").slice(-500),
      });
  }
  return { verdict: failures.length ? "fail" : "pass", failures };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  try {
    const steps = loadSteps(process.cwd());
    if (args.includes("--list")) {
      steps.forEach((s) => console.log(s.id));
      process.exit(0);
    }
    const onlyIdx = args.indexOf("--only");
    const only = onlyIdx >= 0 ? args[onlyIdx + 1].split(",") : null;
    const { verdict, failures } = runSteps(steps, { only, dryRun: args.includes("--dry-run") });
    failures.forEach((f) => console.log(`FIX ${f.id}: ${f.fix}`));
    console.log(`FULL_VERIFICATION_${verdict.toUpperCase()}`);
    process.exit(verdict === "pass" ? 0 : 1);
  } catch (e) {
    console.log(String(e.message || e));
    process.exit(1);
  }
}
