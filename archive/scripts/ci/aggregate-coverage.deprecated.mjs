// @deprecated superseded-by: scripts/ci/reporting/coverage.mjs (#8758 slice 3)
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function mergeCoverageReports(reports) {
  const files = new Map();
  for (const report of reports) {
    for (const [filePath, coverage] of Object.entries(report)) {
      let merged = files.get(filePath);
      if (!merged) {
        merged = { s: new Map(), f: new Map(), b: new Map() };
        files.set(filePath, merged);
      }

      for (const [id, count] of Object.entries(coverage.s ?? {})) {
        merged.s.set(id, (merged.s.get(id) ?? 0) + count);
      }
      for (const [id, count] of Object.entries(coverage.f ?? {})) {
        merged.f.set(id, (merged.f.get(id) ?? 0) + count);
      }
      for (const [id, counts] of Object.entries(coverage.b ?? {})) {
        const aggregate = merged.b.get(id) ?? [];
        for (let index = 0; index < counts.length; index += 1) {
          aggregate[index] = (aggregate[index] ?? 0) + counts[index];
        }
        merged.b.set(id, aggregate);
      }
    }
  }
  return files;
}

export function summarizeCoverage(files) {
  const totals = {
    statements: { covered: 0, total: 0 },
    functions: { covered: 0, total: 0 },
    branches: { covered: 0, total: 0 },
  };
  for (const file of files.values()) {
    for (const [key, values] of Object.entries({ statements: file.s, functions: file.f, branches: file.b })) {
      const counters = [...values.values()].flat();
      totals[key].total += counters.length;
      totals[key].covered += counters.filter((count) => count > 0).length;
    }
  }
  return Object.fromEntries(
    Object.entries(totals).map(([name, value]) => [
      name,
      {
        ...value,
        pct: value.total === 0 ? 100 : (value.covered / value.total) * 100,
      },
    ]),
  );
}

export function evaluateCoverageThresholds(actual, currentConfig, baseConfig = {}) {
  const errors = [];
  const threshold = currentConfig.minimumStatementCoveragePercent;
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    errors.push("minimumStatementCoveragePercent must be a number from 0 to 100");
    return errors;
  }

  const baseThreshold = baseConfig.minimumStatementCoveragePercent;
  if (baseThreshold !== undefined && threshold < baseThreshold) {
    errors.push(
      `Coverage threshold cannot decrease from ${baseThreshold}% to ${threshold}%`,
    );
  }
  if (actual.statements.pct < threshold) {
    errors.push(
      `Statement coverage ${actual.statements.pct.toFixed(2)}% is below the ${threshold}% minimum`,
    );
  }
  return errors;
}

async function findCoverageFiles(directory) {
  const matches = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) matches.push(...await findCoverageFiles(path));
    else if (entry.name === "coverage-final.json") matches.push(path);
  }
  return matches;
}

async function main() {
  const [coverageDirectory, currentConfigPath, baseConfigPath] = process.argv.slice(2);
  if (!coverageDirectory || !currentConfigPath || !baseConfigPath) {
    console.error(
      "Usage: node aggregate-coverage.mjs <coverage-directory> <current-config> <base-config>",
    );
    process.exitCode = 2;
    return;
  }

  try {
    const coveragePaths = await findCoverageFiles(coverageDirectory);
    if (coveragePaths.length === 0) throw new Error("No shard coverage-final.json reports were downloaded");
    const reports = await Promise.all(
      coveragePaths.map(async (path) => JSON.parse(await readFile(path, "utf8"))),
    );
    const currentConfig = JSON.parse(await readFile(currentConfigPath, "utf8"));
    const baseConfig = JSON.parse(await readFile(baseConfigPath, "utf8"));
    if (!Number.isInteger(currentConfig.coverageShardCount) || currentConfig.coverageShardCount < 1) {
      throw new Error("coverageShardCount must be a positive integer");
    }
    if (coveragePaths.length !== currentConfig.coverageShardCount) {
      throw new Error(
        `Expected ${currentConfig.coverageShardCount} shard reports, found ${coveragePaths.length}`,
      );
    }
    const summary = summarizeCoverage(mergeCoverageReports(reports));
    const errors = evaluateCoverageThresholds(summary, currentConfig, baseConfig);
    await writeFile("coverage-summary.json", `${JSON.stringify(summary, null, 2)}\n`);

    const lines = [
      "## Aggregated test coverage",
      "",
      `- Statements: ${summary.statements.covered}/${summary.statements.total} (${summary.statements.pct.toFixed(2)}%)`,
      `- Functions: ${summary.functions.covered}/${summary.functions.total} (${summary.functions.pct.toFixed(2)}%)`,
      `- Branches: ${summary.branches.covered}/${summary.branches.total} (${summary.branches.pct.toFixed(2)}%)`,
      "",
    ];
    if (process.env.GITHUB_STEP_SUMMARY) {
      await writeFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"), { flag: "a" });
    }
    console.log(lines.join("\n"));
    if (errors.length > 0) throw new Error(errors.join("\n"));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
