// Startup measurement (#6281, #8758 slice 5): extracted from measure-startup.mjs.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { TOP_MODULES, topModules } from "./budget.mjs";
const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const STUB_PATH = join(
  REPO_ROOT,
  "scripts",
  "metrics",
  "startup",
  "measure-startup.cloudflare-stub.mjs",
);
export function runCommand(cmd, args, options = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(cmd, args, { ...options });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", rejectPromise);
    child.on("close", (code) => resolvePromise({ code: code ?? 1, stdout, stderr }));
  });
}

/**
 * Build the worker bundle with esbuild (deploy-equivalent flags, see header).
 * The cloudflare:* alias points at the measurement stub so the bundle
 * imports in plain Node for the import-CPU measurement.
 * @returns {Promise<{ bytes: number, modules: number, top: { path, bytes }[], outFile: string }>}
 */
export async function buildEsbuildBundle(outDir) {
  const outFile = join(outDir, "server.js");
  const result = await esbuild.build({
    entryPoints: [join(REPO_ROOT, "src", "server.ts")],
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    platform: "node",
    conditions: ["workerd", "worker", "browser"],
    mainFields: ["browser", "module", "main"],
    alias: {
      "cloudflare:workers": STUB_PATH,
      "cloudflare:email": STUB_PATH,
    },
    loader: {
      ".sql": "text",
    },
    metafile: true,
    outfile: outFile,
    logLevel: "warning",
  });
  const bytes = statSync(outFile).size;
  const inputs = result.metafile?.inputs ?? {};
  return {
    bytes,
    modules: Object.keys(inputs).length,
    top: topModules(result.metafile, TOP_MODULES),
    outFile,
  };
}

/**
 * Time `node --check` on a file, one fresh process per run.
 * @returns {Promise<number[]>} parse times in ms, one per run
 */
export async function measureParseMs(bundlePath, runs) {
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    const result = await runCommand(process.execPath, ["--check", bundlePath]);
    const ms = performance.now() - start;
    if (result.code !== 0) {
      throw new Error(`node --check failed on ${bundlePath}: ${result.stderr}`);
    }
    samples.push(ms);
  }
  return samples;
}

/**
 * Time importing a bundle in a fresh Node process per run (cold module cache).
 * Runs with `--import scripts/metrics/startup/measure-startup.import-setup.mjs`, which
 * defines globalThis.require: the bundle's ESM output contains esbuild's
 * `require` shim and some bundled CJS modules call `require("process")` at
 * module scope. Workerd defines `require` (nodejs_compat); plain Node ESM
 * does not. The runner prints a `MEASURE_IMPORT_MS:{...}` marker line on
 * success or a `MEASURE_IMPORT_ERROR:{...}` marker on failure; the last
 * such line is parsed, so any module-scope console output is ignored and
 * a failure never dumps the minified bundle source into the log.
 * @returns {Promise<number[]>} import times in ms, one per run
 */
export async function measureImportMs(bundlePath, runs) {
  const samples = [];
  const setupHref = pathToFileURL(
    join(REPO_ROOT, "scripts", "metrics", "startup", "measure-startup.import-setup.mjs"),
  ).href;
  const bundleHref = pathToFileURL(bundlePath).href;
  const code = [
    "try {",
    "  const t0 = performance.now();",
    `  await import(${JSON.stringify(bundleHref)});`,
    "  console.log('MEASURE_IMPORT_MS:' + JSON.stringify({ ms: performance.now() - t0 }));",
    "} catch (err) {",
    "  console.log('MEASURE_IMPORT_ERROR:' + JSON.stringify({ name: err?.name ?? 'Error', message: String(err?.message ?? err).slice(0, 500) }));",
    "  process.exitCode = 1;",
    "}",
  ].join("\n");
  for (let i = 0; i < runs; i++) {
    const result = await runCommand(process.execPath, [
      "--import",
      setupHref,
      "--input-type=module",
      "--eval",
      code,
    ]);
    const marker = result.stdout
      .split("\n")
      .filter((line) => line.startsWith("MEASURE_IMPORT_MS:"))
      .pop();
    if (result.code !== 0 || !marker) {
      const errorMarker = result.stdout
        .split("\n")
        .filter((line) => line.startsWith("MEASURE_IMPORT_ERROR:"))
        .pop();
      const detail = errorMarker
        ? errorMarker.slice("MEASURE_IMPORT_ERROR:".length)
        : result.stderr.trim().split("\n").slice(0, 3).join("\n");
      throw new Error(`bundle import failed on ${bundlePath}: ${detail}`);
    }
    samples.push(JSON.parse(marker.slice("MEASURE_IMPORT_MS:".length)).ms);
  }
  return samples;
}

/**
 * Run the deploy's own build (`wrangler deploy --dry-run`) and measure the
 * emitted bundle. Requires dist/ (run `npm run build` first).
 * @returns {Promise<{ bytes: number, bundle: string }>}
 */
export async function measureWranglerBytes() {
  if (!existsSync(join(REPO_ROOT, "dist"))) {
    throw new Error(
      "dist/ is missing — run `npm run build` first (wrangler dry-run needs the assets directory)",
    );
  }
  const outDir = mkdtempSync(join(tmpdir(), "measure-startup-wrangler-"));
  try {
    const result = await runCommand(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["wrangler", "deploy", "--dry-run", "--outdir", outDir],
      { cwd: REPO_ROOT, shell: process.platform === "win32" },
    );
    const bundlePath = join(outDir, "server.js");
    if (result.code !== 0 || !existsSync(bundlePath)) {
      const detail = (result.stdout + result.stderr).trim().split("\n").slice(-10).join("\n");
      throw new Error(`wrangler dry-run failed:\n${detail}`);
    }
    return { bytes: statSync(bundlePath).size, bundle: "server.js" };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** Best-effort current HEAD (short SHA), null when git is unavailable. */
export async function currentHead() {
  try {
    const result = await runCommand("git", ["rev-parse", "--short", "HEAD"], { cwd: REPO_ROOT });
    return result.code === 0 ? result.stdout.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Run the full measurement.
 * @param {{ out: string, esbuildOnly: boolean, runs: number, config: string }} options
 * @returns {Promise<{ report: object, over: boolean }>}
 */
