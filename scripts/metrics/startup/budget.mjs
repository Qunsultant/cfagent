// Startup budget (#6281, #8758 slice 5): extracted from measure-startup.mjs.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseFlagArgs } from "../../supraops/shared/parse-args.mjs";
const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
export const DEFAULT_OUT = "startup-measurement.json";
export const DEFAULT_RUNS = 5;
export const TOP_MODULES = 10;
export const DEFAULT_CONFIG = "scripts/metrics/startup/measure-startup.config.json";
export function median(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("median requires a non-empty array of numbers");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Largest modules from an esbuild metafile, sorted by input bytes desc.
 * @param {object} metafile - esbuild metafile ({ inputs: { path: { bytes } } })
 * @param {number} limit - how many to return
 * @returns {{ path: string, bytes: number }[]}
 */
export function topModules(metafile, limit) {
  const inputs = metafile?.inputs ?? {};
  return Object.entries(inputs)
    .map(([path, info]) => ({ path, bytes: info?.bytes ?? 0 }))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, limit);
}

/** Budget ceiling in bytes: baseline + maxGrowthPct, floored. */
export function budgetLimitBytes(baselineBytes, maxGrowthPct) {
  return Math.floor(baselineBytes * (1 + maxGrowthPct / 100));
}

/** True when bytes exceed the budget ceiling. At the limit is not over. */
export function exceedsBudget(bytes, baselineBytes, maxGrowthPct) {
  return bytes > budgetLimitBytes(baselineBytes, maxGrowthPct);
}

/**
 * Validate + normalize a budget config object.
 * @returns {{ baselineBytes: number, baselineCommit: string | null, maxGrowthPct: number }}
 */
export function validateBudgetConfig(config) {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("budget config must be an object");
  }
  const { baselineBytes, baselineCommit = null, maxGrowthPct } = config;
  if (!Number.isInteger(baselineBytes) || baselineBytes <= 0) {
    throw new Error("budget config baselineBytes must be a positive integer");
  }
  if (baselineCommit !== null && (typeof baselineCommit !== "string" || baselineCommit === "")) {
    throw new Error("budget config baselineCommit must be a non-empty string when present");
  }
  if (typeof maxGrowthPct !== "number" || !Number.isFinite(maxGrowthPct) || maxGrowthPct <= 0) {
    throw new Error("budget config maxGrowthPct must be a positive number");
  }
  return { baselineBytes, baselineCommit, maxGrowthPct };
}

/** Load + validate a budget config file. */
export function loadBudgetConfig(configPath) {
  let raw;
  try {
    raw = readFileSync(configPath, "utf8");
  } catch {
    throw new Error(`budget config not found: ${configPath}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`budget config is not valid JSON: ${configPath}`);
  }
  return validateBudgetConfig(parsed);
}

/**
 * Assess measured bytes against a validated config.
 * @returns {{ bytes, baselineBytes, limitBytes, maxGrowthPct, over, overByBytes }}
 */
export function assessBudget(bytes, config) {
  const limitBytes = budgetLimitBytes(config.baselineBytes, config.maxGrowthPct);
  const over = bytes > limitBytes;
  return {
    bytes,
    baselineBytes: config.baselineBytes,
    limitBytes,
    maxGrowthPct: config.maxGrowthPct,
    over,
    overByBytes: over ? bytes - limitBytes : 0,
  };
}

/** Parse CLI args. Throws on unknown flags or invalid values. */
export function parseArgs(argv) {
  return parseFlagArgs(argv, {
    flags: {
      out: { default: DEFAULT_OUT },
      "esbuild-only": { key: "esbuildOnly", type: "boolean", default: false },
      runs: { type: "integer", default: DEFAULT_RUNS },
      config: { default: DEFAULT_CONFIG },
    },
    messages: {
      unknown: (flag) => `unknown argument: ${flag}`,
      unexpected: (flag) => `unknown argument: ${flag}`,
      missingValue: (flag) => `${flag} requires a value`,
    },
  });
}

// ---------------------------------------------------------------------------
// Measurement engine
// ---------------------------------------------------------------------------

/** Run a command, capturing output. Rejects on spawn failure; resolves with code. */
