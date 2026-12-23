/**
 * ARCHIVED 2026-12-23 (SupraTik data-ports home move): zero callers on the
 * old path after consumer repointing in the same PR. Superseded by
 * `src/supra/supratik/adapters/d1PendingScheduleApprovalsAdapter.ts` behind the `@supra/tik` barrel. Never deleted, never a
 * fallback (deprecation-process.md, gitops section 22).
 */
/**
 * Issue #7320 slice 2 — the D1 adapter for the pending-approvals
 * port (`pending_schedule_approvals`, in the initial schema 0000).
 * The async twin of the DO-SQLite port
 * (DoSqlitePendingScheduleApprovalStore): same rows, same
 * oldest-first order — but the rows live in D1, so the Worker and
 * the ScheduledAgent DO read and write them with no DO storage.
 * The DO-SQLite table and the DO KV list are frozen and unread;
 * new approvals write here natively. The ONLY module (with its
 * in-memory test double) that may import drizzle-orm for the
 * pending_schedule_approvals rows, and the only module that knows
 * their column names.
 *
 * No DELETE anywhere in this module: the port is load / insert /
 * decide. A decision is an UPDATE that flips one pending row to
 * decided; the row stays as the decided record. The `kind` is
 * stored literally — unlike the DO adapter's row reader, which
 * collapsed every non-goal kind to "sdk" on read. No rows are
 * copied from the DO stores — D1 starts empty (NO-COPY, owner
 * direction).
 */
import { asc, eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { pendingScheduleApprovals } from "./drizzleSchema";
import type { PendingScheduleApproval } from "../services/agentScheduleCapability";

/** Drizzle D1 database object carrying the approvals schema. */
export type D1PendingScheduleApprovalsDb = ReturnType<
  typeof createD1PendingScheduleApprovalsDb
>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1PendingScheduleApprovalsDb(d1: unknown) {
  return createDrizzleD1Db(d1 as never, {
    schema: { pendingScheduleApprovals },
  });
}

/**
 * @deprecated S4 (#6118) — runtime schema migration is deprecated, superseded by scripts/ci/predeploy-d1-migrate.mjs (D1 DDL runs pre-deploy only). Do not call from new code.
 * Idempotent schema-ensure: the table is in the initial schema
 * (0000); D1 DDL runs pre-deployment (#7331).
 */
export async function ensurePendingScheduleApprovalsSchema(
  db: D1PendingScheduleApprovalsDb,
): Promise<number[]> {
  void db;
  return [];
}

function toApproval(
  row: typeof pendingScheduleApprovals.$inferSelect,
): PendingScheduleApproval {
  return {
    id: row.id,
    kind: row.kind as PendingScheduleApproval["kind"],
    requestedBy: row.requestedBy,
    agentId: row.agentId,
    requestedAt: row.requestedAt,
    definition: JSON.parse(row.definitionJson) as unknown,
    approvalReasons: JSON.parse(row.approvalReasonsJson) as string[],
    status: row.status as PendingScheduleApproval["status"],
    ...(row.decidedBy ? { decidedBy: row.decidedBy } : {}),
    ...(row.decidedAt ? { decidedAt: row.decidedAt } : {}),
  };
}

/** The pending-approvals port: load / insert / decide. No save-all. */
export interface PendingScheduleApprovalPort {
  load(): Promise<PendingScheduleApproval[]>;
  insert(entry: PendingScheduleApproval): Promise<void>;
  decide(
    id: string,
    decision: "approved" | "rejected",
    decidedBy: string,
    decidedAt: string,
  ): Promise<PendingScheduleApproval>;
}

/**
 * The async D1 implementation of the pending-approvals port.
 * Method-for-method the DO port's replacement, async because D1
 * is async: load (oldest first), insert (duplicate id throws, the
 * same message the list helper threw), decide (pending → decided,
 * once — the same errors the list helper threw).
 */
export class D1PendingScheduleApprovalsAdapter
  implements PendingScheduleApprovalPort
{
  constructor(readonly db: D1PendingScheduleApprovalsDb) {}

  private ensured: Promise<number[]> | null = null;
  private ensure(): Promise<number[]> {
    if (!this.ensured)
      this.ensured = ensurePendingScheduleApprovalsSchema(this.db);
    return this.ensured;
  }

  async ensureSchema(): Promise<void> {
    await this.ensure();
  }

  async load(): Promise<PendingScheduleApproval[]> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(pendingScheduleApprovals)
      .orderBy(asc(pendingScheduleApprovals.requestedAt));
    return rows.map(toApproval);
  }

  async insert(entry: PendingScheduleApproval): Promise<void> {
    await this.ensure();
    const existing = await this.db
      .select({ id: pendingScheduleApprovals.id })
      .from(pendingScheduleApprovals)
      .where(eq(pendingScheduleApprovals.id, entry.id))
      .limit(1);
    if (existing.length > 0) {
      throw new Error(
        `A pending approval with id '${entry.id}' already exists.`,
      );
    }
    await this.db.insert(pendingScheduleApprovals).values({
      id: entry.id,
      kind: entry.kind,
      requestedBy: entry.requestedBy,
      agentId: entry.agentId,
      requestedAt: entry.requestedAt,
      definitionJson: JSON.stringify(entry.definition),
      approvalReasonsJson: JSON.stringify(entry.approvalReasons),
      status: entry.status,
      decidedBy: entry.decidedBy ?? null,
      decidedAt: entry.decidedAt ?? null,
      tenantId: null,
    });
  }

  async decide(
    id: string,
    decision: "approved" | "rejected",
    decidedBy: string,
    decidedAt: string,
  ): Promise<PendingScheduleApproval> {
    await this.ensure();
    const rows = await this.db
      .select()
      .from(pendingScheduleApprovals)
      .where(eq(pendingScheduleApprovals.id, id))
      .limit(1);
    const current = rows[0] ? toApproval(rows[0]) : undefined;
    if (!current) {
      throw new Error(`No pending approval with id '${id}'.`);
    }
    if (current.status !== "pending") {
      throw new Error(
        `Pending approval '${id}' is already decided (${current.status}).`,
      );
    }
    await this.db
      .update(pendingScheduleApprovals)
      .set({ status: decision, decidedBy, decidedAt })
      .where(eq(pendingScheduleApprovals.id, id));
    const decided = await this.db
      .select()
      .from(pendingScheduleApprovals)
      .where(eq(pendingScheduleApprovals.id, id))
      .limit(1);
    return toApproval(decided[0]);
  }
}

/**
 * Fail-closed factory (#6503 shape): an unbound AGENT_DB throws a
 * named error — the approvals control plane refuses instead of
 * silently operating on a DO store. Deploy must bind AGENT_DB on
 * both DO hosts and the Worker.
 */
export function createD1PendingScheduleApprovalPort(inputs: {
  d1: D1Database | undefined | null;
}): PendingScheduleApprovalPort {
  if (!inputs.d1) {
    throw new Error(
      "Pending approvals unavailable: AGENT_DB is not bound on this host. " +
        "The pending-approval queue lives in D1 only (#7320 slice 2, fail-closed); " +
        "configure the binding rather than reading a DO store.",
    );
  }
  return new D1PendingScheduleApprovalsAdapter(
    createD1PendingScheduleApprovalsDb(inputs.d1),
  );
}
