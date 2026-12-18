// @vitest-environment node
/**
 * Issue #7143 (#6803 Proposals family) — grant proposals,
 * access requests, bootstrap proposals, policy proposals,
 * and permission denials on D1: the only proposals store.
 *
 * TDD Red: this suite names the D1 contract before the
 * implementation exists. It runs against an in-memory SQLite
 * double (the shared tests/mock-d1.ts MockD1Database) through
 * the repo's D1 adapter pattern (createDrizzleD1Db +
 * applyMigrations + a versioned migration constant).
 *
 * Contract under test:
 *  - Migration 0106 creates iaaa_grant_proposals,
 *    iaaa_access_requests, iaaa_bootstrap_proposals,
 *    iaaa_policy_proposals, iaaa_permission_denials and
 *    the Drizzle schema mapping agrees with its DDL (drift
 *    pin: if they drift, the migration wins and this test is
 *    the alarm).
 *  - Grant proposals over D1: propose → get → listPending →
 *    confirm round-trip through the D1 adapter, the
 *    second-approver rule (self-confirm refused), and an
 *    unknown key fails closed.
 *  - Access requests over D1: create → get → list → decide
 *    round-trip, ALREADY_PENDING on a second pending
 *    request, and recordApprover counts distinct approvers.
 *  - Bootstrap proposals over D1: create → put → get →
 *    list-raw-entries round-trip, approve/reject through the
 *    pure workflow, and the listing surfaces every proposal.
 *  - Policy proposals over D1: create → put → get →
 *    approve → promote round-trip, the active snapshot
 *    get/put on the sentinel row, and the listing surfaces
 *    proposals under their record keys and the sentinel
 *    under the active key (the route's skip works).
 *  - Permission denials over D1: put → getByUser → clear
 *    round-trip, idempotent by (user, tenant, permission),
 *    and an unknown key fails closed.
 *  - One store: a proposal written through the family kv
 *    reads identically through a fresh direct adapter on
 *    the same D1, and vice versa.
 *  - Wired factories throw on an unbound AGENT_DB (a
 *    configuration error, never a DO fallback).
 *  - Audit: a proposal decision recorded through
 *    recordAuditEvent lands in the canonical D1 audit store
 *    (the routes audit proposal transitions through the
 *    same store, #7080).
 */
import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import {
  createD1AccessRequestKv,
  createD1BootstrapProposalKv,
  createD1GrantProposalKv,
  createD1PermissionDenialKv,
  createD1PolicyProposalKv,
  createD1ProposalsDb,
  createD1ProposalsKv,
  ensureIaaaProposalsSchema,
  listD1BootstrapProposalEntries,
  listD1PolicyProposalEntries,
} from "../src/data/d1ProposalsAdapter";
import {
  DRIZZLE_MIGRATIONS,
  applyMigrations,
  type MigrationDb,
} from "../src/data/migrationRunner.deprecated";
import { externalTableSql } from "../src/data/externalDdl";
import {
  iaaaAccessRequests,
  iaaaBootstrapProposals,
  iaaaGrantProposals,
  iaaaPermissionDenials,
  iaaaPolicyProposals,
} from "../src/data/drizzleSchema";
import { createD1AuditDb, ensureIaaaAuditSchema } from "../src/data/d1AuditAdapter";
import { createWiredAuditStore } from "@supra/sec/audit/iaaaAuditStore";
import { recordAuditEvent, type CreateIaaaAuditEventInput } from "@supra/sec/audit/iaaaAudit";
import { createGrantProposalStore, resolveAdminGrantProposal } from "@supra/sec/membership/grantProposals";
import { createAccessRequestStore } from "@supra/sec/membership/iaaaAccessRequests";
import { approveBootstrapProposal, createBootstrapProposal, createKvBootstrapProposalStore, rejectBootstrapProposal } from "@supra/sec/membership/bootstrapProposals";
import { approveProposal, createKvPolicyProposalStore, createProposal, promoteProposal } from "@supra/sec/authz/policyProposals";
import { type PolicySnapshot } from "@supra/sec/authz/authorization";
import { getCompiledPolicySnapshot as compiledSnapshot } from "@supra/sec/authz/authorization";
import { createKvPermissionDenialStore } from "@supra/sec/authz/iaaaPermissionDenialStore";
import { wiredAccessRequestStore, wiredPermissionDenialStore } from "@supra/sec/sessions/session";
import { createD1FamilyKvForEnv } from "@supra/sec/adapters/d1GenesisMarkerKv";
import type { Env } from "../src/types";
import type { PermissionDenial } from "@supra/sec/authz/authorization";
import { MockD1Database } from "./mock-d1";

