// superseded-by: tests/supra/supraops/component/adapter-s2.generated.contract.small.i2.test.ts
/**
 * Issue #1776 (#1717 Adapter S2) — DO-SQLite remainder.
 *
 * #7530 DO-exit: SqlLegacyChatStore and the legacy
 * cf_ai_chat_agent_messages lift are deleted — the transcript
 * lives in D1 (getActorSession) and pre-SDK DO rows are not
 * carried over (no data migration). There is no D1 equivalent
 * of the lift statements to pin; this suite now pins the
 * absence: orchestrator.ts carries zero inline sql.exec sites
 * and no legacy-lift store, and the DO adapter module is gone.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

describe("#1776 S2 — legacy chat lift retired (#7530)", () => {
  it("the DO legacy-chat adapter module is deleted", () => {
    expect(existsSync("src/data/doSqliteLegacyChatAdapter.ts")).toBe(false);
  });

  it("orchestrator.ts carries zero inline sql.exec sites (acceptance)", () => {
    const src = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    expect(src).not.toMatch(/\.exec\(/);
    expect(src).not.toContain("SqlLegacyChatStore");
    expect(src).not.toContain("liftLegacyChatMessages");
    expect(src).toContain("no legacy cf_ai_chat_agent_messages lift");
  });
});
