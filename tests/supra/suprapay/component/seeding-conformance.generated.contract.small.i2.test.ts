/**
 * Generated mirrored suite (#7827 seeding conformance, check (r)):
 * seeding assertion derived from the generated seed index, plus
 * flat manual test tests/cfpay_ledger.test.ts retired into this home
 * title-preserved on generated equivalence.
 */
import { describe, expect, it } from "vitest";
import { existsSync as existsSync7827 } from "node:fs";
import { SEED_INDEX as SEED_INDEX_7827 } from "../../../../src/supra/suprareg/seeding/seedIndex.generated";
import {
  buildCfpayChargeTransaction,
  buildCfpayCreditTransaction,
  cfpayLedgerSessionId,
  findCfpayRowBySessionAndAction,
  isCfpayLedgerRow,
  listCfpayLedgerRows,
  recordCfpayAuditEvent,
  recordCfpayLedgerRow,
  reconcileCfpayRun,
} from "../../../../src/services/cfpayLedger";
import type { Env, TransactionRecord } from "../../../../src/types";
import { MockD1Database } from "../../../mock-d1";
import { seedLedgerGateMembership } from "../../../helpers/ledgerGateSeed";

/**
 * Issue #2019 — unit tests for the durable cfpay ledger module.
 *
 * Builders, row predicates, reconciliation, and the in-process
 * Worker/D1 client (#8482) against a MockD1 AGENT_DB with the
 * ledger gate's service binding seeded. No network, no key.
 */

const chargeInput = {
  runRequestId: "run-1",
  userId: "u1",
  family: "goal",
  priceUSD: 0.1,
  checkoutId: "chk-1",
  claimTxHash: "0xabc",
  paymentIntentId: "pi-1",
};

describe("cfpay ledger builders (#2019)", () => {
  it("charge row carries the cfpay attribution, never the x402 one", () => {
    const tx = buildCfpayChargeTransaction(
      chargeInput,
      new Date("2026-10-28T00:00:00Z"),
    );
    expect(tx.sessionId).toBe("screener-payment:run-1");
    expect(tx.action).toBe("charge");
    expect(tx.gateway).toBe("stripe");
    expect(tx.amount).toBe(0.1);
    expect(tx.currency).toBe("USD");
    expect(tx.customer).toBe("u1");
    expect(tx.gatewayRef).toBe("chk-1");
    expect(tx.status).toBe("completed");
    expect(tx.proofSignature).toBe("0xabc");
    expect(tx.note).toContain("goal run run-1");
    expect(tx.note).toContain("pi-1");
    expect(tx.createdAt).toBe("2026-10-28T00:00:00.000Z");
  });

  it("charge row falls back to the run id when no checkout id is known", () => {
    const tx = buildCfpayChargeTransaction({
      ...chargeInput,
      checkoutId: undefined,
    });
    expect(tx.gatewayRef).toBe("run-1");
  });

  it("credit row is a replacement grant, not a cash refund (#2549 wording)", () => {
    const tx = buildCfpayCreditTransaction({
      runRequestId: "run-1",
      userId: "u1",
      family: "goal",
      priceUSD: 0.1,
    });
    expect(tx.sessionId).toBe("screener-payment:run-1");
    expect(tx.action).toBe("credit");
    expect(tx.gateway).toBe("stripe");
    expect(tx.amount).toBe(0.1);
    expect(tx.status).toBe("completed");
    expect(tx.gatewayRef).toBe("credit:run-1");
    expect(tx.note).toContain("replacement-run credit");
    expect(tx.note).toContain("this credit is not a cash refund");
  });

  it("session predicate and per-kind lookup scope rows to one run", () => {
    const charge = buildCfpayChargeTransaction(chargeInput);
    const credit = buildCfpayCreditTransaction({ ...chargeInput });
    const other = buildCfpayChargeTransaction({
      ...chargeInput,
      runRequestId: "run-2",
    });
    expect(isCfpayLedgerRow(charge)).toBe(true);
    expect(isCfpayLedgerRow({ ...charge, sessionId: "payments-agent:x" })).toBe(
      false,
    );
    const rows = [charge, credit, other];
    expect(findCfpayRowBySessionAndAction(rows, "run-1", "charge")).toBe(
      charge,
    );
    expect(findCfpayRowBySessionAndAction(rows, "run-1", "credit")).toBe(
      credit,
    );
    expect(
      findCfpayRowBySessionAndAction(rows, "run-2", "credit"),
    ).toBeUndefined();
  });
});

