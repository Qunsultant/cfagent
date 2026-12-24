/**
 * Issue #5084 (observability S5) — one audit store. #7080 moves
 * the one store to D1.
 *
 * The canonical audit store is the IAAA audit store: the contract in
 * src/data/auditLogPorts.ts, the pure model + single write path
 * recordAuditEvent in src/supra/suprasec/core/audit/iaaaAudit.ts, the wiring
 * createWiredAuditStore in src/supra/suprasec/core/audit/iaaaAuditStore.ts, backed by
 * the D1 `iaaa_audit_events` table (migration 0104) — one store, one
 * substrate, one chain. The DO compositions (flag-OFF atomic client,
 * flag-ON composition root) and the AUDIT_PORTS_ENABLED flag are
 * gone; there is no second composition left to cross-read.
 *
 * NOT a duplicate (recorded in docs/architecture/domains/security/sechub-architecture.md): the #1688 audit REPORT family
 * (src/data/auditReportPorts.ts) projects DIFFERENT events (agent
 * chain lifecycle rows in D1); and the Audit Vault page
 * (?tab=audit-vault) reads the older mas_events table, a third
 * record outside this spec's two layers — its read path needs its
 * own decision (filed out-of-scope, #5264). The canonical audit
 * surface this slice proves is the IAAA Admin Overview Audit events
 * view, which reads the one store.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  createD1AuditDb,
  D1AuditStore,
  ensureIaaaAuditSchema,
} from "@supra/aud";
import { createWiredAuditStore } from "@supra/sec/audit/iaaaAuditStore";
import { classifyAuditFailure, isAuditedSuccess, recordAuditEvent, shouldBlockAction, verifyChain, type CreateIaaaAuditEventInput } from "@supra/sec/audit/iaaaAudit";
import { type AuditStore } from "@supra/sec/audit/iaaaAudit";
import { buildAdminOverview } from "@supra/sec/doors/iaaaAdminOverview";
import { createMemoryMembershipStore, type Membership } from "@supra/sec/authz/authorization";
import type { KvLike } from "@supra/sec/ports/kvResilience";
import type { Env } from "../../../../src/types";
import { MockD1Database } from "../../../mock-d1";

const NOW = 1792660000000;
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";

function validInput(
  overrides: Partial<CreateIaaaAuditEventInput> = {},
): CreateIaaaAuditEventInput {
  return {
    timestamp: NOW,
    type: "role.grant",
    actorPrincipalId: ADMIN_ID,
    actorType: "human",
    initiatingPrincipalId: ADMIN_ID,
    tenantId: "primary",
    correlationId: "corr-5084",
    action: "role:assign",
    decision: "allow",
    policyVersion: "iaaa-audit-1",
    outcome: "succeeded",
    ...overrides,
  };
}

function platformAdminMembership(): Membership {
  return {
    membershipId: "m-admin-5084",
    internalUserId: ADMIN_ID,
    tenantId: "primary",
    roleBindings: [
      {
        role: "platform-admin",
        scope: "platform",
        grantedBy: "system:bootstrap-genesis",
      },
    ],
    createdBy: "system:bootstrap",
    createdAtMs: NOW - 1000,
  };
}

function mapKv(): KvLike {
  const store = new Map<string, string>();
  return {
    get: async (key) => store.get(key) ?? null,
    put: async (key, value) => {
      store.set(key, value);
    },
    delete: async (key) => {
      store.delete(key);
    },
  };
}

async function freshD1() {
  const d1 = new MockD1Database();
  const db = createD1AuditDb(d1 as unknown as D1Database);
  await ensureIaaaAuditSchema(db);
  return { d1, db };
}

describe("S5 single-sourcing (structural pin, D1 — #7080)", () => {
  const iaaaStoreSrc = readFileSync(
    new URL("../../../../src/supra/suprasec/core/audit/iaaaAuditStore.ts", import.meta.url),
    "utf8",
  );
  const d1AdapterSrc = readFileSync(
    new URL("../../../../src/supra/supraaud/adapters/d1AuditAdapter.ts", import.meta.url),
    "utf8",
  );

  it("the security layer no longer speaks the audit-append op itself", () => {
    expect(iaaaStoreSrc).not.toContain('op: "audit-append"');
  });

  it("the security layer wires the D1 audit store, unconditionally", () => {
    expect(iaaaStoreSrc).toContain("D1AuditStore");
    expect(iaaaStoreSrc).toContain("createD1AuditDb");
  });

  it("no audit code references the deleted session-store binding", () => {
    expect(iaaaStoreSrc).not.toMatch(/SESSION[_]STORE/);
    expect(d1AdapterSrc).not.toMatch(/SESSION[_]STORE/);
  });

  it("exactly one production implementation owns the canonical table", () => {
    expect(d1AdapterSrc).toContain("iaaa_audit_events");
  });
});

describe("one store on D1", () => {
  it("an event written via the wired store reads via a direct D1 store (and vice versa)", async () => {
    const { d1, db } = await freshD1();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const wired = createWiredAuditStore(env);
    const direct = new D1AuditStore(db);

    const r1 = await recordAuditEvent(
      wired,
      validInput({ correlationId: "corr-wired-to-direct" }),
    );
    expect(r1.ok).toBe(true);
    const listedDirect = await direct.list();
    expect(listedDirect.map((e) => e.correlationId)).toContain(
      "corr-wired-to-direct",
    );
    expect(await verifyChain(listedDirect)).toBe(true);

    const r2 = await recordAuditEvent(
      direct,
      validInput({ correlationId: "corr-direct-to-wired" }),
    );
    expect(r2.ok).toBe(true);
    const listedWired = await wired.list();
    expect(listedWired.map((e) => e.correlationId)).toContain(
      "corr-direct-to-wired",
    );
    expect(listedWired).toHaveLength(2);
    expect(await verifyChain(listedWired)).toBe(true);
  });

  it("createWiredAuditStore serves one store with or without the removed flag", async () => {
    const { d1 } = await freshD1();
    const env = {
      AGENT_DB: d1 as unknown as D1Database,
      AUDIT_PORTS_ENABLED: "1",
    } as unknown as Env;
    const store = createWiredAuditStore(env);

    const r = await recordAuditEvent(
      store,
      validInput({ correlationId: "corr-flag" }),
    );
    expect(r.ok).toBe(true);
    const listed = await store.list();
    expect(listed.map((e) => e.correlationId)).toContain("corr-flag");
    expect(await verifyChain(listed)).toBe(true);
  });
});

describe("the canonical audit surface reads the one store", () => {
  it("an event written once via recordAuditEvent appears in the Admin Overview Audit events view", async () => {
    const { d1 } = await freshD1();
    const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
    const store = createWiredAuditStore(env);

    const result = await recordAuditEvent(
      store,
      validInput({ correlationId: "corr-overview" }),
    );
    expect(result.ok).toBe(true);

    const membershipStore = createMemoryMembershipStore();
    await membershipStore.put(platformAdminMembership());
    const overview = await buildAdminOverview(
      {
        membershipStore,
        auditStore: store,
        kv: mapKv(),
        tenantId: "primary",
        nowMs: NOW,
      },
      { callerInternalUserId: ADMIN_ID },
    );
    expect(overview.allowed).toBe(true);
    if (overview.allowed) {
      expect(
        overview.recentAuditEvents.map((e) => e.correlationId),
      ).toContain("corr-overview");
      expect(overview.recentAuditEvents[0].action).toBe("role:assign");
    }
  });
});

describe("audit-before-allow is preserved", () => {
  it("a failed audit write is visible data and blocks a consequential action", async () => {
    // No backend at all is now a configuration error at the
    // factory: an unbound AGENT_DB throws instead of returning
    // a store that fails visible.
    expect(() => createWiredAuditStore({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );

    // A store that fails the write still reports ok:false data.
    const failing: AuditStore = {
      append: async () => {
        throw new Error("store unavailable");
      },
      list: async () => [],
      appendAtomic: async () => ({
        ok: false as const,
        code: "AUDIT_WRITE_FAILED" as const,
        error: "audit event could not be recorded",
      }),
    };
    const result = await recordAuditEvent(failing, validInput());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("AUDIT_WRITE_FAILED");

    expect(classifyAuditFailure("consequential", true)).toEqual({
      action: "block",
      reason: "AUDIT_REQUIRED_FOR_CONSEQUENTIAL_ACTION",
      blocked: true,
    });
    expect(shouldBlockAction("consequential", true)).toBe(true);
    expect(shouldBlockAction("non-consequential", true)).toBe(false);
    expect(
      isAuditedSuccess({
        decision: "allow",
        outcome: "succeeded",
        auditRecorded: false,
      }),
    ).toBe(false);
    expect(
      isAuditedSuccess({
        decision: "allow",
        outcome: "succeeded",
        auditRecorded: true,
      }),
    ).toBe(true);
  });
});
