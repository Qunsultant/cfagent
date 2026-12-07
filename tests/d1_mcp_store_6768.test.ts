// @vitest-environment node
/**
 * Issue #6768 (Epic #6765, Slice 1 — FS-6 Data layer):
 * Verifies the D1-resident MCP runtime settings and async job / scanner
 * receipt store (`agent_mcp_settings`, `agent_mcp_jobs`, migration 0094)
 * plus HMAC-SHA256 scanner receipt signing and verification.
 */
import { describe, expect, it } from "vitest";
import { initTestD1Sqlite } from "./mock-d1";
import { DatabaseSync } from "node:sqlite";
import {
  createD1McpStore,
  MCP_GLOBAL_SCOPE_ID,
  MCP_SETTING_KEYS,
  mintScannerReceiptToken,
  verifyScannerReceiptToken,
} from "../src/data/d1McpStore";
import { resolveEnvironmentConfig } from "../src/config/environment";

class MockD1Database {
  readonly sqlite = new DatabaseSync(":memory:");
  constructor() {
    initTestD1Sqlite(this.sqlite);
  }
  prepare(sql: string) {
    const db = this.sqlite;
    return {
      bind(...params: unknown[]) {
        return {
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
        };
      },
    };
  }
  async batch(statements: any[]) {
    const out: any[] = [];
    for (const s of statements) {
      out.push(await s.run());
    }
    return out;
  }
}

