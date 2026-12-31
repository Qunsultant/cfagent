import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * Rendered-page tracking (issues #3837, #8168).
 *
 * Advisory, never blocking: geometry and screenshots are recorded and
 * diffed; the CI aggregator does not fail on this job, separate from
 * the blocking screener tests in Fast gates.
 *
 * Every parameter — workers, waits, timeouts, retries, fail-fast,
 * screenshot threshold, server mode/host/port — is externalized in
 * the one CI config home, config/ci/quality-gates.json `ci.playwright`.
 * No hardcoded waits/workers/timeouts here; no repository variables.
 *
 * Route universe is generated from the one catalogue/register named
 * in that config (scripts/ci/selection/playwright-route-universe.mjs): nightly
 * all configured routes, PR related routes + critical smoke.
 * Parallelism/sharding plus the config duration budget keep the
 * worst case inside the job timeout instead of cancelling at it.
 */
const cfg = JSON.parse(readFileSync("config/ci/quality-gates.json", "utf8")).ci.playwright;
const baseURL = `http://${cfg.server.host}:${cfg.server.port}`;

export default defineConfig({
  testDir: "../tests/supra/supraivv/playwright/specs",
  snapshotPathTemplate:
    "../tests/supra/supraivv/playwright/fixtures/{arg}{-projectName}{-platform}{ext}",
  outputDir: "../tests/supra/supraivv/playwright/proof/test-results",
  testIgnore: process.env.LIVE_PROOF_COOKIE ? [] : [/journeys/],
  timeout: cfg.timeoutsMs.test,
  expect: { timeout: cfg.timeoutsMs.expect },
  workers: cfg.workers,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: cfg.retries,
  // Fail-fast: a broken capture environment stops the run instead of
  // burning the whole duration budget route by route.
  maxFailures: cfg.durationBudget.maxFailures,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    // Server mode/command/host/port from config; bind IPv4 explicitly
    // (vite's default "localhost" can resolve to ::1 only).
    command: cfg.server.command
      .replace("{host}", cfg.server.host)
      .replace("{port}", String(cfg.server.port)),
    url: baseURL,
    reuseExistingServer: cfg.server.reuseExistingServerOutsideCi && !process.env.CI,
    timeout: cfg.timeoutsMs.webServer,
  },
  projects: [
    {
      name: cfg.projectName,
      use: { ...devices[cfg.device] },
    },
  ],
});
// Live-proof journeys run only with LIVE_PROOF_COOKIE (#8823).
