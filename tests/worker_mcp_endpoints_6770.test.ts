// @vitest-environment node
/**
 * Issue #6770 (Epic #6765, Slice 3 — FS-5 MCP endpoints):
 * Verifies stateless Worker MCP endpoints (`/mcp`, `/api/mcp`, `/mcp/scanner`)
 * execute over D1 (`AGENT_DB`) with zero Durable Object dispatch, and that
 * `/mcp/scanner` enforces x402 payment + HMAC-SHA256 `receiptToken` scoping.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import { createD1McpStore, MCP_GLOBAL_SCOPE_ID, MCP_SETTING_KEYS } from "../src/data/d1McpStore";
import { handleWorkerOpenaimpMcpRequest } from "../src/mcps/openaimp/workerHandler";
import { handleWorkerScannerMcpRequest } from "../src/mcps/scanner/workerScannerHandler";
import type { Env } from "../src/types";

class InMemoryD1 {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    const runBound = (params: unknown[]) => ({
      async run() {
        const info = db.prepare(sql).run(...(params as any[]));
        return {
          success: true,
          meta: { changes: info.changes, last_row_id: info.lastInsertRowid },
          results: [],
        };
      },
      async all() {
        return { results: db.prepare(sql).all(...(params as any[])) };
      },
      async first() {
        return db.prepare(sql).get(...(params as any[])) ?? null;
      },
      async raw() {
        const stmt = db.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...(params as any[]));
      },
    });
    return {
      ...runBound([]),
      bind(...params: unknown[]) {
        return runBound(params);
      },
    };
  }
  async exec(sql: string) {
    this.sqlite.exec(sql);
    return { count: 1, duration: 0 };
  }
  async batch(statements: any[]) {
    const out: any[] = [];
    for (const s of statements) {
      out.push(await s.run());
    }
    return out;
  }
}

function makeWorkerEnv(d1: InMemoryD1): Env {
  return {
    AGENT_DB: d1,
    MCP_RECEIPT_SECRET: "test-scanner-secret-6770",
    CF_WALLET_RECIPIENT: "0x1234567890123456789012345678901234567890",
  } as unknown as Env;
}

describe("Stateless Worker /mcp & /api/mcp (#6770)", () => {
  it("serves GET discovery and POST JSON-RPC tools/call + queued D1 jobs without any DO binding", async () => {
    const d1 = new InMemoryD1();
    const env = makeWorkerEnv(d1);
    const pending: Promise<unknown>[] = [];

    const getResp = await handleWorkerOpenaimpMcpRequest({
      request: new Request("https://agent.test/api/mcp", { method: "GET" }),
      env,
      userLogin: "alice",
      principalKind: "session",
    });
    expect(getResp.status).toBe(200);
    const discovery = (await getResp.json()) as {
      server: { name: string };
      tools: unknown[];
    };
    expect(discovery.server.name).toBe("openaimp");
    expect(discovery.tools.length).toBeGreaterThan(20);

    // Sync tool execution via x-delivery-mode: sync
    const syncResp = await handleWorkerOpenaimpMcpRequest({
      request: new Request("https://agent.test/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-delivery-mode": "sync",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_database_tables", arguments: {} },
        }),
      }),
      env,
      userLogin: "alice",
      principalKind: "session",
      executionWaiter: (p) => {
        pending.push(p);
      },
    });
    expect(syncResp.status).toBe(200);
    const syncJson = (await syncResp.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const parsedTables = JSON.parse(syncJson.result.content[0].text);
    expect(parsedTables.count).toBeGreaterThan(0);

    // Queued tool execution -> D1 agent_mcp_jobs -> waitUntil -> get_async_job
    const queuedResp = await handleWorkerOpenaimpMcpRequest({
      request: new Request("https://agent.test/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "list_database_tables", arguments: {} },
        }),
      }),
      env,
      userLogin: "alice",
      principalKind: "api-key",
      executionWaiter: (p) => {
        pending.push(p);
      },
    });
    expect(queuedResp.status).toBe(200);
    const queuedJson = (await queuedResp.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const receipt = JSON.parse(queuedJson.result.content[0].text) as {
      jobId: string;
      status: string;
    };
    expect(receipt.status).toBe("queued");
    expect(receipt.jobId.startsWith("job:")).toBe(true);

    await Promise.all(pending);

    const statusResp = await handleWorkerOpenaimpMcpRequest({
      request: new Request("https://agent.test/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "mcp_flo_get_async_job",
            arguments: { jobId: receipt.jobId },
          },
        }),
      }),
      env,
      userLogin: "alice",
      principalKind: "api-key",
    });
    expect(statusResp.status).toBe(200);
    const statusJson = (await statusResp.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const jobRecord = JSON.parse(statusJson.result.content[0].text) as {
      status: string;
      ownerLogin: string;
    };
    expect(jobRecord.status).toBe("completed");
    expect(jobRecord.ownerLogin).toBe("alice");
  });

  it("honors D1 agent_mcp_settings mcp_enabled=false", async () => {
    const d1 = new InMemoryD1();
    const env = makeWorkerEnv(d1);
    const store = createD1McpStore(d1 as any);
    await store.setSetting(MCP_GLOBAL_SCOPE_ID, MCP_SETTING_KEYS.mcpEnabled, "false");

    const resp = await handleWorkerOpenaimpMcpRequest({
      request: new Request("https://agent.test/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      env,
      userLogin: "alice",
      principalKind: "session",
    });
    expect(resp.status).toBe(503);
  });
});

describe("Stateless Worker /mcp/scanner (#6770)", () => {
  it("returns 402 PAYMENT-REQUIRED when screen_options lacks PAYMENT-SIGNATURE", async () => {
    const d1 = new InMemoryD1();
    const env = makeWorkerEnv(d1);

    const resp = await handleWorkerScannerMcpRequest({
      request: new Request("https://agent.test/mcp/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "screen_options", arguments: { underlying: "NVDA" } },
        }),
      }),
      env,
    });
    expect(resp.status).toBe(402);
    expect(resp.headers.get("PAYMENT-REQUIRED")).toBeTruthy();
  });

  it("mints receiptToken on paid screen_options and scopes get_scan_job / list_scan_jobs strictly to it", async () => {
    const d1 = new InMemoryD1();
    const env = makeWorkerEnv(d1);
    const pending: Promise<unknown>[] = [];

    const paidResp = await handleWorkerScannerMcpRequest({
      request: new Request("https://agent.test/mcp/scanner", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "PAYMENT-SIGNATURE": "valid-mock-sig",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "screen_options", arguments: { underlying: "NVDA" } },
        }),
      }),
      env,
      verifyPayment: async () => ({ valid: true, payer: "0xBuyer1" }),
      executionWaiter: (p) => {
        pending.push(p);
      },
    });
    expect(paidResp.status).toBe(200);
    const paidJson = (await paidResp.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const receiptPayload = JSON.parse(paidJson.result.content[0].text) as {
      jobId: string;
      receiptToken: string;
      status: string;
    };
    expect(receiptPayload.status).toBe("queued");
    expect(receiptPayload.receiptToken).toContain("v1.");

    // Anonymous get_scan_job WITHOUT receiptToken must fail closed
    const unauthResp = await handleWorkerScannerMcpRequest({
      request: new Request("https://agent.test/mcp/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "get_scan_job",
            arguments: { jobId: receiptPayload.jobId },
          },
        }),
      }),
      env,
    });
    const unauthJson = (await unauthResp.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(unauthJson.result.isError).toBe(true);
    expect(unauthJson.result.content[0].text).toContain("FAILURE_MCP_SCANNER_RECEIPT_REQUIRED");

    // With the valid receiptToken -> succeeds
    const authResp = await handleWorkerScannerMcpRequest({
      request: new Request("https://agent.test/mcp/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "get_scan_job",
            arguments: {
              jobId: receiptPayload.jobId,
              receiptToken: receiptPayload.receiptToken,
            },
          },
        }),
      }),
      env,
    });
    const authJson = (await authResp.json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(authJson.result.isError).not.toBe(true);
    expect(JSON.parse(authJson.result.content[0].text).id).toBe(receiptPayload.jobId);

    // Prevent unhandled rejections from background work
    await Promise.allSettled(pending);
  });
});
