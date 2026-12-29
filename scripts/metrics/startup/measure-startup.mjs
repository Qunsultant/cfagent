#!/usr/bin/env node
/**
 * scripts/metrics/startup/measure-startup.mjs — worker startup measurement harness (#6281).
 *
 * Rebuilds the #3185 diagnosis measurement as an in-repo script (the original
 * lived in /tmp and is gone; this one is committed, so it cannot be lost to a
 * restart). It measures, on the current tree:
 *
 *  1. Worker bundle bytes — the `wrangler deploy --dry-run` bundle is the
 *     authoritative number (it is literally the deploy's build). The
 *     esbuild-direct build is informational and supplies the metafile.
 *  2. Largest modules from the esbuild metafile (where the bytes live).
 *  3. Parse-only time: `node --check` on the bundle, several runs, median.
 *  4. Full import CPU: importing the bundle in a fresh Node process per run,
 *     median. Node is not workerd — this is a regression signal, not a
 *     deploy prediction, and it is reported, never gated on.
 *  5. Budget check: fail when the wrangler bundle bytes exceed
 *     baselineBytes + maxGrowthPct from scripts/metrics/startup/measure-startup.config.json
 *     (PROPOSED 5%, owner decision). Startup time is reported as a CI
 *     artifact, never a failing gate (CI machine timing is too noisy).
 *
 * How the esbuild-direct build stays faithful to wrangler: entry
 * src/server.ts, bundle, minify, format esm, target es2022, platform node
 * (the static graph imports node:* builtins, which platform browser
 * rejects), conditions [workerd, worker, browser], and `cloudflare:*`
 * aliased to the measurement stub (scripts/metrics/startup/measure-startup.cloudflare-stub.mjs)
 * so the bundle imports in plain Node. Calibrated 2026-11-23 on main
 * 1841712537: esbuild 13,667,629 bytes / 4,342 modules vs wrangler dry-run
 * 14,197,253 bytes — the ~3.7% gap is wrangler's node-compat shims, which
 * esbuild leaves external under platform node. That is why the budget is
 * enforced on the wrangler number, never the esbuild number.
 *
 * Usage:
 *   node scripts/metrics/startup/measure-startup.mjs [--out <report.json>]
 *       [--config <config.json>] [--runs <n>] [--esbuild-only]
 * Defaults: --out startup-measurement.json, --config
 * scripts/metrics/startup/measure-startup.config.json, --runs 5. --esbuild-only skips the
 * wrangler dry-run (local iteration; the budget verdict is skipped too,
 * because the esbuild bytes are not the deploy bytes). Requires dist/ for
 * the wrangler dry-run — run `npm run build` first.
 *
 * Exit code: 0 = measured, budget OK (or skipped in --esbuild-only);
 * 1 = budget exceeded; 2 = measurement/config error.
 *
 * esbuild is a transitive dependency (via vite/wrangler); the import below
 * relies on npm hoisting it to node_modules, as `npx wrangler` already does.
 */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";

import {
  median,
  topModules,
  budgetLimitBytes,
  exceedsBudget,
  validateBudgetConfig,
  loadBudgetConfig,
  assessBudget,
  parseArgs,
} from "./budget.mjs";
import {
  buildEsbuildBundle,
  measureParseMs,
  measureImportMs,
  measureWranglerBytes,
  currentHead,
} from "./measure.mjs";
export {
  median,
  topModules,
  budgetLimitBytes,
  exceedsBudget,
  validateBudgetConfig,
  loadBudgetConfig,
  assessBudget,
  parseArgs,
  buildEsbuildBundle,
  measureParseMs,
  measureImportMs,
  measureWranglerBytes,
};
export const DEFAULT_OUT = "startup-measurement.json";
export const DEFAULT_CONFIG = "scripts/metrics/startup/measure-startup.config.json";
export const DEFAULT_RUNS = 5;
export const TOP_MODULES = 10;

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const STUB_PATH = join(
  REPO_ROOT,
  "scripts",
  "metrics",
  "startup",
  "measure-startup.cloudflare-stub.mjs",
);

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tests/measure_startup_6281.test.ts)
// ---------------------------------------------------------------------------

