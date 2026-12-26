// Startup budget (#6281, #8758 slice 5): extracted from measure-startup.mjs.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
  const args = {
    out: DEFAULT_OUT,
    esbuildOnly: false,
    runs: DEFAULT_RUNS,
    config: DEFAULT_CONFIG,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--esbuild-only") {
      args.esbuildOnly = true;
    } else if (arg === "--out" || arg === "--config" || arg === "--runs") {
      const value = argv[++i];
      if (value === undefined || value.startsWith("--")) {
        throw new Error(`${arg} requires a value`);
      }
      if (arg === "--out") args.out = value;
      else if (arg === "--config") args.config = value;
      else {
        const runs = Number(value);
        if (!Number.isInteger(runs) || runs < 1) {
          throw new Error("--runs must be a positive integer");
        }
        args.runs = runs;
      }
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return args;
}

// ---------------------------------------------------------------------------
// Measurement engine
// ---------------------------------------------------------------------------

/** Run a command, capturing output. Rejects on spawn failure; resolves with code. */
