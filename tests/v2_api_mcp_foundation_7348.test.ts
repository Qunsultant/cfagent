// @vitest-environment node
/**
 * Reference test & CI conformance pins for Epic #7347 (Round 1: #7348 & #7349).
 */
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { handleV2HttpRequest, getV2OpenApiDocument } from "../src/api/v2/app";
import { createV2ApiClient } from "../src/client/v2/apiClient";
import { evaluateCronExpression } from "../src/config/cronV2";
import { createV2ResiliencePolicy } from "../src/data/resilienceV2";
import { V2_MCP_TOOL_METADATA } from "../src/mcps/v2/server";
import { startV2NodeServer } from "../src/runtime/nodeServer";
import { signV2Jwt, verifyV2Jwt } from "@supra/sec/crypto/tokenService";
import { addMoneyUsd, multiplyMoneyUsd } from "../src/trading/moneyV2";
import type { Env } from "../src/types";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite") as {
  DatabaseSync: new (path: string) => {
    exec(sql: string): void;
    prepare(sql: string): {
      run(...args: unknown[]): { changes: number; lastInsertRowid: number };
      all(...args: unknown[]): unknown[];
      get(...args: unknown[]): unknown;
    };
  };
};

function makeD1FromSqlite(sqlite: InstanceType<typeof DatabaseSync>): D1Database {
  const mkPrepared = (sql: string, boundParams: unknown[] = []) => ({
    bind: (...params: unknown[]) => mkPrepared(sql, params),
    all: async <T = unknown>() => ({
      results: sqlite.prepare(sql).all(...boundParams) as T[],
      success: true,
      meta: {},
    }),
    raw: async () => {
      const rows = sqlite.prepare(sql).all(...boundParams) as Array<Record<string, unknown>>;
      return rows.map((r) => Object.values(r));
    },
    first: async <T = unknown>(col?: string) => {
      const row = sqlite.prepare(sql).get(...boundParams) as Record<string, unknown> | undefined;
      if (!row) return null;
      return (col ? row[col] : row) as T;
    },
    run: async () => {
      const res = sqlite.prepare(sql).run(...boundParams);
      return { success: true, meta: { changes: res.changes, last_row_id: res.lastInsertRowid } };
    },
  });
  return {
    prepare: (sql: string) => mkPrepared(sql),
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
    batch: async (stmts: Array<{ run(): Promise<unknown> }>) => Promise.all(stmts.map((s) => s.run())),
    dump: async () => new ArrayBuffer(0),
    withSession: () => {
      throw new Error("not used");
    },
  } as unknown as D1Database;
}

const TEST_SECRET = "v2-test-signing-secret-at-least-32-chars!!";

