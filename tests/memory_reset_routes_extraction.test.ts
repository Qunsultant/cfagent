/**
 * Issue #359-06: characterization for the memory + reset route extraction.
 *
 * Pins (a) the route inventory and relative order of the extracted handler in
 * src/server/routes/handlers/memoryReset.ts — the matching order in routeRequest is
 * load-bearing, so the module must handle the (path, method) pairs in the
 * same sequence as the original inline blocks; (b) the delegation call site
 * in orchestrator.ts — one call site, between the autopilot handler and the
 * referrals+ads handler; and (c) the extracted entry point's behavior with
 * a mock context: each moved path responds as before, non-matching paths
 * return null (the orchestrator keeps routing).
 *
 * LANDMARK RULE (#405): position assertions anchor to DELEGATION CALLS
 * (handleAutopilotRoutes / handleReferralsAdsRoutes), never to a neighboring
 * domain's inline comments or blocks — those move when their domain is
 * extracted.
 *
 * The reset endpoints are destructive; the guards/confirmations are pinned:
 * the ?purge=false opt-out, the abortAllRequests reason string, and the
 * audit event names (memory.deleted / memory.cleared / history.purged /
 * history.cleared).
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  handleMemoryResetRoutes,
  type MemoryResetRouteDeps,
} from "../src/server/routes/handlers/memoryReset";
import { MockD1Database } from "./mock-d1";
import { createD1MessageDb, recordMessageD1, listMessagesBySessionD1   } from "@supra/que/data/adapters/d1MessageAdapter";

const src = (rel: string) => readFileSync(`src/${rel}`, "utf8");

const makeSql = (queries: Record<string, (...args: unknown[]) => unknown>) =>
  ({
    exec: (query: string, ...params: unknown[]) => {
      for (const [fragment, fn] of Object.entries(queries)) {
        if (query.includes(fragment)) return fn(query, ...params);
      }
      return [];
    },
  }) as any;

const baseCtx = (overrides: Partial<MemoryResetRouteDeps> = {}): MemoryResetRouteDeps =>
  ({
    ensureTables: () => makeSql({}),
    audit: vi.fn(),
    abortAllRequests: vi.fn(),
    resetTurnState: vi.fn(),
    clearConversationMessages: vi.fn(async () => {}),
    ...overrides,
  }) as MemoryResetRouteDeps;

const req = (method: string, path: string) =>
  new Request(`https://agent.internal${path}`, { method });

const urlOf = (path: string) => new URL(`https://agent.internal${path}`);

describe("memory/reset route inventory (extraction #369)", () => {
  it("the route conditions appear in the extracted module in the original relative order", () => {
    const moduleSrc = src("server/routes/handlers/memoryReset.ts");
    const markers = [
      'path.endsWith("/memory")',
      'request.method === "GET"',
      'request.method === "DELETE"',
      'path.endsWith("/clear") || path.endsWith("/reset")',
    ];
    let last = -1;
    for (const marker of markers) {
      const idx = moduleSrc.indexOf(marker);
      expect(idx, `expected route marker in module: ${marker}`).toBeGreaterThan(-1);
      expect(idx, `route marker out of order: ${marker}`).toBeGreaterThan(last);
      last = idx;
    }
  });

  it("the original inline blocks are gone from orchestrator.ts; one delegation stands at the original position", () => {
    const orchSrc = src("agents/orchestrator.ts");
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    expect(dispatchSrc).toContain("handleMemoryResetRoutes(execution, universal, ");
    // Distinctive comments that headed the inline blocks before extraction.
    expect(orchSrc).not.toContain("// Persistent Memory facts endpoint");
    expect(orchSrc).not.toContain("// Clear active conversation transcript and reset session state");
    // No leftover inline conditions for these paths.
    for (const cond of [
      'if (path.endsWith("/memory")) {',
      'path.endsWith("/clear") || path.endsWith("/reset")',
    ]) {
      expect(orchSrc, `inline condition should be gone: ${cond}`).not.toContain(cond);
    }
    // The extracted module is the sole owner of these blocks now.
    const moduleSrc = src("server/routes/handlers/memoryReset.ts");
    expect(moduleSrc).toContain("// Persistent Memory facts endpoint");
    expect(moduleSrc).toContain("// Clear active conversation transcript and reset session state");
    // Single call site.
    const calls = [...dispatchSrc.matchAll(/handleMemoryResetRoutes\(execution, universal, /g)];
    expect(calls).toHaveLength(1);
  });

  it("the delegation sits between the autopilot and referrals+ads handlers (delegation-call landmarks, #405)", () => {
    const orchSrc = src("agents/orchestrator.ts");
    const dispatchSrc = src("supra/supravia/routeDispatch.ts");
    const myIdx = dispatchSrc.indexOf("handleMemoryResetRoutes(execution, universal, ");
    const autopilotIdx = dispatchSrc.indexOf("handleAutopilotRoutes(execution, universal, ");
    const referralsIdx = dispatchSrc.indexOf("handleReferralsAdsRoutes(execution, universal, ");
    expect(autopilotIdx).toBeGreaterThan(-1);
    expect(referralsIdx).toBeGreaterThan(-1);
    expect(myIdx, "memory/reset delegation must follow the autopilot handler").toBeGreaterThan(autopilotIdx);
    expect(myIdx, "memory/reset delegation must precede the referrals+ads handler").toBeLessThan(referralsIdx);
  });
});

describe("handleMemoryResetRoutes behavior", () => {
  it("returns null for paths it does not own (orchestrator keeps routing)", async () => {
    const ctx = baseCtx();
    expect(await handleMemoryResetRoutes(undefined, undefined, ctx, req("GET", "/api/audit"), urlOf("/api/audit"), "/api/audit", "s")).toBeNull();
    expect(await handleMemoryResetRoutes(undefined, undefined, ctx, req("POST", "/memoryx"), urlOf("/memoryx"), "/memoryx", "s")).toBeNull();
    // #1723: POST /api/memory is NO LONGER a fall-through — it is the new
    // remember route (same command, transport + envelope only). An
    // empty-body POST is a 400, not a null fall-through; the old pin
    // asserting null here is superseded by this slice.
    const postRes = await handleMemoryResetRoutes(undefined, undefined, ctx, req("POST", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s");
    expect(postRes).not.toBeNull();
    expect(postRes!.status).toBe(400);
    expect(ctx.audit).not.toHaveBeenCalled();
  });

  it("GET /memory maps rows to { key, value, updatedAt } with a count", async () => {
    const rows = [
      { key: "k1", value: "v1", updated_at: "2026-10-19T05:00:00Z" },
      { key: "k2", value: "v2", updated_at: "2026-10-19T06:00:00Z" },
    ];
    const ctx = baseCtx({ ensureTables: () => makeSql({ mas_memory: () => rows }) });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("GET", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s");
    expect(res).not.toBeNull();
    const body = await res!.json();
    expect(body).toEqual({
      count: 2,
      memories: [
        { key: "k1", value: "v1", updatedAt: "2026-10-19T05:00:00Z" },
        { key: "k2", value: "v2", updatedAt: "2026-10-19T06:00:00Z" },
      ],
    });
  });

  it("DELETE /memory?key=k deletes one key and audits memory.deleted", async () => {
    const seen: Array<{ q: string; p: unknown[] }> = [];
    const ctx = baseCtx({
      ensureTables: () =>
        makeSql({
          mas_memory: (q: string, ...p: unknown[]) => {
            seen.push({ q, p });
            return [];
          },
        }),
    });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("DELETE", "/api/memory?key=k9"), urlOf("/api/memory?key=k9"), "/api/memory", "s");
    expect(res).not.toBeNull();
    expect(await res!.json()).toEqual({ success: true });
    expect(seen.some((s) => s.q.includes("DELETE FROM mas_memory WHERE key = ?") && s.p[0] === "k9")).toBe(true);
    expect(ctx.audit).toHaveBeenCalledWith("memory.deleted", "memory", { key: "k9" });
  });

  it("DELETE /memory without key deletes all and audits memory.cleared", async () => {
    const seen: string[] = [];
    const ctx = baseCtx({
      ensureTables: () =>
        makeSql({
          mas_memory: (q: string) => {
            seen.push(q);
            return [];
          },
        }),
    });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("DELETE", "/api/memory"), urlOf("/api/memory"), "/api/memory", "s");
    expect(res).not.toBeNull();
    expect(await res!.json()).toEqual({ success: true });
    expect(seen.some((q) => q.trim() === "DELETE FROM mas_memory")).toBe(true);
    expect(ctx.audit).toHaveBeenCalledWith("memory.cleared", "memory", {});
  });

  it("POST /reset purges history by default: exact abort reason, history.purged audit", async () => {
    // #7977: purge deletes the session's D1 mas_messages rows.
    const mock = new MockD1Database();
    const db = createD1MessageDb(mock as unknown as D1Database);
    await recordMessageD1(db, {
      id: "log-1", sessionId: "sess-1", role: "user", content: "hi",
      agent: "orchestrator", createdAt: "2026-12-20T00:00:00.000Z",
    });
    const ctx = baseCtx({ env: { AGENT_DB: mock } });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("POST", "/api/reset"), urlOf("/api/reset"), "/api/reset", "sess-1");
    expect(res).not.toBeNull();
    const body = await res!.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain("purged");
    expect(ctx.abortAllRequests).toHaveBeenCalledWith("Session reset requested by user");
    expect(ctx.resetTurnState).toHaveBeenCalled();
    expect(ctx.clearConversationMessages).toHaveBeenCalled();
    expect(await listMessagesBySessionD1(db, "sess-1", 100)).toEqual([]);
    expect(ctx.audit).toHaveBeenCalledWith("history.purged", "orchestrator", {});
  });

  it("POST /reset?purge=false preserves history and audits history.cleared", async () => {
    let deleteRan = false;
    const ctx = baseCtx({
      ensureTables: () =>
        makeSql({
          mas_messages: () => {
            deleteRan = true;
            return [];
          },
        }),
    });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("POST", "/api/reset?purge=false"), urlOf("/api/reset?purge=false"), "/api/reset", "sess-1");
    expect(res).not.toBeNull();
    const body = await res!.json();
    expect(body.message).toContain("preserved");
    expect(deleteRan).toBe(false);
    expect(ctx.audit).toHaveBeenCalledWith("history.cleared", "orchestrator", {});
  });

  it("GET /clear matches too (method set preserved verbatim)", async () => {
    const ctx = baseCtx({ env: { AGENT_DB: new MockD1Database() } });
    const res = await handleMemoryResetRoutes(undefined, undefined, ctx, req("GET", "/api/clear"), urlOf("/api/clear"), "/api/clear", "sess-1");
    expect(res).not.toBeNull();
    expect((await res!.json()).success).toBe(true);
    expect(ctx.abortAllRequests).toHaveBeenCalled();
  });
});
