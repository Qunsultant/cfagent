import { describe, expect, it } from "vitest";
import { getActiveLearningsD1, recordLearningD1 } from "../src/services/learningsD1";

function fakeDb() {
  const rows: any[] = [];
  return {
    rows,
    prepare(sql: string) {
      let args: any[] = [];
      const stmt: any = {
        bind(...a: any[]) { args = a; return stmt; },
        async run() {
          if (sql.startsWith("INSERT")) rows.push({ id: args[0], domain: args[1], observation: args[2], evidence_refs: args[3], confidence: args[4], source: args[5], created_at: args[6], superseded_by: null });
          return { success: true };
        },
        async all() { return { results: rows.filter((r) => !args[0] || r.domain === args[0]) }; },
      };
      return stmt;
    },
  } as any;
}

describe("learnings D1 consumer (#7530)", () => {
  it("records and reads back through D1, no DO adapter", async () => {
    const db = fakeDb();
    const id = await recordLearningD1(db, { domain: "screener", observation: "obs", source: "human" });
    expect(id).toMatch(/^learn_/);
    const active = await getActiveLearningsD1(db, "screener");
    expect(active).toHaveLength(1);
    expect(active[0].observation).toBe("obs");
  });
  it("fails closed without AGENT_DB", async () => {
    await expect(getActiveLearningsD1(undefined)).rejects.toMatchObject({ code: "FAILURE_COMMERCIAL_STORE_UNAVAILABLE" });
  });
});
