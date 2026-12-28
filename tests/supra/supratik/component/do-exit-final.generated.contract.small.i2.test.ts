/**
 * Generated mirrored contract (#8485): cases generated from
 * wrangler.jsonc deleted_classes — the SupraTik Worker runtime
 * dereferences no retired DO binding. The ledger-sweep leg
 * (#7895) is covered the same way: cases derive from the same
 * deleted_classes definition over core/ledgerSweep.ts, which now
 * runs the bounded D1 recovery sweep directly instead of calling
 * the ResearchExecutor sweep/prune legs.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { RESEARCH_TASK_HEARTBEAT_MS } from "../../../../src/supra/supravia/adapters/orchestratorWorkerHost";
import { SCHEDULER_CENSUS } from "../../../../src/supra/supratik/core/schedulerCensus";

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const deleted = [...wrangler.matchAll(/"deleted_classes":\s*\[([^\]]*)\]/g)].flatMap((m) =>
  [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]),
);
const research = readFileSync("src/supra/supratik/doors/research.ts", "utf8");
const ledgerSweep = readFileSync("src/supra/supratik/core/ledgerSweep.ts", "utf8");

describe("SupraTik zero-DO (#8485)", () => {
  it.each(deleted.map((c) => [c] as const))("research door dereferences no %s binding", (cls) => {
    expect(research).not.toContain(`env.${cls.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase()}`);
  });
  it.each(deleted.map((c) => [c] as const))(
    "ledger sweep dereferences no %s binding (#7895)",
    (cls) => {
      expect(ledgerSweep).not.toContain(
        `env.${cls.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase()}`,
      );
    },
  );
  it("ledger sweep runs the bounded D1 recovery sweep, no executor sweep legs (#7895)", () => {
    expect(ledgerSweep).toContain("runResearchTaskRecoverySweep(");
    expect(ledgerSweep).toContain("createResearchTaskLedgerFromD1(");
    expect(ledgerSweep).not.toContain("researchExecutorForLogin");
    expect(ledgerSweep).not.toContain("sweepStaleResearchTasks");
    expect(ledgerSweep).not.toContain("pruneExpiredResearchTasks");
  });
  it("research heartbeat constant is served by the Worker host", () => {
    expect(RESEARCH_TASK_HEARTBEAT_MS).toBeGreaterThan(0);
    expect(research).toContain("orchestratorWorkerHost");
  });
});

describe("scheduler census payment submission home (#8988)", () => {
  it("registers payment submission at its SupraFlo home", () => {
    expect(
      SCHEDULER_CENSUS.some(
        (entry) => entry.file === "src/supra/supraflo/adapters/paymentWorkflowSubmission.ts",
      ),
    ).toBe(true);
    expect(
      SCHEDULER_CENSUS.some((entry) => entry.file === "src/services/paymentWorkflowSubmission.ts"),
    ).toBe(false);
  });
});
