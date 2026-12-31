#!/usr/bin/env node
/**
 * Live-proof suite selection, journeys dry-run, arg parsing and
 * failure-issue formatting (#8758 slice 4 split
 * from live-proof.mjs, behavior-identical): --dry-run validates the
 * suite selection and discovers journey specs (tests/supra/supraivv/playwright/specs/*.spec.ts) without
 * a base URL or network; zero journeys or an unknown suite fails
 * closed named. --suite is an alias of --suites.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const LIVE_PROOF_SUITES = ["docker", "api", "mcp", "ux", "journeys", "counts"];
/** Evidence legs (#9061 P0): same proof, existing volume and wipe volume. */
export const LIVE_PROOF_LEGS = ["existing-volume", "wipe-volume"];
/** Config-externalized expected-count keys (quality-gates.json ci.ivv.expectedCounts). */
export const LIVE_PROOF_COUNT_KEYS = [
  "legacyTables",
  "journal",
  "seedAreas",
  "definitions",
  "providers",
  "routes",
  "foreignKeyViolations",
  "startupRunCount",
];
export const DRY_RUN_SUITES = LIVE_PROOF_SUITES;
export const LIVE_PROOF_CODES = {
  selection: "LIVE_PROOF_SUITE_SELECTION_INVALID",
  journeyDiscovery: "LIVE_PROOF_JOURNEY_DISCOVERY_FAILED",
  journeyRunner: "LIVE_PROOF_JOURNEY_RUNNER_MISSING",
  journeyFailed: "LIVE_PROOF_JOURNEY_FAILED",
  countsMismatch: "LIVE_PROOF_COUNTS_MISMATCH",
  countsNotRecorded: "LIVE_PROOF_COUNTS_NOT_RECORDED",
  legInvalid: "LIVE_PROOF_LEG_INVALID",
  paidScreener: "LIVE_PROOF_PAID_SCREENER_FAILED",
  referrals: "LIVE_PROOF_REFERRALS_FAILED",
  dockerHealth: "LIVE_PROOF_DOCKER_HEALTH_FAILED",
};

/**
 * Journey specs discovered from tests/supra/supraivv/playwright/specs/journeys (derived, never a hand
 * registry, #8800). Each spec declares journeyMeta {id,surface,
 * classification i1|i2|i3}; filename stem must equal id. Duplicate,
 * missing meta, unclassified, empty/missing dir fail closed coded.
 */
export function discoverJourneys(
  root = process.cwd(),
  journeyDir = "tests/supra/supraivv/playwright/specs/journeys",
) {
  let entries;
  try {
    entries = readdirSync(join(root, journeyDir), { withFileTypes: true });
  } catch {
    return {
      journeys: [],
      failures: [`${LIVE_PROOF_CODES.journeyDiscovery}: journey directory missing: ${journeyDir}`],
    };
  }
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith(".spec.ts"))
    .map((e) => e.name)
    .sort();
  const journeys = [];
  const failures = [];
  const seen = new Map();
  if (files.length === 0)
    failures.push(`${LIVE_PROOF_CODES.journeyDiscovery}: no journeys discovered in ${journeyDir}`);
  for (const file of files) {
    const text = readFileSync(join(root, journeyDir, file), "utf8");
    const meta = text.match(
      /export const journeyMeta\s*=\s*\{[^}]*id:\s*"([^"]+)"[^}]*surface:\s*"([^"]+)"[^}]*classification:\s*"(i[123])"/s,
    );
    if (!meta) {
      failures.push(
        `${LIVE_PROOF_CODES.journeyDiscovery}: ${file}: missing/unclassified journeyMeta`,
      );
      continue;
    }
    const [, id, surface, classification] = meta;
    if (file !== `${id}.spec.ts`)
      failures.push(
        `${LIVE_PROOF_CODES.journeyDiscovery}: ${file}: filename stem != journey id ${id}`,
      );
    if (seen.has(id))
      failures.push(`${LIVE_PROOF_CODES.journeyDiscovery}: duplicate journey id ${id}`);
    seen.set(id, file);
    journeys.push({
      id,
      surface,
      classification,
      file: `${journeyDir}/${file}`,
    });
  }
  return { journeys, failures };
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
    const found = discoverJourneys(root);
    journeys = found.journeys.map((j) => j.file);
    if (found.failures.length > 0 || journeys.length === 0) {
      return {
        ok: false,
        suites: selected,
        journeys,
        detail: found.failures.join("; ") || "no journeys",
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

/**
 * Derive P0 proof counts from the recorded readiness state (#9061).
 * Readiness only reads recorded state (zero coupling); a count the
 * state does not record derives as null and fails closed named in
 * the runner — never estimated, never a banner pass.
 */
export function deriveProofCounts(readiness) {
  const areas = Array.isArray(readiness?.areas) ? readiness.areas : [];
  const stages = Array.isArray(readiness?.stages) ? readiness.stages : [];
  const stageCounts = Object.assign({}, ...stages.map((s) => s?.counts ?? {}));
  const areaAfter = (pattern) => {
    const area = areas.find(
      (a) => pattern.test(String(a?.name ?? "")) || pattern.test(String(a?.table ?? "")),
    );
    return typeof area?.after === "number" ? area.after : null;
  };
  const stageRuns = stages.map((s) => stages.filter((other) => other?.stage === s?.stage).length);
  const migrationStages = stages.filter((s) => s?.stage === "migration").length;
  return {
    legacyTables:
      typeof stageCounts.legacyTables === "number"
        ? stageCounts.legacyTables
        : areas.filter((a) => /_legacy($|_)/.test(String(a?.table ?? ""))).length,
    // Journal 1=1: exactly one migration stage recorded for the one
    // journal, applied migrations recorded with it.
    journal: migrationStages === 1 && Array.isArray(readiness?.appliedMigrations) ? 1 : 0,
    seedAreas: areas.length > 0 ? areas.length : null,
    definitions:
      typeof readiness?.definitionsTotal === "number"
        ? readiness.definitionsTotal
        : typeof stageCounts.definitions === "number"
          ? stageCounts.definitions
          : null,
    providers: areaAfter(/^providers$/),
    routes: areaAfter(/^capabilityRoutes$/),
    foreignKeyViolations:
      typeof stageCounts.foreignKeyViolations === "number"
        ? stageCounts.foreignKeyViolations
        : null,
    startupRunCount: stages.length > 0 ? Math.max(...stageRuns) : null,
    referralRules: areaAfter(/referral/i),
  };
}

/** Missing/non-numeric expected counts fail closed by key name. */
export function validateExpectedCounts(expected) {
  return LIVE_PROOF_COUNT_KEYS.filter((key) => typeof expected?.[key] !== "number").map(
    (key) => `${LIVE_PROOF_CODES.countsNotRecorded}: expectedCounts.${key} not configured`,
  );
}
