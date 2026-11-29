import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "../src/server/routes/workerApiDispatch";

describe("#6854 API Slice 1: Worker API dispatch & shadowed route audit", () => {
  it("authenticateWorkerApiRequest returns 401 JSON when unauthenticated", async () => {
    const req = new Request("https://example.com/api/audit/chain-verification", {
      method: "GET",
    });
    const res = await authenticateWorkerApiRequest(
      req,
      {} as any,
      new URL(req.url),
      "/api/audit/chain-verification",
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.response.status).toBe(401);
      const body = (await res.response.json()) as { error?: string };
      expect(body.error).toBeTruthy();
    }
  });

  it("createWorkerAuditFn degrades gracefully when AGENT_DB is unbound and schedules via executionWaiter", async () => {
    const waited: Promise<unknown>[] = [];
    const audit = createWorkerAuditFn({} as any, "sess-1", (p) => waited.push(p));
    audit("api.test", "worker", { ok: true });
    expect(waited).toHaveLength(1);
    await expect(Promise.all(waited)).resolves.toBeDefined();
  });

  it("routeRequest.ts still delegates cleanly while Worker shadows /api/opportunity-hunt/* and /api/saga/*", () => {
    const core = readFileSync(
      join(__dirname, "..", "src", "server", "routes", "core.ts"),
      "utf8",
    );
    expect(core).toContain('if (path.startsWith("/api/opportunity-hunt/"))');
    expect(core).toContain("resolveApiCaller");
  });
});