/** Median of a non-empty numeric sample. */
export async function runMeasurement(options) {
  const config = loadBudgetConfig(resolve(REPO_ROOT, options.config));
  const workDir = mkdtempSync(join(tmpdir(), "measure-startup-esbuild-"));
  try {
    const esbuildResult = await buildEsbuildBundle(workDir);
    const parseSamples = await measureParseMs(esbuildResult.outFile, options.runs);
    const importSamples = await measureImportMs(esbuildResult.outFile, options.runs);

    let wrangler = null;
    let budget = null;
    if (!options.esbuildOnly) {
      wrangler = await measureWranglerBytes();
      budget = assessBudget(wrangler.bytes, config);
    }

    const report = {
      commit: await currentHead(),
      measuredAt: new Date().toISOString(),
      wrangler,
      esbuild: {
        bytes: esbuildResult.bytes,
        modules: esbuildResult.modules,
        topModules: esbuildResult.top,
      },
      parseMs: { samples: parseSamples, median: median(parseSamples) },
      importMs: { samples: importSamples, median: median(importSamples) },
      budget,
      config: {
        baselineBytes: config.baselineBytes,
        baselineCommit: config.baselineCommit,
        maxGrowthPct: config.maxGrowthPct,
      },
    };
    return { report, over: budget?.over ?? false };
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

function printSummary(report, esbuildOnly) {
  console.log(`commit: ${report.commit ?? "unknown"}`);
  if (report.wrangler) {
    console.log(`wrangler bundle: ${report.wrangler.bytes} bytes (authoritative, deploy build)`);
  } else {
    console.log("wrangler bundle: skipped (--esbuild-only)");
  }
  console.log(`esbuild bundle: ${report.esbuild.bytes} bytes, ${report.esbuild.modules} modules`);
  console.log("largest modules:");
  for (const mod of report.esbuild.topModules) {
    console.log(`  ${mod.bytes.toString().padStart(9)}  ${mod.path}`);
  }
  console.log(
    `parse (node --check): median ${Math.round(report.parseMs.median)} ms ` +
      `(range ${Math.round(Math.min(...report.parseMs.samples))}–${Math.round(Math.max(...report.parseMs.samples))} ms, ${report.parseMs.samples.length} runs)`,
  );
  console.log(
    `import (cold, Node): median ${Math.round(report.importMs.median)} ms ` +
      `(range ${Math.round(Math.min(...report.importMs.samples))}–${Math.round(Math.max(...report.importMs.samples))} ms, ${report.importMs.samples.length} runs)`,
  );
  if (report.budget) {
    const b = report.budget;
    console.log(
      `budget: ${b.over ? "EXCEEDED" : "OK"} — ${b.bytes} bytes vs limit ${b.limitBytes} ` +
        `(baseline ${b.baselineBytes} + ${b.maxGrowthPct}%)` +
        (b.over ? `, over by ${b.overByBytes} bytes` : ""),
    );
  } else if (esbuildOnly) {
    console.log("budget: skipped (--esbuild-only; esbuild bytes are not the deploy bytes)");
  }
}

export async function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (err) {
    console.error(`error: ${err.message}`);
    console.error(
      "usage: node scripts/metrics/startup/measure-startup.mjs [--out <report.json>] [--config <config.json>] [--runs <n>] [--esbuild-only]",
    );
    process.exit(2);
  }

  let result;
  try {
    result = await runMeasurement(options);
  } catch (err) {
    console.error(`measurement failed: ${err.message}`);
    process.exit(2);
  }

  const outPath = resolve(process.cwd(), options.out);
  writeFileSync(outPath, JSON.stringify(result.report, null, 2) + "\n");
  printSummary(result.report, options.esbuildOnly);
  console.log(`report: ${outPath}`);

  if (result.over) {
    console.error(
      "BUDGET EXCEEDED: worker bundle bytes are over baseline + maxGrowthPct. " +
        "Split a heavy module out of the startup bundle (see program #6280) or record a new baseline with an owner decision.",
    );
    process.exit(1);
  }
  process.exit(0);
}

// Auto-run if executed as main script
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith("measure-startup.mjs") ||
    process.argv[1].endsWith("measure-startup.js"));

if (isMain) {
  main().catch((err) => {
    console.error("Fatal measurement error:", err);
    process.exit(2);
  });
}
