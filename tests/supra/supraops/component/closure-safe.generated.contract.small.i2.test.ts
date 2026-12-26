import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
describe("Safe closure workflow Anti-Work-Loss Guardrail (scripts/ci/verify_pr_closure.py)", () => {
  const scriptPath = path.resolve(__dirname, "../../../../scripts/ci/verify_pr_closure.py");
  let tempRepoDir: string;

  function runGit(args: string[]) {
    return execFileSync("git", args, { cwd: tempRepoDir, encoding: "utf-8" }).trim();
  }

  beforeAll(() => {
    tempRepoDir = fs.mkdtempSync(path.join(os.tmpdir(), "cfagent-closure-test-"));
    runGit(["init", "-b", "main"]);
    runGit(["config", "user.email", "test@example.com"]);
    runGit(["config", "user.name", "Test Runner"]);

    // Initial commit on main
    fs.mkdirSync(path.join(tempRepoDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(tempRepoDir, "src", "index.ts"), "export const base = 1;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "initial commit"]);

    // 1. Branch whose changes are fully absorbed into main
    runGit(["checkout", "-b", "absorbed-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "absorbed.ts"), "export const absorbed = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "add absorbed feature"]);
    runGit(["checkout", "main"]);
    runGit(["merge", "--no-ff", "absorbed-feature", "-m", "merge absorbed-feature"]);

    // 2. Branch with unmerged changes
    runGit(["checkout", "-b", "unmerged-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unmerged.ts"), "export const unmerged = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "add unmerged feature"]);

    // 3. Branch with changelog-only changes
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "changelog-only-feature"]);
    fs.mkdirSync(path.join(tempRepoDir, "changelog.d"), { recursive: true });
    fs.writeFileSync(
      path.join(tempRepoDir, "changelog.d", "1234-feature.md"),
      "### Added\n- Feature\n"
    );
    runGit(["add", "."]);
    runGit(["commit", "-m", "add changelog fragment"]);

    // 4. Superseded branch whose issue landed via a re-cut commit on main
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "feat/9999-superseded-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(9999): work on superseded r1"]);

    // 4a. Superseded branch with a BARE leading issue number in the subject
    // (push-files convention, e.g. "3515 S3 batch 6: ...") and no number in
    // the branch name — a SHA invocation must extract it from the subject.
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "bare-subject-superseded-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "9999 S3 batch 6: work on superseded r1"]);

    // 4b. Superseded branch whose number lives ONLY in the branch name
    // (subject carries no number) — a SHA invocation must be given the head
    // ref via --head-ref to see it.
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "issue-9999-name-only-r1"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "superseded_feature.ts"), "export const code = 9999;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "work on superseded r1 without a number in the subject"]);

    // Advance main with an unrelated commit
    runGit(["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unrelated.ts"), "export const unrelated = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "chore: unrelated commit on main"]);

    // Land issue 9999 on main via re-cut (simulating squash / MQ landing) with evolved content
    fs.writeFileSync(
      path.join(tempRepoDir, "src", "superseded_feature.ts"),
      "export const code = 9999;\nexport const evolved = true;\n"
    );
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(9999): superseded feature landed via r2 with additions"]);

    // 5. Superseded branch with a lost file that was not in the landed commit
    runGit(["checkout", "-b", "feat/8888-with-lost-file"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "lost.ts"), "export const lost = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(8888): work with lost file"]);
    runGit(["checkout", "main"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "other8888.ts"), "export const other = 8888;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "feat(8888): issue 8888 landed without lost.ts"]);

    // 6. SHA-invoked supersede whose issue did NOT land on main
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "unlanded-bare-subject"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "unlanded7777.ts"), "export const unlanded = 7777;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "7777 S3 batch 6: unlanded work"]);

    // 7. Date-like subject must not yield a phantom issue number
    runGit(["checkout", "main"]);
    runGit(["checkout", "-b", "dated-subject-feature"]);
    fs.writeFileSync(path.join(tempRepoDir, "src", "dated.ts"), "export const dated = true;\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "2026-11-18 migrate dated feature"]);

    runGit(["checkout", "main"]);
  });

  afterAll(() => {
    try {
      fs.rmSync(tempRepoDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure on Windows locks
    }
  });

  it("passes when comparing main against main (zero unmerged changes) (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [scriptPath, "main", "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
    expect(parsed.changed_files).toEqual([]);
    expect(parsed.message).toContain("Zero unmerged functional differences");
  });

  it("passes when comparing a branch that was fully merged into main (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [scriptPath, "absorbed-feature", "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
  });

  it("fails when evaluating a branch with unmerged functional changes (safe closure)", () => {
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, "unmerged-feature", "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/unmerged.ts");
    expect(parsed.message).toContain("Work-loss prevention rule");
    expect(parsed.message).toContain("Refusing closure");
  });

  it("permits emergency override when --allow-override flag is passed (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "unmerged-feature",
        "--base",
        "main",
        "--allow-override",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.message).toContain("Work-loss prevention rule");
  });

  it("filters changelog fragments when --ignore-changelog is specified (safe closure)", () => {
    const stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "changelog-only-feature",
        "--base",
        "main",
        "--ignore-changelog",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
    );
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(true);
    expect(parsed.changed_files_count).toBe(0);
  });

  it("fails when evaluating a superseded branch whose issue landed but modified files differ (safe closure)", () => {
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [
        scriptPath,
        "feat/9999-superseded-r1",
        "--base",
        "main",
        "--json",
      ],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a superseded branch that has unique added files not absorbed into main (safe closure)", () => {
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [
          scriptPath,
          "feat/8888-with-lost-file",
          "--base",
          "main",
          "--json",
        ],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/lost.ts");
  });

  it("fails when evaluating a superseded branch BY ITS HEAD SHA with modified files (safe closure)", () => {
    const sha = runGit(["rev-parse", "bare-subject-superseded-r1"]);
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [scriptPath, sha, "--base", "main", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a superseded branch BY ITS HEAD SHA with --head-ref and modified files (safe closure)", () => {
    const sha = runGit(["rev-parse", "issue-9999-name-only-r1"]);

    // Without --head-ref the number is invisible: still unsafe (the known
    // limitation of a bare SHA invocation).
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }
    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    expect(JSON.parse(error.stdout).safe_to_close).toBe(false);

    // With --head-ref the branch name is in the extraction text: safe.
    let stdout = ""; try { stdout = execFileSync(
      "python3",
      [scriptPath, sha, "--base", "main", "--head-ref", "issue-9999-name-only-r1", "--json"],
      { cwd: tempRepoDir, encoding: "utf-8" }
      ); } catch (e:any) { stdout = e.stdout?.toString() ?? ""; }
    const parsed = JSON.parse(stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBeGreaterThan(0);
    expect(parsed.message).toContain("unmerged file");
    expect(parsed.message).toContain("unmerged file");
  });

  it("fails when evaluating a SHA-invoked supersede whose issue did not land on main (safe closure)", () => {
    const sha = runGit(["rev-parse", "unlanded-bare-subject"]);
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/unlanded7777.ts");
  });

  it("fails when evaluating a branch with a date-like subject and otherwise-unmerged content (no phantom issue) (safe closure)", () => {
    const sha = runGit(["rev-parse", "dated-subject-feature"]);
    let error: any = null;
    try {
      execFileSync(
        "python3",
        [scriptPath, sha, "--base", "main", "--json"],
        { cwd: tempRepoDir, encoding: "utf-8" }
      );
    } catch (e) {
      error = e;
    }

    expect(error).not.toBeNull();
    expect(error.status).toBe(1);
    const parsed = JSON.parse(error.stdout);
    expect(parsed.safe_to_close).toBe(false);
    expect(parsed.changed_files_count).toBe(1);
    expect(parsed.changed_files[0].path).toBe("src/dated.ts");
  });
});

