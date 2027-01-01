/**
 * #7579 slice 5 — agent/service-resident delivery remainder pin:
 * every moved module lives in its capability home, old homes are
 * archived path-mirrored, and no src/tests/scripts file imports an
 * old path. Consumers use @supra/pub, @supra/pub/delivery, or
 * @supra/doc only.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MOVES: Record<string, string> = {
  "src/services/deliveryIdentity.ts": "src/supra/suprapub/core/deliveryIdentity.ts",
  "src/services/researchPublication.ts": "src/supra/suprapub/core/researchPublication.ts",
  "src/services/screenerDeliveryConfig.ts": "src/supra/suprapub/core/screenerDeliveryConfig.ts",
  "src/services/tenantChannelGate.ts": "src/supra/suprapub/core/tenantChannelGate.ts",
  "src/services/screenerFollowups.ts": "src/supra/suprapub/core/screenerFollowups.ts",
  "src/services/optionsRunAlertFormat.ts": "src/supra/suprapub/core/optionsRunAlertFormat.ts",
  "src/agents/social/approvals.ts": "src/supra/suprapub/core/socialApprovals.ts",
  "src/agents/social/briefStore.ts": "src/supra/suprapub/ports/socialBriefStore.ts",
  "src/agents/social/interactions.ts": "src/supra/suprapub/doors/socialInteractions.ts",
  "src/agents/orchestrator/goalScreenDispatch.ts": "src/supra/suprapub/doors/goalScreenDispatch.ts",
  "src/agents/orchestrator/researchPublish.ts": "src/supra/suprares/adapters/researchPublish.ts",
  "src/agents/orchestrator/reportDispatch.ts": "src/supra/suprapub/adapters/reportDispatch.ts",
  "src/services/deliverJobs.ts": "src/supra/suprapub/adapters/deliverJobs.ts",
  "src/services/deliverPipelineJobs.ts": "src/supra/suprapub/adapters/deliverPipelineJobs.ts",
  "src/services/researchDelivery.ts": "src/supra/suprapub/adapters/researchDelivery.ts",
  "src/services/screenerFollowupDelivery.ts":
    "src/supra/suprapub/adapters/screenerFollowupDelivery.ts",
  "src/services/screeningDelivery.ts": "src/supra/suprapub/adapters/screeningDelivery.ts",
  "src/services/workflowScreenDelivery.ts": "src/supra/suprapub/adapters/workflowScreenDelivery.ts",
  "src/services/orderExecutionNotifier.ts": "src/supra/suprapub/adapters/orderExecutionNotifier.ts",
  "src/events/screenerPublishers.ts": "src/supra/suprapub/adapters/screenerPublishers.ts",
  "src/services/channelRecipientVerification.ts":
    "src/supra/suprapub/adapters/channelRecipientVerification.ts",
  "src/services/followupChainServices.ts": "src/supra/suprapub/adapters/followupChainServices.ts",
  "src/workflows/sagaOutcomeNotice.ts":
    "src/supra/suprapub/adapters/sagaOutcomeNotice.ts",
  "src/agents/social/approvalActions.ts": "src/supra/suprapub/adapters/socialApprovalActions.ts",
  "src/agents/social/ledger.ts": "src/supra/suprapub/adapters/socialLedger.ts",
  "src/agents/social/goalExecutor.ts": "src/supra/suprapub/adapters/socialGoalExecutor.ts",
  "src/agents/social/pipeline.ts": "src/supra/suprapub/adapters/socialPipeline.ts",
  "src/agents/socialAgent.ts": "src/supra/suprapub/adapters/socialAgent.ts",
  "src/services/documentPublish.ts": "src/supra/supradoc/adapters/documentPublish.ts",
  "src/services/discoveryReportPublish.ts": "src/supra/supradoc/adapters/discoveryReportPublish.ts",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("suprapub remainder (#7579 slice 5)", () => {
  it("moved modules exist in capability homes; old homes archived", () => {
    // #7884: the claims door itself is retired (D1 suppressor in
    // core/suppressor.ts); both homes archived, zero callers.
    expect(existsSync("src/supra/suprapub/doors/deliveryClaimsDoor.ts")).toBe(false);
    expect(existsSync("archive/src/supra/suprapub/doors/deliveryClaimsDoor.deprecated.ts")).toBe(true);
    expect(existsSync("src/supra/suprapub/core/suppressor.ts")).toBe(true);
    for (const [oldPath, newPath] of Object.entries(MOVES)) {
      expect(existsSync(newPath), newPath).toBe(true);
      expect(existsSync(oldPath), oldPath).toBe(false);
      const archived = `archive/${oldPath.replace(/\.ts$/, ".deprecated.ts")}`;
      expect(existsSync(archived), archived).toBe(true);
      expect(readFileSync(archived, "utf8")).toContain(
        `Superseded by ${newPath}`,
      );
    }
  });

  it("no file imports an old delivery path", () => {
    const oldBases = Object.keys(MOVES).map((p) =>
      p.replace(/^src\//, "").replace(/\.ts$/, ""),
    );
    const offenders: string[] = [];
    for (const dir of ["src", "tests", "scripts"]) {
      for (const file of walk(dir)) {
        if (file.endsWith("suprapub_remainder_7579.test.ts")) continue;
        const text = readFileSync(file, "utf8");
        for (const m of text.matchAll(
          /(?:from\s+|import\(\s*|vi\.mock\(\s*)"([^"]+)"/g,
        )) {
          const spec = m[1];
          if (!spec.startsWith(".")) continue;
          const resolved = join(file, "..", spec).replace(/\\/g, "/");
          if (oldBases.some((b) => resolved === `src/${b}` || resolved.endsWith(`/${b}`) && resolved.startsWith("src/"))) {
            offenders.push(`${file} -> ${spec}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("delivery entry is the one remainder surface", () => {
    const entry = readFileSync("src/supra/suprapub/doors/deliveryEntry.ts", "utf8");
    expect(entry).toContain("@supra/pub/delivery");
    const tsconfig = readFileSync("tsconfig.json", "utf8");
    expect(tsconfig).toContain('"@supra/pub/delivery"');
  });
});