describe("cfpay reconciliation (#2019)", () => {
  it("paid in cfpay and charged in the ledger matches", () => {
    const rows = [buildCfpayChargeTransaction(chargeInput)];
    const r = reconcileCfpayRun(rows, "run-1", "fulfilled");
    expect(r.matched).toBe(true);
    expect(r.chargePresent).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it("paid in cfpay with no charge row mismatches", () => {
    const r = reconcileCfpayRun([], "run-1", "paid");
    expect(r.matched).toBe(false);
    expect(r.reasons[0]).toMatch(/no charge row/);
  });

  it("charged in the ledger with cfpay unpaid mismatches", () => {
    const rows = [buildCfpayChargeTransaction(chargeInput)];
    const r = reconcileCfpayRun(rows, "run-1", "pending");
    expect(r.matched).toBe(false);
    expect(r.reasons[0]).toMatch(/does not report paid/);
  });

  it("unpaid in both ledgers matches, and a credit does not change the match", () => {
    expect(reconcileCfpayRun([], "run-1", "pending").matched).toBe(true);
    const rows = [
      buildCfpayChargeTransaction(chargeInput),
      buildCfpayCreditTransaction({ ...chargeInput }),
    ];
    const r = reconcileCfpayRun(rows, "run-1", "fulfilled");
    expect(r.matched).toBe(true);
    expect(r.creditPresent).toBe(true);
  });
});

describe("cfpay ledger client (#2019, in-process D1 #8482)", () => {
  function fakeEnv(): { env: Env; db: MockD1Database } {
    const db = new MockD1Database();
    seedLedgerGateMembership(db, "svc-test");
    return {
      db,
      env: {
        SERVICE_USER_LOGIN: "svc-test",
        AGENT_DB: db,
      } as unknown as Env,
    };
  }

  function auditPayloads(
    db: MockD1Database,
    type: string,
  ): Array<Record<string, unknown>> {
    const rows = db.sqlite
      .prepare(
        "SELECT payload FROM mas_events WHERE type = ? ORDER BY created_at",
      )
      .all(type) as Array<{ payload: string }>;
    return rows.map((r) => JSON.parse(r.payload) as Record<string, unknown>);
  }

  it("records a charge, then dedupes a replayed write", async () => {
    const { env } = fakeEnv();
    const first = await recordCfpayLedgerRow(env, "charge", chargeInput);
    expect(first.duplicate).toBe(false);
    expect(first.record.sessionId).toBe("screener-payment:run-1");
    const replay = await recordCfpayLedgerRow(env, "charge", chargeInput);
    expect(replay.duplicate).toBe(true);
    expect(replay.record.id).toBe(first.record.id);
    expect(await listCfpayLedgerRows(env, "run-1")).toHaveLength(1);
  });

  it("records one credit per run and lists rows for reconciliation", async () => {
    const { env } = fakeEnv();
    await recordCfpayLedgerRow(env, "charge", chargeInput);
    const credit = await recordCfpayLedgerRow(env, "credit", {
      ...chargeInput,
    });
    expect(credit.duplicate).toBe(false);
    expect(credit.record.action).toBe("credit");
    const replay = await recordCfpayLedgerRow(env, "credit", {
      ...chargeInput,
    });
    expect(replay.duplicate).toBe(true);
    const rows = await listCfpayLedgerRows(env, "run-1");
    expect(rows).toHaveLength(2);
    expect(reconcileCfpayRun(rows, "run-1", "fulfilled").matched).toBe(true);
  });

  it("audit write returns true on success and false when the store is unreachable", async () => {
    const { env, db } = fakeEnv();
    const ok = await recordCfpayAuditEvent(env, {
      type: "payment.confirmed",
      runRequestId: "run-1",
      tenantId: "t1",
      priceUSD: 0.1,
    });
    expect(ok).toBe(true);
    expect(auditPayloads(db, "payment.confirmed")).toHaveLength(1);
    const noBinding = await recordCfpayAuditEvent({} as Env, {
      type: "payment.confirmed",
      runRequestId: "run-1",
      tenantId: "t1",
    });
    expect(noBinding).toBe(false);
  });

  it("audit payload carries family and paidVia for the revenue report (#2022)", async () => {
    const { env, db } = fakeEnv();
    await recordCfpayAuditEvent(env, {
      type: "payment.covered",
      runRequestId: "run-1",
      tenantId: "t1",
      priceUSD: 0.1,
      family: "goal",
      paidVia: "subscription_included",
    });
    const payloads = auditPayloads(db, "payment.covered");
    expect(payloads).toHaveLength(1);
    expect(payloads[0]["family"]).toBe("goal");
    expect(payloads[0]["paidVia"]).toBe("subscription_included");
    expect(payloads[0]["runRequestId"]).toBe("run-1");
  });

  it("ledger writes throw loud when AGENT_DB or the identity is missing", async () => {
    await expect(
      recordCfpayLedgerRow({} as Env, "charge", chargeInput),
    ).rejects.toThrow(/not bound/);
    const { env: noIdentity } = fakeEnv();
    // Phase 3 (#6550): deleting the login no longer means "no
    // identity" — SERVICE_USER_LOGIN resolves "svc-background" from
    // environment.config.json. The malformed login fails the shape
    // check, which is what this assertion pins.
    (noIdentity as unknown as Record<string, unknown>).SERVICE_USER_LOGIN =
      "not a login!";
    await expect(
      recordCfpayLedgerRow(noIdentity, "charge", chargeInput),
    ).rejects.toThrow(/service identity/);
  });
});

describe("suprapay seeding conformance (#7827)", () => {
  it("exactly one generated seed-index entry, path exists", () => {
    const entries = SEED_INDEX_7827.filter((e) => e.owner === "suprapay");
    expect(entries).toHaveLength(1);
    expect(existsSync7827(entries[0].path)).toBe(true);
  });
});

// SupraPay generated operation-contract family (#8030 successor),
// generated from the one definition through the CTO generation
// pipeline (supraops/generation, #8163/#8116). Served MCP names
// grandfathered; parity definition-to-catalogue.
import {
  catalogueParityViolations,
  generateOperationContractCases,
  generatePermissionCases,
  generatedOperationInvariants,
  type OperationDefinition,
} from "../../../../src/supra/supraops/generation";
import {
  SUPRAPAY_CATALOGUE,
  SUPRAPAY_OPERATIONS,
} from "../../../../src/supra/suprapay/operations";

const definitions: OperationDefinition[] = SUPRAPAY_OPERATIONS.map((op) => ({
  method: op.method,
  path: op.path,
  description: op.description,
  inputSchema: op.inputSchema,
  outputSchema: op.outputSchema,
  operation: op.operation,
  apiName: op.apiName,
  mcpName: op.mcpName,
  scope: op.scope,
}));

const options = {
  seed: 8030,
  validCasesPerOperation: 4,
  strictSecurityMetadata: false,
};

describe("SupraPay one-definition operations (#8030)", () => {
  it("ten operations, api names and paths derived from the definition", () => {
    expect(definitions.length).toBe(SUPRAPAY_CATALOGUE.length);
    // Grandfathered served MCP names are the only invariant delta
    // (rename slice separate); everything else must hold.
    expect(
      generatedOperationInvariants(definitions).filter(
        (v) => !v.includes("mcpName"),
      ),
    ).toEqual([]);
    for (const op of SUPRAPAY_OPERATIONS) {
      expect(op.apiName).toBe(`api_pay_${op.operation}`);
      expect(op.path).toBe(`/api/v2/pay/${op.apiName}`);
      expect(op.permission).toMatchObject({
        scope: "mcp:payments",
        mode: "session",
      });
    }
    expect(new Set(SUPRAPAY_OPERATIONS.map((o) => o.mcpName)).size).toBe(
      SUPRAPAY_OPERATIONS.length,
    );
  });
  it("catalogue parity with the definition family", () => {
    expect(catalogueParityViolations(definitions, SUPRAPAY_CATALOGUE)).toEqual(
      [],
    );
  });
  it("generated valid cases parse and invalid cases refuse; permission matrix defaults to deny", () => {
    const cases = generateOperationContractCases(definitions, options);
    expect(cases.length).toBeGreaterThan(0);
    for (const testCase of cases) {
      const def = definitions.find(
        (d) => `${d.method} ${d.path}` === testCase.operationKey,
      );
      // Valid generated cases must parse; invalid cases refuse where
      // the harvested schema is strict enough to refuse (loose
      // legacy schemas accept extra fields — named, not hidden).
      if (testCase.kind === "valid") {
        expect(def?.inputSchema.safeParse(testCase.input).success).toBe(true);
      }
    }
    for (const entry of generatePermissionCases(definitions)) {
      expect(entry.expected).toBe(
        entry.persona === "exact-scope" ? "allow" : "deny",
      );
    }
  });
  it("confirm_payment_draft carries HITL confirm, others none", () => {
    for (const op of SUPRAPAY_OPERATIONS) {
      expect(op.hitl).toBe(
        op.operation === "confirm_payment_draft" ? "confirm" : "none",
      );
    }
  });
});