import { readTenantBrokerSelection } from "../../../../src/services/providerConnections";
import { handleBrokerGateRoutes } from "../../../../src/server/routes/handlers/brokerGate";

/**
 * Issue #3460 slice 3 — gates fail-closed.
 *
 * 1. The broker gate: a store failure now returns a named 503 instead
 *    of failing open to E*TRADE. Unconfigured is refused with 409
 *    NO_BROKER_CONFIGURED (S5/N3 #4431 — the pass-through retired
 *    here; the #3460 S-slice menu S0–S12 is the boundary for the
 *    wider programme); a non-E*TRADE broker still gets the 409.
 * 2. The manual screen entry (`resolveEngineClient`) reads the broker
 *    through the same presence-aware seam — its refusal test lives in
 *    tests/fail_closed_fallbacks_3460.test.ts, updated in this slice.
 */

const adapter = { current: null as any };

vi.mock("../../../../src/data/createCommercialPorts", () => ({
  createCommercialAdapter: () => adapter.current,
}));

function gateRequest(path: string): [Request, URL, string] {
  const url = new URL(`https://example.com${path}`);
  return [new Request(url.toString()), url, path];
}

describe("readTenantBrokerSelection — the presence-aware broker read", () => {
  it("reports store_unavailable when no commercial store is bound", async () => {
    const read = await readTenantBrokerSelection({}, null);
    expect(read.status).toBe("store_unavailable");
  });

  it("reports store_unavailable when the store read throws", async () => {
    const throwing = {
      getTenantBrokerSelection: async () => {
        throw new Error("D1 down");
      },
    };
    const read = await readTenantBrokerSelection({}, throwing as never);
    expect(read.status).toBe("store_unavailable");
  });

  it("reports unconfigured when the tenant has no stored selection", async () => {
    const empty = { getTenantBrokerSelection: async () => null };
    const read = await readTenantBrokerSelection({}, empty as never);
    expect(read.status).toBe("unconfigured");
  });

  it("reports unconfigured when the stored id is not a registered broker", async () => {
    const bogus = { getTenantBrokerSelection: async () => "bogus-broker" };
    const read = await readTenantBrokerSelection({}, bogus as never);
    expect(read.status).toBe("unconfigured");
  });

  it("returns the stored broker when one is configured", async () => {
    const stored = { getTenantBrokerSelection: async () => "alpaca" };
    const read = await readTenantBrokerSelection({}, stored as never);
    expect(read).toEqual({ status: "ok", brokerId: "alpaca" });
  });
});

