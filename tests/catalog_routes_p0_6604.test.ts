/**
 * Issue #6604 (P0, #6593) — route-level pins for the catalog API
 * (the Patterns view's create-entry form writes through these
 * routes). Exercised directly against handleCatalogRoutes with a
 * MockD1Database as AGENT_DB — no wrangler daemon, no network.
 */
import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "./mock-d1";
import { handleCatalogRoutes, type CatalogRouteDeps } from "../src/server/routes/handlers/catalog";
import {
  getFileDefinition,
  type CatalogFileDefinition,
} from "../src/data/catalogDefinitions";
import { P0_SEED_ENTRIES } from "./fixtures/catalog-p0-seed-entries";

/** Minimal in-memory D1 stand-in (the d1_unified_schedule_6503.test.ts shape). */
class MockD1Database {
  readonly db = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.db);
  }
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
}> = {}): { ctx: CatalogRouteDeps; db: MockD1Database } {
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
  } as unknown as CatalogRouteDeps;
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

async function seedAll(ctx: CatalogRouteDeps): Promise<void> {
  for (const entry of P0_SEED_ENTRIES) {
    const { request, url } = req("POST", "/api/catalog/entries", entry);
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(201);
  }
}

describe("catalog routes (POST/GET /api/catalog/entries)", () => {
  it("GET list on an empty catalog returns []", async () => {
    const { ctx } = routeCtx();
    const { request, url } = req("GET", "/api/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(200);
    expect(await res?.json()).toEqual({ entries: [] });
  });

  it("POST creates the seed entries; GET list kind=stock returns exactly 5 rows", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const { request, url } = req("GET", "/api/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    const body = (await res?.json()) as { entries: Array<{ id: string }> };
    expect(body.entries.map((e) => e.id)).toEqual([
      "baseBreakout",
      "mean_reversion",
      "pullback_reversion",
      "sma_crossover",
      "trend_breakout",
    ]);
    const one = req("GET", "/api/catalog/entries/mean_reversion");
    const oneRes = await handleCatalogRoutes(undefined, undefined, ctx, one.request, one.url, one.url.pathname, "sess");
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
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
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
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(400);
    expect(await res?.json()).toMatchObject({ error: "catalog_invalid_definition" });
  });

  it("GET an unknown id — including a retired id — answers 404 with the named error", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    for (const id of ["no_such_id", "rsi_reversal", "breakout"]) {
      const { request, url } = req("GET", `/api/catalog/entries/${id}`);
      const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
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
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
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
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(400);
  });

  it("no verified login answers 401 fail-closed", async () => {
    const { ctx } = routeCtx({ userLogin: null as unknown as string });
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(401);
  });

  it("unbound AGENT_DB answers 503, never a raw 500", async () => {
    const ctx = {
      env: {},
      getScreenerExecutionContext: async () => ({ userLogin: "alice" }),
    } as unknown as CatalogRouteDeps;
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(503);
    expect(await res?.json()).toMatchObject({ error: "catalog_unavailable" });
  });

  it("lever off answers 503", async () => {
    const { ctx } = routeCtx({ catalogEnabled: "false" });
    const { request, url } = req("GET", "/api/catalog/entries");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(503);
    expect(await res?.json()).toMatchObject({ error: "catalog_unavailable" });
  });

  it("a non-matching path returns null", async () => {
    const { ctx } = routeCtx();
    const { request, url } = req("GET", "/api/catalog/other");
    expect(await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess")).toBeNull();
  });

  it("GET /catalog/definitions lists the 99 file definitions with sync state", async () => {
    const { ctx } = routeCtx();
    const { request, url } = req("GET", "/catalog/definitions");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as {
      definitions: Array<{
        id: string;
        layer: string;
        inDb: boolean;
        definitionMatches: boolean | null;
        currentVersion: number | null;
      }>;
    };
    expect(body.definitions).toHaveLength(99);
    const trend = body.definitions.find((d) => d.id === "trend_breakout");
    expect(trend).toMatchObject({ layer: "pattern", inDb: false, definitionMatches: null, currentVersion: null });
    const rsi = body.definitions.find((d) => d.id === "rsi");
    expect(rsi).toMatchObject({ layer: "indicator", inDb: false });
    const overbought = body.definitions.find((d) => d.id === "screener_overbought");
    expect(overbought).toMatchObject({ layer: "signal", inDb: false });
    // #7542: long_call merged into leaps_call (no alias); the loser
    // tombstone is not a loaded definition.
    expect(body.definitions.find((d) => d.id === "long_call")).toBeUndefined();
    const leapsCall = body.definitions.find((d) => d.id === "leaps_call");
    expect(leapsCall).toMatchObject({ layer: "strategy", inDb: false });
  });

  it("GET /catalog/definitions marks seeded files inDb + matching; a UI edit breaks the match", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const read = async () => {
      const { request, url } = req("GET", "/catalog/definitions");
      const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
      return (await res?.json()) as {
        definitions: Array<{
          id: string;
          inDb: boolean;
          definitionMatches: boolean | null;
          currentVersion: number | null;
        }>;
      };
    };
    const seeded = await read();
    const trend = seeded.definitions.find((d) => d.id === "trend_breakout");
    expect(trend).toMatchObject({ inDb: true, definitionMatches: true, currentVersion: 1 });
    expect(seeded.definitions.filter((d) => d.inDb)).toHaveLength(5);
    // A UI edit (new version via PUT) makes the file definition differ.
    const file = getFileDefinition("trend_breakout") as CatalogFileDefinition;
    const edited = JSON.parse(JSON.stringify(file.definition)) as Record<string, unknown>;
    (edited.parameters as Array<Record<string, unknown>>)[0].default = 60;
    const put = req("PUT", "/catalog/entries/trend_breakout", {
      definition: edited,
      gates: file.gates,
      changeReason: "test edit",
    });
    const putRes = await handleCatalogRoutes(undefined, undefined, ctx, put.request, put.url, put.url.pathname, "sess");
    expect(putRes?.status).toBe(200);
    const after = await read();
    const trendAfter = after.definitions.find((d) => d.id === "trend_breakout");
    expect(trendAfter).toMatchObject({ inDb: true, definitionMatches: false, currentVersion: 2 });
  });

  it("PUT writes a new version as a draft; unknown id 404s; malformed body 400s", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const file = getFileDefinition("mean_reversion") as CatalogFileDefinition;
    const put = req("PUT", "/catalog/entries/mean_reversion", {
      definition: file.definition,
      gates: file.gates,
      changeReason: "same definition, new version",
    });
    const res = await handleCatalogRoutes(undefined, undefined, ctx, put.request, put.url, put.url.pathname, "sess");
    expect(res?.status).toBe(200);
    const body = (await res?.json()) as { entry: { version: number; status: string; fileBacked: boolean } };
    expect(body.entry.version).toBe(2);
    expect(body.entry.status).toBe("draft");
    expect(body.entry.fileBacked).toBe(true);
    const missing = req("PUT", "/catalog/entries/no_such_id", {
      definition: file.definition,
      gates: {},
    });
    const missingRes = await handleCatalogRoutes(undefined, undefined, ctx, missing.request, missing.url, missing.url.pathname, "sess");
    expect(missingRes?.status).toBe(404);
    const bad = req("PUT", "/catalog/entries/mean_reversion", { definition: null, gates: {} });
    const badRes = await handleCatalogRoutes(undefined, undefined, ctx, bad.request, bad.url, bad.url.pathname, "sess");
    expect(badRes?.status).toBe(400);
  });

  it("list + get mark file-backed entries; a UI-only entry is marked false", async () => {
    const { ctx } = routeCtx();
    await seedAll(ctx);
    const uiOnly = req("POST", "/catalog/entries", {
      ...P0_SEED_ENTRIES[0],
      id: "ui_test_pattern",
      name: "UI Test Pattern",
    });
    const created = await handleCatalogRoutes(undefined, undefined, ctx, uiOnly.request, uiOnly.url, uiOnly.url.pathname, "sess");
    expect(created?.status).toBe(201);
    const createdBody = (await created?.json()) as { entry: { fileBacked: boolean } };
    expect(createdBody.entry.fileBacked).toBe(false);
    const { request, url } = req("GET", "/catalog/entries?kind=stock");
    const res = await handleCatalogRoutes(undefined, undefined, ctx, request, url, url.pathname, "sess");
    const body = (await res?.json()) as { entries: Array<{ id: string; fileBacked: boolean }> };
    expect(body.entries.find((e) => e.id === "trend_breakout")?.fileBacked).toBe(true);
    expect(body.entries.find((e) => e.id === "ui_test_pattern")?.fileBacked).toBe(false);
  });
});
