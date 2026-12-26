// @vitest-environment node
/**
 * Generated mirrored functional contract (#8711, #8621): cases
 * generated from the quota-identity reconciliation table below —
 * first-run canonical identity, ambiguous identity, absent
 * identity — plus the paid-seam coded-detail contract and the
 * retired flat screener 403 tenant-detail titles (#8564),
 * preserved verbatim.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MockD1Database } from "../../../mock-d1";
import { createD1QuotaPort } from "../../../../src/supra/suprasec/adapters/d1QuotaAdapter";
import {
  checkAndChargeUserRequestQuotaAsync,
  resolveUserRequestQuota,
} from "@supra/sec/throttle/userRequestQuota";
import { submitPaidStockScreenOrNull } from "../../../../src/server/routes/handlers/paidStockScreenSeam";
import { projectScreenerResponse } from "../../../../src/supra/suprares/doors/screenerRoutes";

const read = (p: string) =>
  readFileSync(new URL(`../../../../${p}`, import.meta.url), "utf8");

type Sqlite = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...args: unknown[]): unknown;
    all(...args: unknown[]): Array<Record<string, unknown>>;
  };
};

function freshDb(): { db: MockD1Database; sqlite: Sqlite } {
  const db = new MockD1Database();
  const sqlite = (db as unknown as { sqlite: Sqlite }).sqlite;
  sqlite.exec("PRAGMA foreign_keys=ON");
  return { db, sqlite };
}

function seedUser(
  sqlite: Sqlite,
  tenantId: string,
  userLogin: string,
  internalUserId: string,
): void {
  sqlite
    .prepare(
      "INSERT INTO users (tenant_id,user_login,internal_user_id,created_at) VALUES (?,?,?,?)",
    )
    .run(tenantId, userLogin, internalUserId, new Date().toISOString());
}

async function charge(db: MockD1Database, runId: string) {
  return checkAndChargeUserRequestQuotaAsync({
    port: createD1QuotaPort(db as unknown as D1Database),
    policy: resolveUserRequestQuota({}, null),
    tenantId: "alice",
    userLogin: "alice",
    kind: "screen",
    runId,
  });
}

const IDENTITY_CASES = [
  {
    name: "first-run canonical login tenant reconciles without an alias",
    seed: (sqlite: Sqlite) => seedUser(sqlite, "login:alice", "alice", "u1"),
    charged: true,
  },
  {
    name: "ambiguous canonical identities fail closed",
    seed: (sqlite: Sqlite) => {
      seedUser(sqlite, "login:alice", "alice", "u1");
      seedUser(sqlite, "other-tenant", "alice", "u2");
    },
    charged: false,
  },
  {
    name: "absent canonical identity fails closed, never invented",
    seed: (_sqlite: Sqlite) => {},
    charged: false,
  },
] as const;

describe("quota identity reconciliation (#8711)", () => {
  it.each(IDENTITY_CASES.map((c) => [c.name, c] as const))(
    "%s",
    async (_name, testCase) => {
      const { db, sqlite } = freshDb();
      testCase.seed(sqlite);
      if (testCase.charged) {
        const result = await charge(db, "quota-identity-8711");
        expect(result.charged).toBe(true);
        const users = sqlite
          .prepare(
            "SELECT tenant_id,user_login,internal_user_id FROM users WHERE user_login='alice' ORDER BY tenant_id",
          )
          .all();
        expect(users).toEqual([
          { tenant_id: "alice", user_login: "alice", internal_user_id: "u1" },
          {
            tenant_id: "login:alice",
            user_login: "alice",
            internal_user_id: "u1",
          },
        ]);
        const charges = sqlite
          .prepare(
            "SELECT tenant_id,user_login FROM user_request_quota_charges",
          )
          .all();
        expect(charges.length).toBeGreaterThan(0);
        expect(
          charges.every(
            (row) => row.tenant_id === "alice" && row.user_login === "alice",
          ),
        ).toBe(true);
      } else {
        await expect(charge(db, "quota-identity-8711")).rejects.toThrow(
          /quota unavailable/i,
        );
        const charges = sqlite
          .prepare("SELECT * FROM user_request_quota_charges")
          .all();
        expect(charges).toEqual([]);
      }
    },
  );
});

async function seamWithWorkflowError(message: string): Promise<Response> {
  const { db, sqlite } = freshDb();
  const now = new Date().toISOString();
  try {
    sqlite
      .prepare(
        "INSERT INTO tenants (id, platform_id, name, created_at) VALUES (?,?,?,?)",
      )
      .run("login:alice", "cfagent", "alice", now);
  } catch {
    // Tenant row may already be seeded by the fixture.
  }
  seedUser(sqlite, "login:alice", "alice", "u1");
  sqlite
    .prepare(
      "INSERT INTO agent_commercial_accounts (id,tenant_id,tier,credits_usd,included_runs,updated_at_ms) VALUES (?,?,?,?,?,?)",
    )
    .run("alice", "login:alice", "Free", 0, 0, Date.now());
  const env = {
    MONETIZATION_ENABLED: "true",
    AGENT_DB: db,
    PAYMENT_WORKFLOW: {
      create: async () => {
        throw new Error(message);
      },
      get: async () => {
        throw new Error("not found");
      },
    },
  };
  const res = await submitPaidStockScreenOrNull({
    env: env as never,
    userLogin: "alice",
    checkoutEmail: "",
    spec: {
      source: "market-data",
      provider: "yahoo",
      deliver: false,
      filters: {},
      universe: "NASDAQ100",
      asyncRequested: true,
      delivery: {},
    } as never,
    routeProvider: "yahoo",
    auditType: "market_data.screener.payment_started",
    auditAgent: "research",
    audit: () => {},
  });
  if (!res) throw new Error("seam returned null");
  return res;
}

describe("paid seam coded start detail (#8711)", () => {
  it("non-quota start failure carries payment-workflow code and exact cause", async () => {
    const res = await seamWithWorkflowError("workflow binding exploded");
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("FAILURE_SCREENER_PAYMENT_WORKFLOW_UNAVAILABLE");
    expect(body.detail).toBe("workflow binding exploded");
    expect(String(body.error)).toContain("workflow binding exploded");
  });

  it("quota start failure keeps the quota code and exact cause", async () => {
    const res = await seamWithWorkflowError(
      "User request quota unavailable: Quota identity is unavailable for this tenant user.",
    );
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe("FAILURE_SCREENER_QUOTA_UNAVAILABLE");
    expect(String(body.detail)).toContain("Quota identity is unavailable");
  });
});

describe("screener 403 tenant detail", () => {
  it("projection preserves error-only refusal body (never strips to {})", () => {
    const out = projectScreenerResponse("api_screener_screen_run", {
      error:
        "Tenant mismatch: run tenant must equal the verified account tenant.",
    }) as Record<string, unknown>;
    expect(out.error).toContain("Tenant mismatch");
  });

  it("manual paid-screen callers derive tenant from account, not env default", () => {
    for (const f of [
      "src/server/routes/handlers/paidStockScreenSeam.ts",
      "src/server/routes/handlers/screenerResearch.ts",
      "src/agents/orchestrator/nlqPorts.ts",
    ]) {
      const src = read(f);
      expect(src, f).not.toContain('tenant: { kind: "fixed"');
      expect(src, f).toContain('kind: "account"');
    }
  });

  it("tenant-mismatch 403 carries a named code", () => {
    const src = read("src/server/routes/handlers/paidStockScreenSeam.ts");
    expect(src).toContain('code: "FAILURE_COMMERCIAL_FORBIDDEN"');
  });
});