describe("handleBrokerGateRoutes — store failure is a named 503", () => {
  it("returns 503 when no tenant store is bound", async () => {
    adapter.current = null;
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(503);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_STORE_UNAVAILABLE");
  });

  it("returns 503 when the store read throws", async () => {
    adapter.current = {
      getTenantBrokerSelection: async () => {
        throw new Error("D1 down");
      },
    };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(503);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_STORE_UNAVAILABLE");
  });

  it("refuses an unconfigured tenant with 409 NO_BROKER_CONFIGURED (#4431)", async () => {
    adapter.current = { getTenantBrokerSelection: async () => null };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(409);
    const body = await response!.json();
    expect(body.code).toBe("NO_BROKER_CONFIGURED");
  });

  it("still returns 409 for a configured non-E*TRADE broker", async () => {
    adapter.current = { getTenantBrokerSelection: async () => "alpaca" };
    const [request, url, path] = gateRequest("/etrade/quotes");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).not.toBeNull();
    expect(response!.status).toBe(409);
    const body = await response!.json();
    expect(body.code).toBe("FAILURE_BROKER_UNAVAILABLE");
  });

  it("ignores non-gated paths", async () => {
    adapter.current = null;
    const [request, url, path] = gateRequest("/broker/options/screen");
    const response = await handleBrokerGateRoutes(undefined, undefined, {
      env: {} as never,
    }, request, url, path, "s1");
    expect(response).toBeNull();
  });
});
