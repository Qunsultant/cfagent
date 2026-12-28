#!/usr/bin/env node
/**
 * scripts/qa/parity/parity.mjs — test-parity harness (issue #1746, program #1736 item 10).
 *
 * The discipline items 1–9 enforced manually, made runnable: a refactor PR
 * captures a baseline suite snapshot, compares old vs new behavior, and
 * carries a parity checklist into its §15. Nothing here changes production
 * behavior and nothing here redefines what passes — it measures the
 * repo's own gates (typecheck, vitest suite, build) and fails loudly on
 * silent weakening.
 *
 * Subcommands:
 *   capture --label <label> --out <file>
 *     Run typecheck + the vitest suite (JSON reporter) + build on the
 *     current checkout and write a snapshot. Capture always exits 0 when
 *     the snapshot is written, even when the suite is red: measurement
 *     is not enforcement. A red snapshot is warned about on stderr and
 *     refused as a compare baseline (parity is undefined against red).
 *   compare --baseline <file> [--current <file>] [--removals <file>] [--out <file>]
 *     Compare a baseline snapshot against the current checkout (or a
 *     --current snapshot). Exit 0 = parity holds, 1 = parity failure,
 *     2 = harness failure (unreadable input, unparseable output — never
 *     silently skipped). Unlisted test-file removals fail; removals
 *     listed in --removals ({ "<path>": "<reason>" }) pass as accepted
 *     and are reported as such, never hidden.
 *   checklist
 *     Print the canonical per-PR parity checklist (markdown) for pasting
 *     into a PR body or §15.
 *   check --checklist <file>
 *     Validate a filled checklist: every required group must appear as a
 *     checked `- [x]` line. Exit 0 = complete, 1 = gaps listed.
 *   report --comparison <file> --baseline <file> --current <file>
 *     Render the migration parity report (markdown) for a §15.
 *
 * Parity surface, deliberately: typecheck + suite + build. The design
 * token check stays in `npm run check` (it guards token drift, not
 * behavior), and the policy gate stays in scripts/supraops/verify/verify-before-merge.sh
 * (it guards PR policy, not behavior). This harness composes with both
 * and replaces neither.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SNAPSHOT_VERSION,
  CHECKLIST_GROUPS,
  CHECKLIST_TEMPLATE,
  parseVitestJson,
  buildSnapshot,
  compareSnapshots,
  validateChecklist,
  renderReport,
} from "./snapshot.mjs";
export {
  SNAPSHOT_VERSION,
  CHECKLIST_GROUPS,
  CHECKLIST_TEMPLATE,
  parseVitestJson,
  buildSnapshot,
  compareSnapshots,
  validateChecklist,
  renderReport,
};
const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "../../..");

function runQuiet(command, args) {
  try {
    execFileSync(command, args, { cwd: REPO_ROOT, stdio: "ignore" });
    return "pass";
  } catch {
    return "fail";
  }
}

function gitField(args, fallback = "unknown") {
  try {
    return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
  } catch {
    return fallback;
  }
}

function captureCurrent(label) {
  const typecheck = runQuiet("npm", ["run", "typecheck", "--silent"]);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "parity-"));
  const vitestOut = path.join(tmpDir, "vitest.json");
  let tests;
  try {
    // A failing suite exits non-zero; the JSON file is still written and
    // is the measurement. Only a missing/unparseable file is a harness error.
    execFileSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${vitestOut}`], {
      cwd: REPO_ROOT,
      stdio: "ignore",
    });
  } catch {
    // Non-zero vitest exit = suite failures, not a harness failure.
  }
  if (!fs.existsSync(vitestOut)) {
    throw new Error("parity: vitest produced no JSON output file");
  }
  tests = parseVitestJson(fs.readFileSync(vitestOut, "utf8"), REPO_ROOT);
  const build = runQuiet("npm", ["run", "build", "--silent"]);
  return buildSnapshot({
    label,
    commit: gitField(["rev-parse", "--short", "HEAD"]),
    branch: gitField(["rev-parse", "--abbrev-ref", "HEAD"]),
    typecheck,
    build,
    tests,
  });
}

function loadJson(file, what) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`parity: cannot read ${what} JSON from ${file}`);
  }
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith("--")) {
      flags[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return flags;
}

function usage() {
  return [
    "Usage: node scripts/qa/parity/parity.mjs <capture|compare|checklist|check|report> [flags]",
    "  capture --label <label> --out <file>",
    "  compare --baseline <file> [--current <file>] [--removals <file>] [--out <file>]",
    "  checklist",
    "  check --checklist <file>",
    "  report --comparison <file> --baseline <file> --current <file>",
  ].join("\n");
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const flags = parseFlags(rest);
  try {
    if (subcommand === "capture") {
      if (!flags.label || !flags.out) {
        console.error(usage());
        return 2;
      }
      const snapshot = captureCurrent(flags.label);
      fs.writeFileSync(flags.out, `${JSON.stringify(snapshot, null, 2)}\n`);
      if (!isGreen(snapshot)) {
        console.error(
          "parity: warning: captured snapshot is not green (typecheck/build/test failures recorded); it cannot serve as a compare baseline",
        );
      }
      console.log(`parity: snapshot written to ${flags.out}`);
      return 0;
    }
    if (subcommand === "compare") {
      if (!flags.baseline) {
        console.error(usage());
        return 2;
      }
      const baseline = loadJson(flags.baseline, "baseline");
      const current = flags.current
        ? loadJson(flags.current, "current")
        : captureCurrent("current");
      const acceptedRemovals = flags.removals ? loadJson(flags.removals, "accepted removals") : {};
      const comparison = compareSnapshots(baseline, current, { acceptedRemovals });
      if (flags.out) {
        fs.writeFileSync(flags.out, `${JSON.stringify(comparison, null, 2)}\n`);
      }
      console.log(renderReport(comparison, baseline, current));
      return comparison.pass ? 0 : 1;
    }
    if (subcommand === "checklist") {
      console.log(CHECKLIST_TEMPLATE);
      return 0;
    }
    if (subcommand === "check") {
      if (!flags.checklist) {
        console.error(usage());
        return 2;
      }
      const result = validateChecklist(fs.readFileSync(flags.checklist, "utf8"));
      if (result.pass) {
        console.log("parity: checklist complete");
        return 0;
      }
      console.error(`parity: checklist incomplete, missing groups: ${result.missing.join(", ")}`);
      return 1;
    }
    if (subcommand === "report") {
      if (!flags.comparison || !flags.baseline || !flags.current) {
        console.error(usage());
        return 2;
      }
      console.log(
        renderReport(
          loadJson(flags.comparison, "comparison"),
          loadJson(flags.baseline, "baseline"),
          loadJson(flags.current, "current"),
        ),
      );
      return 0;
    }
    console.error(usage());
    return 2;
  } catch (err) {
    // Harness failure: reported, never skipped, never masked as a pass.
    console.error(`parity: harness failure: ${err.message}`);
    return 2;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH;
if (isMain) {
  process.exit(main(process.argv.slice(2)));
}
