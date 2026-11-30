import { describe, expect, it } from "vitest";
import { getTenantAccountBinding, upsertAccountBinding } from "../src/services/accountBindings";
import { MockD1Database } from "./mock-d1";
import type { Env } from "../src/types";

describe("Issue #5983 — OODA account binding context", () => {
  it("resolves only the exact tenant broker, mode, and account type tuple", async () => {
    const env = { AGENT_DB: new MockD1Database() } as unknown as Env;
    await upsertAccountBinding(env, "trader@example.com", {
      broker: "alpaca", mode: "paper", accountType: "options", scope: "tenant", accountId: "PAPER-1234",
    });
    await upsertAccountBinding(env, "trader@example.com", {
      broker: "etrade", mode: "paper", accountType: "options", scope: "tenant", accountId: "ETRADE-9999",
    });

    expect(await getTenantAccountBinding(env, "trader@example.com", {
      broker: "alpaca", mode: "paper", accountType: "options",
    })).toMatchObject({ accountId: "PAPER-1234", broker: "alpaca", mode: "paper" });
    expect(await getTenantAccountBinding(env, "trader@example.com", {
      broker: "alpaca", mode: "live", accountType: "options",
    })).toBeNull();
    expect(await getTenantAccountBinding(env, "trader@example.com", {
      broker: "public", mode: "paper", accountType: "options",
    })).toBeNull();
    expect(await getTenantAccountBinding(env, "trader@example.com", {
      broker: "alpaca", mode: "paper", accountType: "stock",
    })).toBeNull();
  });
});
