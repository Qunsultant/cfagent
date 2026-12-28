// @deprecated superseded-by: scripts/ci/reporting/vitest-summary.mjs (#8758 slice 3)
import { appendFile, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function safeMarkdown(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .trim();
}

function escapeHtml(value) {
  return safeMarkdown(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function truncate(value, limit) {
  const text = safeMarkdown(value);
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export function formatVitestSummary(report, title, { maxFailures, maxMessageLength }) {
  if (!Number.isInteger(maxFailures) || maxFailures < 1 ||
      !Number.isInteger(maxMessageLength) || maxMessageLength < 1) {
    throw new TypeError("Vitest failure summary limits must be positive integers");
  }
  if (!report || typeof report !== "object") {
    return `## ${title}\n\nNo Vitest JSON report was generated. See the shard log for startup or runner errors.\n`;
  }

  const testResults = Array.isArray(report.testResults) ? report.testResults : [];
  const failures = [];

  for (const suite of testResults) {
    const suiteName = suite.name || "Unknown test file";
    const assertions = Array.isArray(suite.assertionResults) ? suite.assertionResults : [];
    for (const assertion of assertions) {
      if (assertion.status !== "failed") continue;
      failures.push({
        name: assertion.fullName || [suiteName, assertion.title].filter(Boolean).join(" — "),
        message: (assertion.failureMessages ?? []).join("\n"),
      });
    }

    if (suite.status === "failed" && !assertions.some((assertion) => assertion.status === "failed")) {
      failures.push({
        name: suiteName,
        message: suite.message || "The test file failed before individual test results were reported.",
      });
    }
  }

  const failedCount = Number.isFinite(report.numFailedTests)
    ? report.numFailedTests
    : failures.length;
  const passedCount = Number.isFinite(report.numPassedTests) ? report.numPassedTests : 0;
  const lines = [
    `## ${title}`,
    "",
    `Result: **${report.success === false || failedCount > 0 ? "failed" : "passed"}** — ${passedCount} passed, ${failedCount} failed.`,
    "",
  ];

  if (failures.length === 0 && failedCount > 0) {
    lines.push("Vitest reported failures without individual assertion details; inspect the shard log and attached JSON report.", "");
  }

  for (const failure of failures.slice(0, maxFailures)) {
    lines.push(`- **Failure:** <code>${escapeHtml(truncate(failure.name, maxMessageLength))}</code>`);
    if (failure.message) {
      lines.push(`  - **Detail:** <code>${escapeHtml(truncate(failure.message, maxMessageLength).replace(/\s+/g, " "))}</code>`);
    }
  }
  if (failures.length > maxFailures) {
    lines.push("", `Showing ${maxFailures} of ${failures.length} failed tests; see the attached JSON report for the full list.`);
  }

  return `${lines.join("\n")}\n`;
}

async function main() {
  const inputPath = process.env.VITEST_REPORT_PATH || process.argv[2] || "vitest-results.json";
  const title = process.env.VITEST_REPORT_TITLE || "Vitest results";
  const config = JSON.parse(await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "config/quality-gates.json"), "utf8"));
  const summaryOptions = {
    maxFailures: config.vitestFailureSummaryMaxTests,
    maxMessageLength: config.vitestFailureSummaryMaxMessageChars,
  };
  let report;

  try {
    report = JSON.parse(await readFile(inputPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.error(`Could not read Vitest report "${inputPath}": ${error.message}`);
      process.exitCode = 2;
      return;
    }
  }

  const summary = formatVitestSummary(report, title, summaryOptions);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    await appendFile(summaryPath, summary);
  } else {
    process.stdout.write(summary);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
