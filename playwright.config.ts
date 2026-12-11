import { defineConfig, devices } from "@playwright/test";

/**
 * Rendered-page tracking (issue #3837).
 *
 * Tracked, never blocking (Ceos, 2026-12-11): geometry and screenshots
 * are recorded every PR and diffed against the previous view; an
 * intentional UI change is reported, not merge-blocking. The CI job
 * runs outside the merge-blocking aggregator.
 *
 * Runs the app's real dev server and measures real rendered geometry in
 * Chromium — the check jsdom cannot do (jsdom has no layout engine, so
 * a 0px card-text gap sailed through a green jsdom suite in S1, #7520).
 * One browser only: baselines must be deterministic across machines,
 * and Chromium is the engine the team verifies against.
 *
 * Local: `npm run test:e2e` (reuses a running dev server when present).
 * CI: the `playwright-gate` job in .github/workflows/ci.yml — the
 * workflow change is staged in #3837 for the web-UI copy (the GitHub
 * App cannot write .github/workflows/*).
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: {
    // Cold vite compile per route can take a while on the first hit.
    timeout: 30_000,
  },
  // One worker: the tracking summary is one file per run
  // (test-results/tracking-summary.json), written in afterAll.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    // Bind IPv4 explicitly: vite's default host ("localhost") resolves
    // to ::1 on this machine and 127.0.0.1 connections then fail.
    command: "npm run dev -- --host 127.0.0.1 --port 5173",
    url: "http://127.0.0.1:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
