/**
 * Issue #7543 — options catalog slice 2 acceptance pins.
 * D1 is the served source; no DO-shaped deps, no code fallback.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { initTestD1Sqlite } from "./mock-d1";
import { handleCatalogRoutes, type CatalogRouteDeps } from "@supra/reg";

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
            return (stmt.all(...(args as never[])) as Array<Record<string, unknown>>).map((row) =>
              Object.values(row),
            );
          },
          async run() {
            const info = stmt.run(...(args as never[]));
            return {
              success: true,
              meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) },
            };
          },
        };
      },
    };
  }
  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    this.db.exec("BEGIN");
    try {
      const results: unknown[] = [];
      for (const stmt of statements) results.push(await stmt.run());
      this.db.exec("COMMIT");
      return results;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}

function ctx(
  overrides: { db?: MockD1Database; userLogin?: string | null; env?: Record<string, unknown> } = {},
): CatalogRouteDeps {
  const db = overrides.db ?? new MockD1Database();
  return {
    env: overrides.env ?? { AGENT_DB: db },
    userLogin: overrides.userLogin === undefined ? "alice" : overrides.userLogin,
  } as CatalogRouteDeps;
}

async function call(deps: CatalogRouteDeps, method: string, path: string, body?: unknown) {
  const url = new URL(`http://localhost${path}`);
  const request = new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return handleCatalogRoutes(deps, request, url, url.pathname);
}

describe("options catalog slice 2 (#7543)", () => {
  it("loads and activates exactly 73 canonical options entries in D1", async () => {
    const deps = ctx();
    const load = await call(deps, "POST", "/api/catalog/definitions/load", {
      kind: "options",
      activate: true,
    });
    expect(load?.status).toBe(200);
    const loadBody = (await load?.json()) as {
      created: number;
      activated: number;
      entries: Array<{ id: string; status: string; version: number }>;
    };
    expect(loadBody.created).toBe(73);
    expect(loadBody.activated).toBe(73);
    expect(loadBody.entries).toHaveLength(73);
    expect(loadBody.entries.every((e) => e.status === "active" && e.version === 1)).toBe(true);

    const entriesRes = await call(deps, "GET", "/api/catalog/entries?kind=options");
    const entriesBody = (await entriesRes?.json()) as {
      entries: Array<{ id: string; status: string; version: number }>;
      catalogVersion?: string;
    };
    expect(entriesBody.entries).toHaveLength(73);
    expect(entriesBody.catalogVersion).toBeTruthy();

    const tradingRes = await call(deps, "GET", "/api/trading/options/catalog");
    expect(tradingRes?.status).toBe(200);
    const trading = (await tradingRes?.json()) as {
      count: number;
      strategies: Array<{ id: string; legs: unknown[]; specs: unknown[]; version: number }>;
    };
    expect(trading.count).toBe(73);
    expect(trading.strategies.map((s) => s.id).sort()).toEqual(
      entriesBody.entries.map((e) => e.id).sort(),
    );
    expect(
      trading.strategies.every((s) => s.version === 1 && s.legs.length > 0 && s.specs.length > 0),
    ).toBe(true);
    expect(trading.strategies.map((s) => s.id)).not.toContain("long_call");
    expect(trading.strategies.map((s) => s.id)).not.toContain("short_put");
  });

  it("is idempotent on a second file load", async () => {
    const deps = ctx();
    await call(deps, "POST", "/api/catalog/definitions/load", { kind: "options", activate: true });
    const second = await call(deps, "POST", "/api/catalog/definitions/load", {
      kind: "options",
      activate: true,
    });
    const body = (await second?.json()) as {
      created: number;
      updated: number;
      skipped: number;
      entries: unknown[];
    };
    expect(body).toMatchObject({ created: 0, updated: 0, skipped: 73 });
    expect(body.entries).toHaveLength(73);
  });

  it("fails closed with named errors for unknown ids and unbound D1", async () => {
    const deps = ctx();
    const unknown = await call(deps, "GET", "/api/catalog/entries/long_call");
    expect(unknown?.status).toBe(404);
    expect(await unknown?.json()).toMatchObject({ error: "catalog_unknown_id" });

    const unbound = await call(ctx({ env: {} }), "GET", "/api/trading/options/catalog");
    expect(unbound?.status).toBe(503);
    expect(await unbound?.json()).toMatchObject({ error: "catalog_unavailable" });
  });

  it("catalog path has no DO-shaped deps or DO-shell dispatch", () => {
    const handler = readFileSync("src/supra/suprareg/api/catalogRoutes.ts", "utf8");
    const ops = readFileSync("src/server/routes/opsDataApi.ts", "utf8");
    const dispatch = readFileSync("src/supra/supravia/routeDispatch.ts", "utf8");
    const etrade = readFileSync("src/server/routes/handlers/etradeOptions.ts", "utf8");
    for (const source of [handler, ops]) {
      expect(source).not.toContain("getScreenerExecutionContext");
      expect(source).not.toContain("ScreenerExecutionContext");
      expect(source).not.toContain("OrchestratorAgent");
    }
    expect(dispatch).not.toContain("handleCatalogRoutes");
    // #7829: catalogue derives from dispatch handlers; no doorCatalogue file.
    expect(dispatch).not.toContain('"handleCatalogRoutes"');
    expect(etrade).not.toContain('path.endsWith("/trading/options/catalog")');
  });

  it("PatternsPanel loader no longer filters options out", () => {
    const panel = readFileSync("src/client/PatternsPanel.tsx", "utf8");
    expect(panel).not.toContain('defs.filter((d) => d.kind === "stock")');
    expect(panel).not.toContain('defs.filter((d) => d.kind === "equity")');
    expect(panel).toContain("loadCatalogFileDefinitions");
  });
});
