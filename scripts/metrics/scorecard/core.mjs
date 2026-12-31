// Shared scorecard/dashboard constants and pure helpers.
// Required-check names mirror config/ci/enrollment.json; collect.mjs
// reads that config at runtime when present so enrollment stays the
// one declaration.
export const REQUIRED_CHECKS = [
  "Load Active Environment",
  "Test & Build (Node 22) [PROD]",
  "Policy Gate",
  "Gitleaks secret scan",
  "Analyze (javascript-typescript)",
  "SupraOps QA",
  "Fast gates (typecheck + build)",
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

export const MAX_PRS = 60;
export const MAX_COMMITS_PER_PR = 5;
export const MAX_MAIN_COMMITS = 60;
export const MAX_PAGES = 5;
export const API_BASE = "https://api.github.com";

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
  if (
    states.every(
      (r) =>
        CANCELLED_CONCLUSIONS.has(r.conclusion) || r.conclusion === "success",
    )
  ) {
    return "cancelled-only";
  }
  return "incomplete";
}

export function firstPassForCommits(commitRuns, required = REQUIRED_CHECKS) {
  for (const entry of commitRuns || []) {
    const verdict = classifyCheckRuns(entry.runs, required);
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
  const nums = (values || []).filter(
    (v) => typeof v === "number" && Number.isFinite(v),
  );
  if (!nums.length) return null;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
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
