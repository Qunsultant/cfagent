// Governance scorecard collector — issue #1893 (epic #1872, G1/G2/G3).
// Output format: the COBIT balanced scorecard (G3 #1875, definition in
// docs/operations/cobit-balanced-scorecard.md) — four perspectives
// (Financial, Customer, Internal process, Learning & growth), every
// number traced to a repo source, gaps stated not filled.
//
// No dependencies; Node 20+ global fetch. Reads the GitHub API, prints a
// markdown scorecard, optionally posts it as a comment on the epic, and
// optionally writes versioned HTML history (--html-dir) for GitHub Pages
// (HTML alongside comments, never instead of them — the #1872 comment
// stays the record).
//
// Failure policy: on ANY API error (including rate limits) the run fails
// WITHOUT posting and WITHOUT writing HTML. A partial scorecard is worse
// than no scorecard. HTML is written only after a successful collect
// (and after a successful post, when --post is set).
//
// Caps (GITHUB_TOKEN allows 1000 API calls/hour; a monthly run must stay
// far below that): at most 60 merged PRs, at most 5 commits examined per
// PR (the first decisive head is usually commit #1), at most 60 main
// commits examined for the post-merge rate, at most 5 pages of 100 items
// per list. Truncation is reported in the scorecard, never hidden.
//
// Classification (§18.2: never report a bare total, and never count a
// superseded attempt as a failure):
// - A commit's check-runs are deduplicated by check name (latest wins —
//   a re-run leaves both a cancelled and a success run behind).
// - pass: every required check completed with conclusion success.
// - fail: any required check concluded failure or timed_out.
// - cancelled-only: no failure, and every required check is cancelled,
//   skipped, or a success/cancelled mix (a superseded attempt — the
//   #1865 aggregator-cancel pattern). Skipped, never counted as fail.
// - incomplete: a required check is missing or still running.
// - firstPassForCommits walks commits in order and returns the first
//   decisive (pass/fail) verdict; cancelled-only and incomplete commits
//   are skipped. No decisive commit means "unknown", reported separately
//   from both pass and fail.

import { pathToFileURL } from "node:url";
import { main } from "./collect.mjs";
export {
  buildScorecardData,
  buildScorecard,
  buildScorecardHtml,
  buildScorecardIndex,
} from "./render.mjs";
export { parseArgs } from "./collect.mjs";
import * as fs from "node:fs";
import * as path from "node:path";

export const REQUIRED_CHECKS = [
  "Load Active Environment",
  "Gitleaks secret scan",
  "Test & Build (Node 22) [PROD]",
  "Policy Gate",
];

export const TYPE_LABELS = [
  "ent-arch",
  "bug",
  "enhancement",
  "fix",
  "hotfix",
  "incident",
  "problem",
  "known-error",
];

const MAX_PRS = 60;
const MAX_COMMITS_PER_PR = 5;
const MAX_MAIN_COMMITS = 60;
const MAX_PAGES = 5;
const API_BASE = "https://api.github.com";

const FAILURE_CONCLUSIONS = new Set(["failure", "timed_out"]);
const CANCELLED_CONCLUSIONS = new Set(["cancelled", "skipped"]);

export function classifyCheckRuns(runs, required = REQUIRED_CHECKS) {
  const latestByName = new Map();
  for (const run of runs || []) {
    if (!required.includes(run.name)) continue;
    const prev = latestByName.get(run.name);
    const stamp = run.updated_at || run.created_at || "";
    const prevStamp = prev ? prev.updated_at || prev.created_at || "" : "";
    if (!prev || stamp >= prevStamp) latestByName.set(run.name, run);
  }
  for (const name of required) {
    if (!latestByName.has(name)) return "incomplete";
  }
  const states = [...latestByName.values()];
  if (states.some((r) => r.status !== "completed")) return "incomplete";
  if (states.some((r) => FAILURE_CONCLUSIONS.has(r.conclusion))) return "fail";
  if (states.every((r) => r.conclusion === "success")) return "pass";
  if (states.every((r) => CANCELLED_CONCLUSIONS.has(r.conclusion) || r.conclusion === "success")) {
    return "cancelled-only";
  }
  return "incomplete";
}

export function firstPassForCommits(commitRuns) {
  for (const entry of commitRuns || []) {
    const verdict = classifyCheckRuns(entry.runs);
    if (verdict === "pass" || verdict === "fail") return verdict;
  }
  return "unknown";
}

export function parseLedger(body) {
  return /follow-ups ledger/i.test(body || "");
}

// v2 PR template shape: the Agent field and the Linked issue field both
// present. Used for template adoption (Learning & growth).
export function usesTemplate(body) {
  if (typeof body !== "string") return false;
  return body.includes("## Agent") && body.includes("## Linked issue");
}

// A non-empty User journey section (issue template field). Used for
// journey coverage (Customer).
export function hasJourney(body) {
  if (typeof body !== "string") return false;
  return /##\s*user journey\s*\n\s*\S/i.test(body);
}

export function medianHours(values) {
  const nums = (values || []).filter((v) => typeof v === "number" && Number.isFinite(v));
  if (!nums.length) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(median * 10) / 10;
}

export function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`governance-scorecard failed: ${err.message}`);
    process.exit(1);
  });
}
