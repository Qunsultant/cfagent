import { defineConfig, devices } from "@playwright/test";
import { readFileSync } from "node:fs";

/**
 * Rendered-page tracking (issues #3837, #8168).
 *
 * Complete advisory baseline (owner 2026-12-31): missing fixture,
 * diff, unsigned session, runtime error or undispositioned action
 * is recorded in proof and does not fail CI/PRs; enforcement is
 * config ci.playwright.baseline.enforcement, flipped later.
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
  testIgnore:
    process.env.PLAYWRIGHT_BASELINE_MODE === cfg.baseline.session.dockerMode ? [] : [/journeys/],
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
    locale: cfg.baseline.deterministic.locale,
    timezoneId: cfg.baseline.deterministic.timezoneId,
    colorScheme: cfg.baseline.deterministic.colorScheme,
    reducedMotion: cfg.baseline.deterministic.reducedMotion,
    ...(process.env[cfg.baseline.browserExecutableEnv]
      ? {
          launchOptions: {
            executablePath: process.env[cfg.baseline.browserExecutableEnv],
          },
        }
      : {}),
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
// Docker journeys require a real signed-in session; generated baseline always runs.
