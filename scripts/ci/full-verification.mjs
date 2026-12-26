#!/usr/bin/env node
// SupraOps build phase: full verification producer. Composes every gate
// locally before push; verify-tier1 is one step (policy), superseded as
// the whole. Fail-closed: missing mechanism/config/step = failure named.
//
// One preflight home (CPO #8827, COO differential): the pr-preflight step
// needs the real PR title/body/labels, which only the author has before
// filing. They pass through config-declared substitution — a step command
// token "{bodyFile}" / "{title}" / "{labels}" / "{base}" / "{head}" is
// replaced from --body-file/--title/--labels/--base/--head. A step may
// declare "skipIfMissing": ["bodyFile"] in config/full-verification.json:
// in CI mode (no body file exists) that step is a NAMED skip, never a
// false failure; locally with --body-file it runs for real.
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
export const SUBSTITUTION_DEFAULTS = {
  base: "origin/main",
  head: "HEAD",
  title: "",
  labels: "",
  bodyFile: "",
};
/** Replace {name} tokens in a config-declared command from values. */
export function substituteCommand(command, values = {}) {
  const merged = { ...SUBSTITUTION_DEFAULTS, ...values };
  return command.map((token) =>
    String(token).replace(/\{(\w+)\}/g, (whole, name) =>
      name in merged ? String(merged[name] ?? "") : whole,
    ),
  );
}
/** Names from step.skipIfMissing that have no supplied value. */
export function missingSkipInputs(step, values = {}) {
  return (step.skipIfMissing ?? []).filter((name) => !values[name]);
}
export function runSteps(
  steps,
  { root = process.cwd(), only = null, dryRun = false, exec = spawnSync, values = {} } = {},
) {
  const selected = only ? steps.filter((s) => only.includes(s.id)) : steps;
  if (only && selected.length !== only.length)
    return {
      verdict: "fail",
      failures: [{ id: "unknown-step", fix: "Use --list ids" }],
      skipped: [],
    };
  const failures = [];
  const skipped = [];
  for (const s of selected) {
    const missing = missingSkipInputs(s, values);
    if (missing.length) {
      skipped.push({ id: s.id, missing });
      console.log(
        `FULL_VERIFICATION_SKIP ${s.id} missing ${missing.join(",")} (named skip: supply --body-file locally; CI has no PR body file)`,
      );
      continue;
    }
    const command = substituteCommand(s.command, values);
    if (dryRun) {
      console.log(`FULL_VERIFICATION_DRY ${s.id} ${command.join(" ")}`);
      continue;
    }
    const r = exec(command[0], command.slice(1), {
      cwd: root,
      encoding: "utf8",
    });
    const ok = r && r.status === 0;
    console.log(`FULL_VERIFICATION_${ok ? "PASS" : "FAIL"} ${s.id}`);
    if (!ok && s.required !== false)
      failures.push({
        id: s.id,
        fix: s.fix,
        detail: String((r && (r.stdout || r.stderr)) || "").slice(-500),
      });
  }
  return { verdict: failures.length ? "fail" : "pass", failures, skipped };
}
export function parseValues(args) {
  const arg = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const values = {};
  if (arg("--body-file")) values.bodyFile = arg("--body-file");
  if (arg("--title") !== undefined) values.title = arg("--title");
  if (arg("--labels") !== undefined) values.labels = arg("--labels");
  if (arg("--base")) values.base = arg("--base");
  if (arg("--head")) values.head = arg("--head");
  return values;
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
    const { verdict, failures } = runSteps(steps, {
      only,
      dryRun: args.includes("--dry-run"),
      values: parseValues(args),
    });
    failures.forEach((f) => console.log(`FIX ${f.id}: ${f.fix}`));
    console.log(`FULL_VERIFICATION_${verdict.toUpperCase()}`);
    process.exit(verdict === "pass" ? 0 : 1);
  } catch (e) {
    console.log(String(e.message || e));
    process.exit(1);
  }
}
