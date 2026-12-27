#!/usr/bin/env node
/**
 * Live-proof suite selection, journeys dry-run, arg parsing and
 * failure-issue formatting (#8758 slice 4 split
 * from live-proof.mjs, behavior-identical): --dry-run validates the
 * suite selection and discovers journey specs (e2e/*.spec.ts) without
 * a base URL or network; zero journeys or an unknown suite fails
 * closed named. --suite is an alias of --suites.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";

export const LIVE_PROOF_SUITES = ["api", "mcp", "ux"];
export const DRY_RUN_SUITES = [...LIVE_PROOF_SUITES, "journeys"];

/** Journey specs discovered from the repo (derived, never a hand list). */
export function discoverJourneys(root = process.cwd()) {
  return readdirSync(join(root, "e2e"), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".spec.ts"))
    .map((e) => `e2e/${e.name}`)
    .sort();
}

/** Dry-run plan: selection validation + journey discovery, no network. */
export function dryRunPlan({ suites = [], root = process.cwd() } = {}) {
  const selected = [...new Set(suites ?? [])];
  const unknown = selected.filter((suite) => !DRY_RUN_SUITES.includes(suite));
  if (selected.length === 0 || unknown.length > 0) {
    return {
      ok: false,
      suites: selected,
      journeys: [],
      detail:
        selected.length === 0
          ? "empty selection"
          : `unknown suite(s): ${unknown.join(",")} (dry-run suites: ${DRY_RUN_SUITES.join(",")})`,
    };
  }
  let journeys = [];
  if (selected.includes("journeys")) {
    try {
      journeys = discoverJourneys(root);
    } catch {
      journeys = [];
    }
    if (journeys.length === 0) {
      return {
        ok: false,
        suites: selected,
        journeys,
        detail: "no journey specs discovered under e2e/*.spec.ts",
      };
    }
  }
  return {
    ok: true,
    suites: selected,
    journeys,
    detail: "dry-run only: no base URL, no network",
  };
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--"))
      args[arg.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[(i += 1)] : "true";
  }
  return args;
}


export function formatFailureIssue(evidence) {
  const failed = evidence.checks.filter((c) => !c.pass);
  const lines = [
    `Automated Docker live proof failed (${evidence.startedAt}, ${evidence.baseUrl}).`,
    "",
    ...failed.map((c) => `- ${c.name}: expected ${c.expected}, actual ${c.actual}`),
    "",
    `Counts: ${JSON.stringify(evidence.counts)}`,
    "Evidence: machine-readable live-proof JSON attached by the CI job.",
    "Loop: fix, merge, proof re-runs automatically; close only on a passing verdict (SupraIVV #7770, harness #8614).",
  ];
  return lines.join("\n");
}

