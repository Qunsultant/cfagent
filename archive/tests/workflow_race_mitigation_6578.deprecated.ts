// @deprecated superseded-by: tests/supra/supraops/component/workflow-race.generated.contract.small.i2.test.ts
// =====================================================================
// DEPRECATED — archived copy, never runs (#8758 slice 2 reconform).
// Superseded by the generated mirrored contract:
//   tests/supra/supraops/component/
//     workflow-race.generated.contract.small.i2.test.ts
// Titles and assertions preserved in the successor; watchdog
// assertions read scripts/ci/watchdog/ target modules. Retained
// path-mirrored for history only; do not edit, re-enable, or import.
// Manual census -1 per Policy Gate check (r) (#8643).
// =====================================================================

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

function workflow(name: string): string {
  return readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), "utf-8");
}

// #8758 slice 2: watchdog logic lives in scripts/ci/watchdog/ modules;
// YAML keeps triggers, permissions, concurrency, env wiring only.
function watchdogModule(name: string): string {
  return readFileSync(new URL(`../scripts/ci/watchdog/${name}`, import.meta.url), "utf-8");
}

describe("GitHub Actions race mitigation (#6578)", () => {
  it("serializes merge-queue mutations without cancelling an in-flight enrollment", () => {
    const content = workflow("auto-merge-trusted.yml");
    expect(content).toMatch(/group:\s*auto-merge-/m);
    expect(content).toMatch(/cancel-in-progress:\s*false/m);
  });

  it("keeps ready checks scoped per head and rechecks draft state before flipping", () => {
    const content = workflow("auto-ready-drafts.yml");
    expect(content).toContain(
      "group: auto-ready-${{ github.event.workflow_run.head_branch || 'sweep' }}",
    );
    expect(content).toMatch(/cancel-in-progress:\s*false/m);
    expect(content).toContain('if [ "$STILL_DRAFT" != "true" ]');
  });

  it("scopes Policy Gate cancellation to the subject instead of a workflow-wide lock", () => {
    const content = workflow("policy-gate.yml");
    expect(content).toMatch(/github\.event\.pull_request\.number/);
    expect(content).toMatch(/github\.event\.merge_group\.head_sha/);
  });

  it("serializes failure and security sweeps that create GitHub issues", () => {
    // #7712: both sweeps are watchdog targets now, serialized per target.
    const watchdog = workflow("watchdog.yml");
    expect(watchdog).toMatch(/group:\s*watchdog-workflow-failures/m);
    expect(watchdog).toMatch(/group:\s*watchdog-security-alerts/m);
    expect(watchdog).toMatch(/cancel-in-progress:\s*false/m);
  });

  it("paginates failure and security sweep results and deduplicates repeated sweeps", () => {
    const failure = watchdogModule("targets/run_failures.py");
    const secops = watchdogModule("targets/security.py");
    expect(watchdogModule("targets/common.py")).toContain("paginate");
    expect(failure).toContain("run_attempt");
    expect(failure).toContain("updated_at");
    expect(failure).toContain("ATTEMPT_RE");
    expect(secops).toContain("filed_markers");
  });

  it("deduplicates legacy Workflow Failure Watch issues as run attempt 1", () => {
    const failure = watchdogModule("targets/run_failures.py");
    expect(failure).toContain("Run attempt:");
    expect(failure).toContain("already_filed");
  });

  it("validates manual deletion-watchdog comparison ranges", () => {
    const deletion = workflow("watchdog.yml");
    const dispatch = deletion.split("  workflow_dispatch:")[1]?.split("permissions:")[0] ?? "";
    expect(dispatch).toContain("before:");
    expect(dispatch).toContain("required: false");
    expect(deletion).toContain("inputs.before");
    expect(deletion).toContain("github.event.before");
    const module = watchdogModule("targets/deletion.py");
    expect(module).toContain("refs/heads/main");
    expect(module).toContain("cat-file");
    expect(module).toContain("merge-base");
  });
  it("scopes deletion-watchdog coalescing to each commit, not every push", () => {
    const deletion = workflow("watchdog.yml");
    expect(deletion).toMatch(/group:\s*deletion-watchdog-\$\{\{\s*github\.sha\s*\}\}/);
    expect(deletion).toMatch(/cancel-in-progress:\s*false/);
    expect(watchdogModule("targets/deletion.py")).toContain("diff-filter=D");
  });

  it("uses exhaustive, fail-closed lookup before filing a deletion issue", () => {
    const deletion = watchdogModule("targets/deletion.py");
    expect(watchdogModule("targets/common.py")).toContain("--paginate");
    expect(deletion).toContain("issues?state=all&per_page=100");
    expect(deletion).toContain("deletion-watchdog-sha:");
    expect(deletion).toContain("skipping duplicate filing");
  });

  it("uses completion timestamps so long-running failures are not missed", () => {
    const failure = watchdogModule("targets/run_failures.py");
    expect(failure).toContain("updated_at");
    expect(failure).toContain("run_started_at");
  });
});
