/**
 * Issue #2860 (15-factor re-audit, Factor 10 Dev/Prod Parity) —
 * real-SQLite-backed fixtures for the claims/suppression stores.
 *
 * #7530 DO-exit: the DO-SQLite claims stores
 * (createSqlDeliverySuppressionStore, createSqlStageClaimStore)
 * are deleted; production wires the D1 stores
 * (createSupraPubSuppressor over mas_delivery_claims,
 * createD1StageClaimStore over mas_stage_claims). This file runs
 * those stores against real SQLite via FakeD1Database — the
 * stores' exact SQL through the D1 statement shape, no mock
 * interpreter in between.
 *
 * What this proves that MockSqlStorage suites cannot:
 *  - the (run_id, destination) PRIMARY KEY is a real uniqueness
 *    constraint, not a mock Map key — a raw duplicate INSERT
 *    throws (#6117);
 *  - a claim written by one store instance is visible to a
 *    second instance over the same database (cross-instance
 *    suppression, the Factor 6/9 property).
 */
import { describe, it, expect } from "vitest";
import { createD1StageClaimStore } from "../src/data/stageClaimsStore";
import { createSupraPubSuppressor } from "@supra/pub";
import { FakeD1Database } from "./helpers/fakeD1";

describe("delivery suppression store on D1 (#2860 Factor 10, #7530)", () => {
  it("claim / already-claimed / release through the real table", async () => {
    const db = new FakeD1Database();
    const suppressor = createSupraPubSuppressor({ AGENT_DB: db });
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(false);
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(true);
    expect(await suppressor.wasClaimed("run-1", "email")).toBe(false);
    await suppressor.release("run-1", "slack");
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(false);
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    await suppressor.release("run-1", "slack");
    expect(await suppressor.wasClaimed("run-1", "slack")).toBe(false);
  });

  it("the same run to a different destination is not suppressed", async () => {
    const db = new FakeD1Database();
    const suppressor = createSupraPubSuppressor({ AGENT_DB: db });
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    expect(await suppressor.tryClaim("run-1", "email:ops@example.com")).toBe(true);
    expect(await suppressor.tryClaim("run-2", "slack")).toBe(true);
  });

  it("a duplicate claim row is a real PRIMARY KEY constraint, not a mock Map key", async () => {
    const db = new FakeD1Database();
    const suppressor = createSupraPubSuppressor({ AGENT_DB: db });
    expect(await suppressor.tryClaim("run-1", "slack")).toBe(true);
    // tryClaim itself is INSERT OR IGNORE (a re-claim is a no-op,
    // never a throw); the raw duplicate INSERT proves the table
    // carries a real uniqueness constraint underneath.
    expect(() =>
      db.sqlite
        .prepare(
          `INSERT INTO mas_delivery_claims (run_id, destination, claimed_at) VALUES (?, ?, ?)`,
        )
        .run("run-1", "slack", new Date().toISOString()),
    ).toThrow(/UNIQUE constraint failed/);
  });

  it("a second store instance over the same database still suppresses", async () => {
    const db = new FakeD1Database();
    const first = createSupraPubSuppressor({ AGENT_DB: db });
    expect(await first.tryClaim("run-9", "slack")).toBe(true);
    const second = createSupraPubSuppressor({ AGENT_DB: db });
    expect(await second.tryClaim("run-9", "slack")).toBe(false);
    expect(await second.wasClaimed("run-9", "slack")).toBe(true);
    expect(await second.tryClaim("run-9", "webhook")).toBe(true);
  });

  it("fails closed without AGENT_DB", () => {
    expect(() => createSupraPubSuppressor({})).toThrow(/requires AGENT_DB/);
  });
});

describe("stage claim store on D1 (#2860 Factor 10, #7530)", () => {
  it("claim / has / release through the real table", async () => {
    const db = new FakeD1Database();
    const claims = createD1StageClaimStore(db as never);
    const key = "run-1::generate:pdf";
    expect(await claims.has(key)).toBe(false);
    await claims.add(key);
    expect(await claims.has(key)).toBe(true);
    await claims.add(key);
    expect(await claims.has(key)).toBe(true);
    await claims.delete?.(key);
    expect(await claims.has(key)).toBe(false);
  });

  it("claims are scoped per (run, stage): another run or stage is not claimed", async () => {
    const db = new FakeD1Database();
    const claims = createD1StageClaimStore(db as never);
    await claims.add("run-1::generate:pdf");
    expect(await claims.has("run-1::generate:xlsx")).toBe(false);
    expect(await claims.has("run-2::generate:pdf")).toBe(false);
  });

  it("a second store instance still suppresses a redelivered stage message", async () => {
    const db = new FakeD1Database();
    const first = createD1StageClaimStore(db as never);
    await first.add("run-9::generate:pdf");
    expect(await first.has("run-9::generate:pdf")).toBe(true);
    const second = createD1StageClaimStore(db as never);
    expect(await second.has("run-9::generate:pdf")).toBe(true);
    expect(await second.has("run-9::generate:xlsx")).toBe(false);
  });

  it("fails closed without AGENT_DB", () => {
    expect(() => createD1StageClaimStore(undefined)).toThrow(
      /STAGE_CLAIMS_D1_UNBOUND/,
    );
  });
});
