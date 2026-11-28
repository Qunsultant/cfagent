/**
 * Issue #6604 (P0, #6593) — route-level pins for the catalog API
 * (the Patterns view's create-entry form writes through these
 * routes). Exercised directly against handleCatalogRoutes with a
 * MockD1Database as AGENT_DB — no wrangler daemon, no network.
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { handleCatalogRoutes, type CatalogRouteContext } from "../src/agents/routes/catalog";
import { P0_SEED_ENTRIES } from "./fixtures/catalog-p0-seed-entries";

/** Minimal in-memory D1 stand-in (the d1_unified_schedule_6503.test.ts shape). */
class MockD1Database {
  readonly db = new DatabaseSync(":memory:");
  prepare(sql: string) {
    const stmt = this.db.prepare(sql);
    const paramCount = (sql.match(/\?/g) ?? []).length;
    return {
      bind(...params: unknown[]) {
        const args = params.slice(0, paramCount);
        return {
          async all() {
            const rows = stmt.all(...(args as never[])) as Array<Record<string, unknown>>;
            return { results: rows, success: true, meta: {} };
          },
          async first() {
            const row = stmt.get(...(args as never[])) as Record<string, unknown> | undefined;
            return row ?? null;
          },
          async raw() {
            // Drizzle's D1 session reads SELECT results through raw()
            // on some paths — the mock must offer it (the Step 1 mock
            // has the same method).
            return (stmt.all(...(args as never[])) as Array<Record<string, unknown>>).map(
              (row) => Object.values(row),
            );
          },
          async run() {
            const info = stmt.run(...(args as never[]));
            return { success: true, meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) } };
          },
        };
      },
    };
  }
  async batch(statements: Array<{ all: () => Promise<unknown>; run: () => Promise<unknown> }>) {
    this.db.exec("BEGIN");
    try {
      const results: unknown[] = [];
      for (const stmt of statements) {
        const out = await (stmt as unknown as { run: () => Promise<unknown> }).run();
        results.push(out);
      }
      this.db.exec("COMMIT");
      return results;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}

function routeCtx(overrides: Partial<{
  db: MockD1Database;
  userLogin: string | undefined;
  catalogEnabled: string | undefined;
}> = {}): { ctx: CatalogRouteContext; db: MockD1Database } {
  const db = overrides.db ?? new MockD1Database();
  const env: Record<string, unknown> = { AGENT_DB: db };
  if (overrides.catalogEnabled !== undefined) {
    env.CATALOG_D1_ENABLED = overrides.catalogEnabled;
  }
  // userLogin: undefined → "alice" (default); null → no login (401 path).
  const login = overrides.userLogin === undefined ? "alice" : overrides.userLogin;
  const ctx = {
    env,
    getScreenerExecutionContext: async () =>
      login === null ? undefined : { userLogin: login },
  } as unknown as CatalogRouteContext;
  return { ctx, db };
}

function req(method: string, path: string, body?: unknown): { request: Request; url: URL } {
  const url = new URL(`http://localhost${path}`);
  const request = new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { request, url };
}

async function seedAll(ctx: CatalogRouteContext): Promise<void> {
  for (const entry of P0_SEED_ENTRIES) {
    const { request, url } = req("POST", "/api/catalog/entries", entry);
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(201);
  }
}

describe("catalog routes (POST/GET /api/catalog/entries)", () => {
  it("GET list on an empty catalog returns []", async () => {
    const { ctx } = routeCtx();
    const { request, url } = req("GET", "/api/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({ entries: [] });
  });

  it("POST creates the seed entries; GET list kind=stock returns exactly 5 rows", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const { request, url } = req("GET", "/api/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    const body = (await res?.json()) as { entries: Array<{ id: string }> };
    expect(body.entries.map((e) => e.id)).toEqual([
      "baseBreakout",
      "mean_reversion",
      "pullback_reversion",
      "sma_crossover",
      "trend_breakout",
    ]);
    const one = req("GET", "/api/catalog/entries/mean_reversion");
    const oneRes = await handleCatalogRoutes(one.request, one.url, one.url.pathname, "sess", ctx);
    const oneBody = (await oneRes?.json()) as {
      entry: { id: string; version: number; definition: { parameters: unknown[] } };
    };
    expect(oneBody.entry.id).toBe("mean_reversion");
    expect(oneBody.entry.version).toBe(1);
    expect(oneBody.entry.definition.parameters).toHaveLength(3);
  });

  it("POST a duplicate canonical id answers 409 with the named error", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const { request, url } = req("POST", "/api/catalog/entries", P0_SEED_ENTRIES[0]);
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(409);
    expect(await res?.json()).toMatchObject({ error: "catalog_duplicate_id" });
  });

  it("POST a malformed definition answers 400 with the named error", async () => {
    const { ctx } = routeCtx();
    const bad = {
      ...P0_SEED_ENTRIES[0],
      definition: { parameters: [], dataRequirements: {}, outputContract: {} },
    };
    const { request, url } = req("POST", "/api/catalog/entries", bad);
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(400);
    expect(await res?.json()).toMatchObject({ error: "catalog_invalid_definition" });
  });

  it("GET an unknown id — including a retired id — answers 404 with the named error", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    for (const id of ["no_such_id", "rsi_reversal", "breakout"]) {
      const { request, url } = req("GET", `/api/catalog/entries/${id}`);
      const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
      expect(res?.status).toBe(404);
      expect(await res?.json()).toMatchObject({ error: "catalog_unknown_id" });
    }
  });

  it("POST status activates a draft without writing a new version", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const { request, url } = req("POST", "/api/catalog/entries/mean_reversion/status", {
      status: "active",
    });
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { entry: { status: string; version: number } };
    expect(body.entry.status).toBe("active");
    expect(body.entry.version).toBe(1);
  });

  it("POST status with an unknown status value answers 400", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const { request, url } = req("POST", "/api/catalog/entries/mean_reversion/status", {
      status: "live",
    });
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(400);
  });

  it("no verified login answers 401 fail-closed", async () => {
    const { ctx } = routeCtx({ userLogin: null as unknown as string });
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(401);
  });

  it("unbound AGENT_DB answers 503, never a raw 500", async () => {
    const ctx = {
      env: {},
      getScreenerExecutionContext: async () => ({ userLogin: "alice" }),
    } as unknown as CatalogRouteContext;
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(503);
    expect(await res?.json()).toMatchObject({ error: "catalog_unavailable" });
  });

  it("lever off answers 503", async () => {
    const { ctx } = routeCtx({ catalogEnabled: "false" });
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(request, url, url.pathname, "sess", ctx);
    expect(res?.status).toBe(503);
    expect(await res?.json()).toMatchObject({ error: "catalog_unavailable" });
  });

  it("a non-matching path returns null", async () => {
    const { ctx } = routeCtx();
    const { request, url } = req("GET", "/api/catalog/other");
    expect(await handleCatalogRoutes(request, url, url.pathname, "sess", ctx)).toBeNull();
  });
});