const TENANT = "primary";
const T0 = Date.parse("2026-12-03T12:00:00.000Z");
const ADMIN_1 = "admin-1-7143";
const ADMIN_2 = "admin-2-7143";
const MEMBER_1 = "member-1-7143";
const BOOTSTRAP_ID = `v1:${"a".repeat(64)}`;

async function freshDb() {
  const d1 = new MockD1Database();
  const db = createD1ProposalsDb(d1 as unknown as D1Database);
  await ensureIaaaProposalsSchema(db);
  return { d1, db };
}

function proposalsEnv(d1: MockD1Database): Env {
  return { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
}

function withGrantRemoved(
  snapshot: PolicySnapshot,
  role: string,
  permission: string,
): PolicySnapshot {
  const grants = { ...snapshot.roleGrants } as Record<string, readonly string[]>;
  grants[role] = (grants[role] as readonly string[]).filter((p) => p !== permission);
  return { ...snapshot, roleGrants: grants as PolicySnapshot["roleGrants"] };
}

function auditInput(
  action: string,
  timestamp: number,
): CreateIaaaAuditEventInput {
  return {
    timestamp,
    type: "iaaa.grant",
    actorPrincipalId: ADMIN_1,
    actorType: "human",
    initiatingPrincipalId: ADMIN_1,
    tenantId: TENANT,
    correlationId: `corr-${action}`,
    action,
    decision: "allow",
    policyVersion: "iaaa-audit-1",
    outcome: "succeeded",
  };
}

describe("proposals family on D1 (#7143)", () => {
  it("migration 0106 creates the five tables and the Drizzle schema agrees with its DDL", async () => {
    const { db } = await freshDb();
    // The migration applied without error (ensure is idempotent).
    await ensureIaaaProposalsSchema(db);
    // Drift pin: the Drizzle mapping and the migration DDL agree on columns.
    expect(Object.keys(getTableColumns(iaaaGrantProposals)).sort()).toEqual([
      "createdAtMs",
      "granteeInternalUserId",
      "id",
      "proposerInternalUserId",
      "recordJson",
      "status",
      "tenantId",
    ]);
    expect(Object.keys(getTableColumns(iaaaAccessRequests)).sort()).toEqual([
      "createdAtMs",
      "id",
      "recordJson",
      "requesterInternalUserId",
      "status",
      "tenantId",
    ]);
    expect(Object.keys(getTableColumns(iaaaBootstrapProposals)).sort()).toEqual([
      "action",
      "createdAtMs",
      "id",
      "identifier",
      "proposer",
      "recordJson",
      "status",
    ]);
    expect(Object.keys(getTableColumns(iaaaPolicyProposals)).sort()).toEqual([
      "createdAtMs",
      "id",
      "proposer",
      "recordJson",
      "status",
    ]);
    expect(Object.keys(getTableColumns(iaaaPermissionDenials)).sort()).toEqual([
      "deniedAtMs",
      "deniedBy",
      "id",
      "internalUserId",
      "permission",
      "recordJson",
      "tenantId",
    ]);
    expect(DRIZZLE_MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(externalTableSql("iaaa_grant_proposals")).toContain("iaaa_grant_proposals");
    // applyMigrations records the migration hashes exactly once.
    const applied = await applyMigrations(db as unknown as MigrationDb);
    expect(applied).toEqual([]);
  });

  it("grant proposals over D1: propose → confirm → listPending, second-approver rule, unknown key fails closed", async () => {
    const { d1, db } = await freshDb();
    const kv = createD1GrantProposalKv(db);
    const store = createGrantProposalStore(kv);
    const resolved = await resolveAdminGrantProposal(store, {
      kind: "grant",
      granteeInternalUserId: MEMBER_1,
      tenantId: TENANT,
      roleBindings: [{ role: "tenant-admin", scope: "tenant" }],
      callerInternalUserId: ADMIN_1,
      nowMs: T0,
    });
    expect(resolved.action).toBe("propose");
    const proposal = resolved.proposal;
    expect(proposal.status).toBe("pending");
    // The row carries the typed projection.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, tenant_id, status, grantee_internal_user_id, proposer_internal_user_id, created_at_ms FROM iaaa_grant_proposals",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(proposal.proposalId);
    expect(rows[0].tenant_id).toBe(TENANT);
    expect(rows[0].status).toBe("pending");
    expect(rows[0].grantee_internal_user_id).toBe(MEMBER_1);
    expect(rows[0].proposer_internal_user_id).toBe(ADMIN_1);
    expect(rows[0].created_at_ms).toBe(T0);
    // The same admin resubmitting awaits; a distinct second admin confirms.
    expect(
      (
        await resolveAdminGrantProposal(store, {
          kind: "grant",
          granteeInternalUserId: MEMBER_1,
          tenantId: TENANT,
          roleBindings: [{ role: "tenant-admin", scope: "tenant" }],
          callerInternalUserId: ADMIN_1,
          nowMs: T0 + 1,
        })
      ).action,
    ).toBe("awaiting");
    const confirmed = await resolveAdminGrantProposal(store, {
      kind: "grant",
      granteeInternalUserId: MEMBER_1,
      tenantId: TENANT,
      roleBindings: [{ role: "tenant-admin", scope: "tenant" }],
      callerInternalUserId: ADMIN_2,
      nowMs: T0 + 2,
    });
    expect(confirmed.action).toBe("confirm");
    expect(confirmed.proposal.status).toBe("confirmed");
    expect(confirmed.proposal.approvers).toEqual([ADMIN_1, ADMIN_2]);
    expect(await store.listPending()).toEqual([]);
    expect(await store.get(proposal.proposalId)).toEqual(confirmed.proposal);
    // Self-confirm is refused by the store itself.
    const second = await store.propose({
      kind: "grant",
      granteeInternalUserId: MEMBER_1,
      tenantId: TENANT,
      roleBindings: [{ role: "tenant-admin", scope: "tenant" }],
      proposerInternalUserId: ADMIN_1,
      nowMs: T0 + 3,
    });
    expect(
      await store.confirm(second.proposalId, ADMIN_1, T0 + 4),
    ).toMatchObject({ ok: false, code: "SELF_CONFIRM" });
    // One store: the family kv and a fresh direct adapter see the same rows.
    const familyKv = createD1ProposalsKv(db);
    expect(await familyKv.get(`iaaa-grant-proposal:${proposal.proposalId}`)).toBe(
      await kv.get(`iaaa-grant-proposal:${proposal.proposalId}`),
    );
    // An unknown key fails closed.
    await expect(kv.get("nope:unknown")).rejects.toThrow(
      /outside this family's key space/,
    );
    await expect(kv.put("nope:unknown", "{}")).rejects.toThrow(
      /outside this family's key space/,
    );
  });

  it("access requests over D1: create → decide → list, ALREADY_PENDING, approver counting", async () => {
    const { d1, db } = await freshDb();
    const kv = createD1AccessRequestKv(db);
    const store = createAccessRequestStore(kv);
    const created = await store.create({
      requesterInternalUserId: MEMBER_1,
      requestedRole: "tenant-admin",
      tenantId: TENANT,
      nowMs: T0,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const request = created.request;
    expect(request.status).toBe("pending");
    // A second pending request for the same user is refused.
    expect(
      await store.create({
        requesterInternalUserId: MEMBER_1,
        requestedRole: "tenant-admin",
        tenantId: TENANT,
        nowMs: T0 + 1,
      }),
    ).toMatchObject({ ok: false, code: "ALREADY_PENDING" });
    // The row carries the typed projection.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, requester_internal_user_id, tenant_id, status FROM iaaa_access_requests",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(request.requestId);
    expect(rows[0].requester_internal_user_id).toBe(MEMBER_1);
    expect(rows[0].tenant_id).toBe(TENANT);
    expect(rows[0].status).toBe("pending");
    // The second-approver rule: two distinct approvers, then decide.
    expect(
      await store.recordApprover(request.requestId, ADMIN_1, T0 + 2),
    ).toMatchObject({ ok: true, approverCount: 1 });
    expect(
      await store.recordApprover(request.requestId, ADMIN_1, T0 + 3),
    ).toMatchObject({ ok: false, code: "ALREADY_APPROVER" });
    expect(
      await store.recordApprover(request.requestId, ADMIN_2, T0 + 4),
    ).toMatchObject({ ok: true, approverCount: 2 });
    const decided = await store.decide(request.requestId, "approved", ADMIN_2, T0 + 5);
    expect(decided.ok).toBe(true);
    if (!decided.ok) return;
    expect(decided.request.status).toBe("approved");
    expect(decided.request.decidedBy).toBe(ADMIN_2);
    expect((await store.list()).map((r) => r.status)).toEqual(["approved"]);
    // A decided request cannot be decided again.
    expect(
      await store.decide(request.requestId, "denied", ADMIN_1, T0 + 6),
    ).toMatchObject({ ok: false, code: "NOT_PENDING" });
  });

  it("bootstrap proposals over D1: create → put → get → list raw entries, approve/reject", async () => {
    const { d1, db } = await freshDb();
    const kv = createD1BootstrapProposalKv(db);
    const store = createKvBootstrapProposalStore(kv);
    const created = createBootstrapProposal({
      proposer: ADMIN_1,
      action: "add",
      identifier: BOOTSTRAP_ID,
      reason: "onboard the new admin",
      nowMs: T0,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await store.putProposal(created.proposal);
    expect(await store.getProposal(created.proposal.proposalId)).toEqual(
      created.proposal,
    );
    // The row carries the typed projection.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, status, action, identifier, proposer FROM iaaa_bootstrap_proposals",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(created.proposal.proposalId);
    expect(rows[0].status).toBe("proposed");
    expect(rows[0].action).toBe("add");
    expect(rows[0].identifier).toBe(BOOTSTRAP_ID);
    expect(rows[0].proposer).toBe(ADMIN_1);
    // The listing surfaces the proposal under its record key.
    const entries = await listD1BootstrapProposalEntries(db);
    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe(
      `iaaa-bootstrap-proposal:${created.proposal.proposalId}`,
    );
    expect(JSON.parse(entries[0].value)).toMatchObject({
      proposalId: created.proposal.proposalId,
      status: "proposed",
    });
    // The pure workflow: self-approval without a reason is refused.
    expect(
      approveBootstrapProposal(created.proposal, {
        approver: ADMIN_1,
        approverIsPlatformAdmin: true,
        nowMs: T0 + 1,
      }),
    ).toMatchObject({ ok: false, code: "SELF_APPROVAL" });
    const approved = approveBootstrapProposal(created.proposal, {
      approver: ADMIN_2,
      approverIsPlatformAdmin: true,
      nowMs: T0 + 2,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    await store.putProposal(approved.proposal);
    expect(
      (await store.getProposal(created.proposal.proposalId))?.status,
    ).toBe("approved");
    // A second proposal, rejected, also lists.
    const second = createBootstrapProposal({
      proposer: ADMIN_1,
      action: "remove",
      identifier: BOOTSTRAP_ID,
      reason: "offboard",
      nowMs: T0 + 3,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    const rejected = rejectBootstrapProposal(second.proposal, {
      reviewer: ADMIN_2,
      reviewerIsPlatformAdmin: true,
      nowMs: T0 + 4,
    });
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    await store.putProposal(rejected.proposal);
    expect((await listD1BootstrapProposalEntries(db)).length).toBe(2);
  });

  it("policy proposals over D1: create → approve → promote, active snapshot on the sentinel row", async () => {
    const { d1, db } = await freshDb();
    const kv = createD1PolicyProposalKv(db);
    const store = createKvPolicyProposalStore(kv);
    const before = compiledSnapshot();
    const proposed = withGrantRemoved(before, "member", "task:cancel");
    const created = createProposal({
      proposer: ADMIN_1,
      snapshotInput: JSON.parse(JSON.stringify(proposed)),
      beforeSnapshot: before,
      nowMs: T0,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await store.putProposal(created.proposal);
    expect(await store.getProposal(created.proposal.proposalId)).toEqual(
      created.proposal,
    );
    // The row carries the typed projection.
    const rows = d1.sqlite
      .prepare("SELECT id, status, proposer FROM iaaa_policy_proposals")
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(created.proposal.proposalId);
    expect(rows[0].status).toBe("proposed");
    expect(rows[0].proposer).toBe(ADMIN_1);
    // The active snapshot starts as the compiled tables (no row yet).
    expect(await store.getActiveSnapshot()).toEqual(before);
    // Approve (distinct approver), then promote.
    const approved = approveProposal(created.proposal, {
      approver: ADMIN_2,
      approverIsPlatformAdmin: true,
      nowMs: T0 + 1,
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    await store.putProposal(approved.proposal);
    const promoted = promoteProposal(approved.proposal, {
      activeSnapshot: before,
      nowMs: T0 + 2,
    });
    expect(promoted.ok).toBe(true);
    if (!promoted.ok) return;
    await store.putProposal(promoted.proposal);
    await store.putActiveSnapshot(promoted.activeSnapshot);
    expect(
      (await store.getProposal(created.proposal.proposalId))?.status,
    ).toBe("promoted");
    expect(await store.getActiveSnapshot()).toEqual(promoted.activeSnapshot);
    // The sentinel row holds the active snapshot; the listing
    // surfaces it under the active key (the route skips it).
    const entries = await listD1PolicyProposalEntries(db);
    expect(entries).toHaveLength(2);
    const active = entries.find(
      (e) => e.key === "iaaa-policy-proposal:active",
    );
    expect(active).toBeDefined();
    expect(JSON.parse(active?.value ?? "{}")).toMatchObject({
      version: promoted.activeSnapshot.version,
    });
    const record = entries.find(
      (e) => e.key === `iaaa-policy-proposal:${created.proposal.proposalId}`,
    );
    expect(record).toBeDefined();
    expect(JSON.parse(record?.value ?? "{}")).toMatchObject({ status: "promoted" });
    // The sentinel row is visible in the table as status "active".
    const sentinel = d1.sqlite
      .prepare("SELECT id, status, proposer FROM iaaa_policy_proposals WHERE id = '__active__'")
      .get() as { id: string; status: string; proposer: string | null };
    expect(sentinel.id).toBe("__active__");
    expect(sentinel.status).toBe("active");
    expect(sentinel.proposer).toBeNull();
  });

  it("permission denials over D1: put → getByUser → clear, idempotent by (user, tenant, permission)", async () => {
    const { d1, db } = await freshDb();
    const kv = createD1PermissionDenialKv(db);
    const store = createKvPermissionDenialStore(kv);
    const denial: PermissionDenial = {
      denialId: "denial-1",
      internalUserId: MEMBER_1,
      tenantId: TENANT,
      permission: "integration:connect",
      deniedBy: ADMIN_1,
      deniedAtMs: T0,
    };
    const put = await store.putDenial(denial);
    expect(put).toEqual(denial);
    // A second put for the same triple returns the FIRST denial.
    const second = await store.putDenial({
      ...denial,
      denialId: "denial-2",
      deniedBy: ADMIN_2,
      deniedAtMs: T0 + 1,
    });
    expect(second.denialId).toBe("denial-1");
    expect(second.deniedBy).toBe(ADMIN_1);
    expect(await store.getDenialsByUser(MEMBER_1)).toEqual([denial]);
    // The row carries the typed projection; only one row exists.
    const rows = d1.sqlite
      .prepare(
        "SELECT id, internal_user_id, tenant_id, permission, denied_by, denied_at_ms FROM iaaa_permission_denials",
      )
      .all() as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("denial-1");
    expect(rows[0].internal_user_id).toBe(MEMBER_1);
    expect(rows[0].tenant_id).toBe(TENANT);
    expect(rows[0].permission).toBe("integration:connect");
    expect(rows[0].denied_by).toBe(ADMIN_1);
    expect(rows[0].denied_at_ms).toBe(T0);
    // The user index derives from the rows.
    expect(
      await kv.get(`iaaa-permission-deny:user:${MEMBER_1}`),
    ).toBe(JSON.stringify(["denial-1"]));
    // Clear removes the record; a second clear is false.
    expect(await store.clearDenial("denial-1")).toBe(true);
    expect(await store.getDenialsByUser(MEMBER_1)).toEqual([]);
    expect(await store.clearDenial("denial-1")).toBe(false);
    // An unknown key fails closed.
    await expect(kv.get("nope:unknown")).rejects.toThrow(
      /outside this family's key space/,
    );
  });

  it("wired factories throw on an unbound AGENT_DB and the family kv routes proposals to D1", async () => {
    expect(() => wiredAccessRequestStore({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );
    expect(() => wiredPermissionDenialStore({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );
    expect(() => createD1FamilyKvForEnv({} as unknown as Env)).toThrow(
      /AGENT_DB is not bound/,
    );
    // The family kv routes each proposals prefix to D1 (no DO fallback).
    const { d1, db } = await freshDb();
    const env = proposalsEnv(d1);
    const familyKv = createD1FamilyKvForEnv(env);
    const grantKv = createD1GrantProposalKv(db);
    const grantStore = createGrantProposalStore(grantKv);
    const proposed = await grantStore.propose({
      kind: "grant",
      granteeInternalUserId: MEMBER_1,
      tenantId: TENANT,
      roleBindings: [{ role: "tenant-admin", scope: "tenant" }],
      proposerInternalUserId: ADMIN_1,
      nowMs: T0,
    });
    // The same record reads through the family kv.
    expect(
      await familyKv.get(`iaaa-grant-proposal:${proposed.proposalId}`),
    ).toBe(await grantKv.get(`iaaa-grant-proposal:${proposed.proposalId}`));
    // The family kv's index read derives from the D1 rows.
    expect(
      JSON.parse(
        (await familyKv.get("iaaa-grant-proposal:index")) ?? "[]",
      ) as string[],
    ).toEqual([proposed.proposalId]);
    // The wired access-request store is the D1 store.
    const requestStore = wiredAccessRequestStore(env);
    const created = await requestStore.create({
      requesterInternalUserId: MEMBER_1,
      requestedRole: "tenant-admin",
      tenantId: TENANT,
      nowMs: T0,
    });
    expect(created.ok).toBe(true);
    // The wired denial store is the D1 store.
    const denialStore = wiredPermissionDenialStore(env);
    await denialStore.putDenial({
      denialId: "denial-wired",
      internalUserId: MEMBER_1,
      tenantId: TENANT,
      permission: "integration:connect",
      deniedBy: ADMIN_1,
      deniedAtMs: T0,
    });
    expect(
      (await denialStore.getDenialsByUser(MEMBER_1)).map((d) => d.denialId),
    ).toEqual(["denial-wired"]);
  });

  it("a proposal decision recorded through the canonical audit store lands in D1", async () => {
    const { d1 } = await freshDb();
    const auditDb = createD1AuditDb(d1 as unknown as D1Database);
    await ensureIaaaAuditSchema(auditDb);
    const env = proposalsEnv(d1);
    const result = await recordAuditEvent(
      createWiredAuditStore(env),
      auditInput("grant_proposal.confirmed", T0),
    );
    expect(result.ok).toBe(true);
    const events = d1.sqlite
      .prepare("SELECT action, actor_id FROM iaaa_audit_events ORDER BY seq")
      .all() as Array<Record<string, unknown>>;
    expect(events.map((e) => e.action)).toEqual(["grant_proposal.confirmed"]);
    expect(events[0].actor_id).toBe(ADMIN_1);
  });
});
