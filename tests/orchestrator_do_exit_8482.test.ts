/**
 * Issue #8482 (OrchestratorAgent DO exit, payments leg) — the
 * ledger/audit/meter clients dispatch in-process in the Worker
 * over D1. Pins:
 * - budget-state reads the D1 ledger under Worker invocation
 *   (no getOrm dep): the getWorkerSafeOrm bug derived state
 *   from [] and BudgetGuard saw zero spend.
 * - recordMeterUsageEvent writes usage_events in-process,
 *   dedupes a retried receipt, and fails closed without a
 *   service identity or AGENT_DB.
 * - ledger clients fail loud with AGENT_DB unbound instead of
 *   recording into the handler's empty-ORM stub.
 */
import { describe, expect, it } from "vitest";
import {
  fetchLedgerBudgetState,
  listLedgerPayments,
  recordLedgerPayment,
} from "../src/payments/ledger";
import { recordMeterUsageEvent } from "../src/services/cfpayLedger";
import type { Env } from "../src/types";
import { MockD1Database } from "./mock-d1";
import { seedLedgerGateMembership } from "./helpers/ledgerGateSeed";

function ledgerEnv(): { env: Env; db: MockD1Database } {
  const db = new MockD1Database();
  seedLedgerGateMembership(db, "svc-test");
  return {
    db,
    env: { SERVICE_USER_LOGIN: "svc-test", AGENT_DB: db } as unknown as Env,
  };
}

describe("payments ledger in-process Worker/D1 (#8482)", () => {
  it("budget-state derives spend from D1 with no getOrm dep (Worker invocation)", async () => {
    const { env } = ledgerEnv();
    const { record, duplicate } = await recordLedgerPayment(env, {
      agentId: "agent-1",
      operation: "search.query",
      amountCents: 250,
      idempotencyKey: "key-8482",
    });
    expect(duplicate).toBe(false);
    expect(record.amountCents).toBe(250);

    const state = await fetchLedgerBudgetState(env, "agent-1");
    expect(state.seenKeys).toContain("key-8482");
    expect(state.dailySpend).toHaveLength(1);
    expect(state.dailySpend[0][0]).toBe("agent-1");
    expect(state.dailySpend[0][2]).toBe(250);

    const payments = await listLedgerPayments(env, 10);
    expect(payments.map((p) => p.idempotencyKey)).toEqual(["key-8482"]);
  });

  it("fails loud when AGENT_DB is unbound — never records into the void", async () => {
    const env = { SERVICE_USER_LOGIN: "svc-test" } as unknown as Env;
    await expect(
      recordLedgerPayment(env, {
        agentId: "agent-1",
        operation: "search.query",
        amountCents: 100,
        idempotencyKey: "key-unbound",
      }),
    ).rejects.toThrow(/AGENT_DB.*not bound/);
    await expect(fetchLedgerBudgetState(env)).rejects.toThrow(/not bound/);
  });

  it("meter usage writes in-process, dedupes the receipt, fails closed unbound", async () => {
    const { env, db } = ledgerEnv();
    const usage = {
      receiptId: "rcpt-8482",
      protocol: "stripe" as const,
      userLogin: "alice",
      priceUSD: 0.1,
      tenantId: "tenant-a",
    };
    expect(await recordMeterUsageEvent(env, usage)).toEqual({ duplicate: false });
    expect(await recordMeterUsageEvent(env, usage)).toEqual({ duplicate: true });
    const rows = db.sqlite
      .prepare("SELECT id, category FROM usage_events WHERE id = ?")
      .all("use_rcpt-8482") as Array<{ id: string; category: string }>;
    expect(rows).toEqual([{ id: "use_rcpt-8482", category: "saga" }]);

    await expect(
      recordMeterUsageEvent({ SERVICE_USER_LOGIN: "svc-test" } as unknown as Env, usage),
    ).rejects.toThrow(/meter usage record failed/);
    await expect(
      recordMeterUsageEvent(
        { SERVICE_USER_LOGIN: "not a login!", AGENT_DB: db } as unknown as Env,
        usage,
      ),
    ).rejects.toThrow(/service identity/);
  });
});
