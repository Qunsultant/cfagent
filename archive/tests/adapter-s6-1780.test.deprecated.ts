/* superseded-by: tests/do_exit_batch_8470.test.ts
   Harvested: approval-transport retirement assertions consolidated verbatim into the #8470 DO-exit batch suite; Residue: none — manualTest census shrink 2555->2554 (#8116). */
/** #1780 port retired #8470: approval transport is the one workflowInstanceSeam over TRADE_WORKFLOW binding. */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
describe("ApprovalWorkflow port retired (#8470)", () => {
  it("port+adapter archived path-mirrored, zero src copies", () => {
    for (const f of ["approvalWorkflowPorts", "cloudflareApprovalWorkflow"]) {
      expect(fs.existsSync(path.join(__dirname, `../src/services/${f}.ts`))).toBe(false);
      expect(
        fs.existsSync(path.join(__dirname, `../archive/src/services/${f}.deprecated.ts`)),
      ).toBe(true);
    }
  });
  it("trading executor routes start/decide through workflowInstanceSeam, not SDK doors", () => {
    const source = fs.readFileSync(path.join(__dirname, "../src/agents/trading-agent.ts"), "utf8");
    expect(source).not.toMatch(/runWorkflow|sendWorkflowEvent|approvalWorkflow\(\)/);
    expect(source).toContain("startManagedWorkflowInstance");
    expect(source).toContain("sendManagedWorkflowEvent");
  });
});