describe("D1McpStore (#6768, migration 0094)", () => {
  it("resolves externalized defaults from environment.config.json when D1 starts empty (zero history migration)", async () => {
    const d1 = new MockD1Database();
    const store = createD1McpStore(d1 as any);
    const cfg = resolveEnvironmentConfig({}).workerSettings.mcp;
    const flags = await store.getRuntimeFlags("tenant-alpha");
    expect(flags).toEqual({
      mcpEnabled: cfg.enabled,
      paperMode: cfg.paperMode,
      liveTradingEnabled: cfg.liveTradingEnabled,
      killSwitchEnabled: cfg.killSwitchEnabled,
    });
  });

  it("persists global and tenant-scoped MCP settings with tenant override precedence", async () => {
    const d1 = new MockD1Database();
    const store = createD1McpStore(d1 as any);

    await store.setSetting(MCP_GLOBAL_SCOPE_ID, MCP_SETTING_KEYS.killSwitchEnabled, "true", {
      updatedBy: "admin",
      nowMs: 1_000,
    });
    await store.setSetting("tenant-alpha", MCP_SETTING_KEYS.liveTradingEnabled, "1", {
      updatedBy: "alice",
      nowMs: 2_000,
    });
    await store.setSetting("tenant-alpha", MCP_SETTING_KEYS.paperMode, "false", {
      updatedBy: "alice",
      nowMs: 2_000,
    });

    const alphaFlags = await store.getRuntimeFlags("tenant-alpha");
    expect(alphaFlags).toEqual({
      mcpEnabled: true,
      paperMode: false,
      liveTradingEnabled: true,
      killSwitchEnabled: true,
    });

    // Updating an existing key upserts cleanly without duplicating rows
    await store.setSetting(MCP_GLOBAL_SCOPE_ID, MCP_SETTING_KEYS.killSwitchEnabled, "false", {
      updatedBy: "admin",
      nowMs: 3_000,
    });
    expect(await store.getSetting(MCP_GLOBAL_SCOPE_ID, MCP_SETTING_KEYS.killSwitchEnabled)).toBe(
      "false",
    );

    const betaFlags = await store.getRuntimeFlags("tenant-beta");
    expect(betaFlags).toEqual({
      mcpEnabled: true,
      paperMode: true,
      liveTradingEnabled: false,
      killSwitchEnabled: false,
    });
  });

  it("enforces fail-closed owner isolation and receipt-hash isolation across MCP jobs", async () => {
    const d1 = new MockD1Database();
    const store = createD1McpStore(d1 as any);

    const aliceJob = await store.submitJob({
      id: "job-alice-1",
      ownerLogin: "alice",
      tenantId: "t-1",
      capability: "mcp.tool",
      toolName: "analyze_stock",
      payload: { symbol: "NVDA" },
      traceparent: "00-11111111111111111111111111111111-2222222222222222-01",
      nowMs: 10_000,
    });
    expect(aliceJob.status).toBe("queued");

    await store.markRunning(aliceJob.id, 10_500);
    await store.completeJob(aliceJob.id, { score: 88, thesis: "bullish" }, 11_000);

    // Owner read succeeds; cross-owner read fails closed (null)
    const readByAlice = await store.getJobForOwner(aliceJob.id, "alice");
    expect(readByAlice?.status).toBe("completed");
    expect(readByAlice?.result).toEqual({ score: 88, thesis: "bullish" });
    expect(await store.getJobForOwner(aliceJob.id, "bob")).toBeNull();
    expect(await store.listJobsForOwner("bob")).toEqual([]);

    // Receipt-gated scanner jobs isolate anonymous x402 buyers from one another
    const receiptA = await mintScannerReceiptToken({
      secret: "test-signing-secret-1",
      payer: "0xBuyerA",
      nowMs: 20_000,
      ttlSeconds: 3600,
    });
    const receiptB = await mintScannerReceiptToken({
      secret: "test-signing-secret-1",
      payer: "0xBuyerB",
      nowMs: 20_000,
      ttlSeconds: 3600,
    });

    const scanA = await store.submitJob({
      id: "scan-a-1",
      ownerLogin: "x402:0xBuyerA",
      receiptHash: receiptA.receiptHash,
      capability: "mcp.scanner",
      toolName: "screen_options",
      payload: { symbols: ["SPY"] },
      nowMs: 20_100,
    });
    await store.failJob(scanA.id, "upstream timeout", 20_500);

    // Buyer A's receipt reads scan-a-1; Buyer B's receipt gets null / empty list
    const byReceiptA = await store.getJobByReceiptHash(scanA.id, receiptA.receiptHash);
    expect(byReceiptA?.status).toBe("failed");
    expect(byReceiptA?.errorText).toBe("upstream timeout");
    expect(await store.getJobByReceiptHash(scanA.id, receiptB.receiptHash)).toBeNull();
    expect(await store.listJobsByReceiptHash(receiptA.receiptHash)).toHaveLength(1);
    expect(await store.listJobsByReceiptHash(receiptB.receiptHash)).toEqual([]);
  });

  it("verifies HMAC-SHA256 scanner receipt tokens and rejects tampered, expired, or secret-less tokens", async () => {
    const secret = "scanner-hmac-secret-6768";
    const minted = await mintScannerReceiptToken({
      secret,
      jobId: "scan-99",
      payer: "0x1234",
      nowMs: 50_000,
      ttlSeconds: 60,
    });

    const ok = await verifyScannerReceiptToken(minted.token, secret, 80_000);
    expect(ok).toEqual({
      valid: true,
      receiptId: minted.receiptId,
      receiptHash: minted.receiptHash,
      jobId: "scan-99",
      payer: "0x1234",
      issuedAtMs: 50_000,
      expiresAtMs: 110_000,
    });

    // Expired at exact boundary (exp <= nowMs)
    const expired = await verifyScannerReceiptToken(minted.token, secret, 110_000);
    expect(expired).toEqual({ valid: false, reason: "expired" });

    // Wrong secret / tampered signature
    const wrongSecret = await verifyScannerReceiptToken(minted.token, "wrong-secret", 80_000);
    expect(wrongSecret).toEqual({ valid: false, reason: "bad_signature" });

    // Missing secret fails closed
    const noSecret = await verifyScannerReceiptToken(minted.token, "", 80_000);
    expect(noSecret).toEqual({ valid: false, reason: "missing_secret" });

    // Malformed token
    const malformed = await verifyScannerReceiptToken("not-a-valid-token", secret, 80_000);
    expect(malformed).toEqual({ valid: false, reason: "malformed" });
  });
});