function makeSeededD1(): D1Database {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE job_run_records (
      id TEXT PRIMARY KEY NOT NULL,
      system TEXT NOT NULL,
      job_id TEXT NOT NULL,
      operation TEXT NOT NULL,
      started TEXT NOT NULL,
      finished TEXT NOT NULL,
      outcome TEXT NOT NULL,
      error TEXT,
      detail TEXT,
      descriptor TEXT,
      artifact_refs_json TEXT,
      triggered_by TEXT NOT NULL,
      trigger TEXT DEFAULT 'unknown' NOT NULL,
      schedule_id TEXT,
      async_job_id TEXT,
      workflow_id TEXT,
      tenant_id TEXT NOT NULL,
      platform_id TEXT NOT NULL,
      coded_error TEXT,
      origin TEXT,
      scanned INTEGER,
      matched INTEGER,
      delivery_states_json TEXT,
      pdf_key TEXT,
      xlsx_key TEXT,
      csv_key TEXT,
      report_url TEXT,
      user_login TEXT
    );
    CREATE TABLE mas_runs (
      run_id TEXT PRIMARY KEY NOT NULL,
      family TEXT,
      job_kind TEXT,
      trigger TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE mas_run_aliases (
      alias TEXT PRIMARY KEY NOT NULL,
      run_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return makeD1FromSqlite(sqlite);
}

describe("v2 unified API, MCP & SupraFlo foundation (#7347 / #7348 / #7349)", () => {
  it("serves /api/v2/health, /api/v2/openapi.json, and Scalar /api/v2/docs with zero Cloudflare bindings", async () => {
    const emptyEnv = {} as Env;
    const healthRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/health"),
      emptyEnv,
      "/api/v2/health",
    );
    expect(healthRes?.status).toBe(200);
    const health = (await healthRes!.json()) as {
      ok: boolean;
      bindings: { d1: boolean; supraFloWorkflow: boolean; tokenSecret: boolean };
    };
    expect(health.ok).toBe(true);
    expect(health.bindings).toEqual({ d1: false, supraFloWorkflow: false, tokenSecret: false });

    const specRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/openapi.json"),
      emptyEnv,
      "/api/v2/openapi.json",
    );
    expect(specRes?.status).toBe(200);
    const specText = await specRes!.text();
    const spec = JSON.parse(specText) as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe("3.1.0");
    expect(specText).not.toContain("not yet specified");
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining([
        "/api/v2/health",
        "/api/v2/me",
        "/api/v2/tokens/sign",
        "/api/v2/tokens/verify",
        "/api/v2/auth/oauth/{provider}/start",
        "/api/v2/jobs/submit",
        "/api/v2/jobs",
        "/api/v2/jobs/{runId}",
        "/api/v2/ids/resolve",
      ]),
    );

    const docsRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/docs"),
      emptyEnv,
      "/api/v2/docs",
    );
    expect(docsRes?.status).toBe(200);
    expect(await docsRes!.text()).toContain("@scalar/api-reference");

    // Non-v2 paths fall through cleanly (returns null).
    const passthrough = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/legacy-example"),
      emptyEnv,
      "/api/legacy-example",
    );
    expect(passthrough).toBeNull();
  });

  it("handles jose JWT auth, token sign/verify, uniform error envelopes, and oauth4webapi PKCE start", async () => {
    const env = {
      V2_TOKEN_SECRET: TEST_SECRET,
      GITHUB_CLIENT_ID: "gh-client-123",
    } as unknown as Env;

    const minted = await signV2Jwt({
      secret: TEST_SECRET,
      subject: "alice",
      claims: { role: "admin" },
    });

    const meRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/me", {
        headers: { Authorization: `Bearer ${minted.token}` },
      }),
      env,
      "/api/v2/me",
    );
    expect(meRes?.status).toBe(200);
    expect(await meRes!.json()).toEqual({
      authenticated: true,
      userLogin: "alice",
      login: "alice",
      name: null,
      avatar: null,
      principalKind: "bearer-jwt",
      provider: null,
    });

    const signFail = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/tokens/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject: "bob" }),
      }),
      env,
      "/api/v2/tokens/sign",
    );
    expect(signFail?.status).toBe(401);
    expect(await signFail!.json()).toMatchObject({ ok: false, code: "unauthenticated" });

    const signOk = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/tokens/sign", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${minted.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ subject: "bob", claims: { scope: "read" } }),
      }),
      env,
      "/api/v2/tokens/sign",
    );
    expect(signOk?.status).toBe(200);
    const signedBody = (await signOk!.json()) as { token: string };

    const verifyOk = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/tokens/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: signedBody.token }),
      }),
      env,
      "/api/v2/tokens/verify",
    );
    expect(verifyOk?.status).toBe(200);
    expect(await verifyOk!.json()).toMatchObject({
      ok: true,
      subject: "bob",
      claims: { scope: "read", mintedBy: "alice" },
    });

    const oauthRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/auth/oauth/github/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ redirectUri: "https://agent.openaimp.com/auth/callback/github" }),
      }),
      env,
      "/api/v2/auth/oauth/github/start",
    );
    expect(oauthRes?.status).toBe(200);
    const oauthBody = (await oauthRes!.json()) as {
      authorizationUrl: string;
      stateToken: string;
      codeChallengeMethod: string;
    };
    expect(oauthBody.codeChallengeMethod).toBe("S256");
    const parsedUrl = new URL(oauthBody.authorizationUrl);
    expect(parsedUrl.origin).toBe("https://github.com");
    expect(parsedUrl.searchParams.get("code_challenge")).toBeTruthy();
    const verifiedState = await verifyV2Jwt({ secret: TEST_SECRET, token: oauthBody.stateToken });
    expect(verifiedState.subject).toBe("oauth_pkce:github");
    expect(verifiedState.claims.codeVerifier).toBeTypeOf("string");
  });

  it("routes async jobs onto SupraFlo (REST + /mcp/v2) and shares identical D1 services", async () => {
    const db = makeSeededD1();
    const createdWorkflows: Array<{ id?: string; params?: unknown }> = [];
    const env = {
      AGENT_DB: db,
      V2_TOKEN_SECRET: TEST_SECRET,
      DISCRETE_JOB_WORKFLOW: {
        create: async (opts: { id?: string; params?: unknown }) => {
          createdWorkflows.push(opts);
          return { id: opts.id ?? "wf-1" };
        },
        get: async (id: string) => ({
          status: async () => ({ status: createdWorkflows.some((w) => w.id === id) ? "queued" : "unknown" }),
        }),
      },
    } as unknown as Env;

    const callerJwt = await signV2Jwt({ secret: TEST_SECRET, subject: "alice" });

    // 1. Rejects unknown job cleanly with coded error envelope
    const badSubmit = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/jobs/submit", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${callerJwt.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ job: "does-not-exist" }),
      }),
      env,
      "/api/v2/jobs/submit",
    );
    expect(badSubmit?.status).toBe(400);
    expect(await badSubmit!.json()).toMatchObject({ ok: false, code: "unknown_job" });

    // 2. Submits valid discrete job via SupraFlo Workflow + stamps mas_runs
    const submitRes = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/api/v2/jobs/submit", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${callerJwt.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ job: "lifecycle-digest", trigger: "manual" }),
      }),
      env,
      "/api/v2/jobs/submit",
    );
    expect(submitRes?.status).toBe(200);
    const submitted = (await submitRes!.json()) as { runId: string; engine: string; status: string };
    expect(submitted.runId).toMatch(/^run:/);
    expect(submitted.engine).toBe("supraflo-workflow");
    expect(submitted.status).toBe("queued");
    expect(createdWorkflows).toHaveLength(1);

    // 3. Resolve ID via REST and via MCP /mcp/v2 -> identical SupraFlo D1 resolution
    const restResolve = await handleV2HttpRequest(
      new Request(`https://agent.openaimp.com/api/v2/ids/resolve?id=${encodeURIComponent(submitted.runId)}`, {
        headers: { Authorization: `Bearer ${callerJwt.token}` },
      }),
      env,
      "/api/v2/ids/resolve",
    );
    expect(restResolve?.status).toBe(200);
    const restResolvedJson = (await restResolve!.json()) as {
      ok: boolean;
      resolution: { found: boolean; kind: string; runId: string; jobKind: string };
    };
    expect(restResolvedJson.resolution).toMatchObject({
      found: true,
      kind: "run",
      runId: submitted.runId,
      jobKind: "lifecycle-digest",
    });

    // Unauthenticated /mcp/v2 fails closed
    const mcpUnauth = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/mcp/v2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      env,
      "/mcp/v2",
    );
    expect(mcpUnauth?.status).toBe(401);

    // Authenticated /mcp/v2 tools/list + tools/call
    const mcpList = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/mcp/v2", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${callerJwt.token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      env,
      "/mcp/v2",
    );
    expect(mcpList?.status).toBe(200);
    const listJson = (await mcpList!.json()) as {
      result: { tools: Array<{ name: string; inputSchema: { type: string } }> };
    };
    expect(listJson.result.tools.map((t) => t.name)).toEqual(
      expect.arrayContaining(V2_MCP_TOOL_METADATA.map((m) => m.name)),
    );

    const mcpResolve = await handleV2HttpRequest(
      new Request("https://agent.openaimp.com/mcp/v2", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${callerJwt.token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "v2_resolve_id", arguments: { id: submitted.runId } },
        }),
      }),
      env,
      "/mcp/v2",
    );
    expect(mcpResolve?.status).toBe(200);
    const callJson = (await mcpResolve!.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const mcpParsed = JSON.parse(callJson.result.content[0].text) as { resolution: unknown };
    expect(mcpParsed.resolution).toEqual(restResolvedJson.resolution);
  });

  it("supports typed openapi-fetch client, FOSS utilities (cockatiel/croner/big.js), Node server helper, and zero DO/DDL pins", async () => {
    const emptyEnv = {} as Env;
    const client = createV2ApiClient({
      baseUrl: "https://agent.openaimp.com",
      fetch: async (input) => {
        const req = input instanceof Request ? input : new Request(input);
        const res = await handleV2HttpRequest(req, emptyEnv, new URL(req.url).pathname);
        if (!res) throw new Error("Expected v2 response");
        return res;
      },
    });
    const { data, response } = await client.GET("/api/v2/health");
    expect(response.status).toBe(200);
    expect(data?.ok).toBe(true);

    // cockatiel resilience policy
    const policy = createV2ResiliencePolicy({ maxAttempts: 2, initialDelayMs: 5 });
    let attempts = 0;
    const out = await policy.execute(async () => {
      attempts += 1;
      if (attempts < 2) throw new Error("transient");
      return "ok";
    });
    expect(out).toBe("ok");
    expect(attempts).toBe(2);

    // croner cron parser
    const cron = evaluateCronExpression("*/30 * * * *", "America/New_York", new Date("2026-12-07T12:00:00Z"));
    expect(cron.valid).toBe(true);
    expect(cron.nextRunIso).toBe("2026-12-07T12:30:00.000Z");

    // big.js money arithmetic (exact decimal, no IEEE-754 drift)
    expect(addMoneyUsd("0.1", "0.2")).toBe("0.30");
    expect(multiplyMoneyUsd("19.99", 3)).toBe("59.97");

    // @hono/node-server export & zero DO / runtime D1 DDL pin across v2 files
    expect(typeof startV2NodeServer).toBe("function");
    expect(getV2OpenApiDocument().openapi).toBe("3.1.0");

    const v2Dirs = ["src/api/v2", "src/mcps/v2", "src/supra/suprasec/core/crypto", "src/client/v2", "src/runtime"];
    const root = path.resolve(__dirname, "..");
    for (const relDir of v2Dirs) {
      const fullDir = path.join(root, relDir);
      for (const entry of readdirSync(fullDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith(".ts")) continue;
        const src = readFileSync(path.join(fullDir, entry.name), "utf8");
        expect(src).not.toMatch(/\b(actorGateway|idFromName|idFromString|getAgentByName)\b/);
        expect(src).not.toMatch(/CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE/i);
      }
    }
  });
});
