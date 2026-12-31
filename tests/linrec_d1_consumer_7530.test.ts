/** #7530 DO-exit SupraLin/SupraRec: D1 roots + id-resolve consumer. */
import { describe, expect, it } from "vitest";
import { createD1RunRegistryPorts } from "../src/data/createRunRegistryPorts";
import { createD1ScreenRunLockPort   } from "@supra/res/data/ports/createScreenRunLockPorts";
import { createD1AdaptationAuditPort   } from "@supra/res/data/ports/createStrategyClusterPorts";
import { createD1UsageEventPort } from "../src/data/createUsageEventMirrorPorts";
import { handleIdResolveRoutes } from "../src/server/routes/handlers/idResolve";

function fakeD1(rows: unknown[] = []) {
  const calls: string[] = [];
  const db = {
    prepare(sql: string) {
      calls.push(sql);
      const stmt = {
        bind: () => stmt,
        all: async () => ({ results: rows }),
        run: async () => ({ meta: { changes: 1 } }),
      };
      return stmt;
    },
  };
  return { db: db as never, calls };
}

describe("7530 lin/rec D1 composition roots", () => {
  it("constructs all four D1 stores over AGENT_DB", () => {
    const { db } = fakeD1();
    const rr = createD1RunRegistryPorts(db);
    expect(rr.record).toBe(rr.resolve);
    expect(typeof rr.resolve.resolveId).toBe("function");
    expect(typeof createD1ScreenRunLockPort(db).acquire).toBe("function");
    expect(typeof createD1AdaptationAuditPort(db).list).toBe("function");
    expect(typeof createD1UsageEventPort({ AGENT_DB: db })?.countByUser).toBe("function");
    expect(createD1UsageEventPort({})).toBeNull();
    expect(createD1UsageEventPort(null)).toBeNull();
  });

  it("id-resolve prefers D1 over the DO ensureTables path", async () => {
    const { db, calls } = fakeD1([]);
    let doTouched = false;
    const request = new Request("https://agent.internal/api/ids/resolve?id=legacy-1");
    const res = await handleIdResolveRoutes(undefined, undefined, {
      db,
      ensureTables: () => { doTouched = true; throw new Error("DO must not be touched"); },
    }, request, new URL(request.url), "/api/ids/resolve", "sess-1");
    expect(res!.status).toBe(200);
    expect(await res!.json()).toMatchObject({ found: false, id: "legacy-1" });
    expect(doTouched).toBe(false);
    expect(calls.length).toBeGreaterThan(0);
  });
});
