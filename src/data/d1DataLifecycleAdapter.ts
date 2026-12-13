/**
 * Issue #7385 (#7384 absorbed, #6803) — data-lifecycle
 * recreate reports on D1.
 *
 * The last recreate report per scope used to be written as a
 * generic key in the SessionStore Durable Object
 * (`data-lifecycle:recreate:last:<scope>:<tenantId>`). It is
 * deterministic operator state, so it now has its own D1
 * table (`data_lifecycle_recreate_reports`, one row per
 * scope/tenant) with no agent, no Durable Object, and no
 * generic key-value remnant. Zero data migration: the old
 * report is abandoned and rewritten by the next recreate.
 *
 * The report is deliberately not stored in `iaaa_claims`:
 * claim buckets are replay-guard safety state that
 * clean-state excludes, while this report is ordinary
 * operator output.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { dataLifecycleRecreateReports } from "./drizzleSchema";

export type DataLifecycleDb = DrizzleD1Database<{
  dataLifecycleRecreateReports: typeof dataLifecycleRecreateReports;
}>;

export function createD1DataLifecycleDb(d1: D1Database): DataLifecycleDb {
  return createDrizzleD1Db(d1, {
    schema: { dataLifecycleRecreateReports },
  });
}

export interface RecreateReportStore {
  put(
    scope: "tenant" | "platform",
    tenantId: string | null,
    reportJson: string,
    updatedAtMs: number,
  ): Promise<void>;
  get(
    scope: "tenant" | "platform",
    tenantId: string | null,
  ): Promise<string | null>;
}

function reportTenantId(
  scope: "tenant" | "platform",
  tenantId: string | null,
): string {
  return scope === "platform" ? "platform" : (tenantId ?? "platform");
}

export class D1RecreateReportStore implements RecreateReportStore {
  constructor(private readonly db: DataLifecycleDb) {}

  async put(
    scope: "tenant" | "platform",
    tenantId: string | null,
    reportJson: string,
    updatedAtMs: number,
  ): Promise<void> {
    const rowTenantId = reportTenantId(scope, tenantId);
    await this.db
      .insert(dataLifecycleRecreateReports)
      .values({
        scope,
        tenantId: rowTenantId,
        reportJson,
        updatedAtMs,
      })
      .onConflictDoUpdate({
        target: [
          dataLifecycleRecreateReports.scope,
          dataLifecycleRecreateReports.tenantId,
        ],
        set: { reportJson, updatedAtMs },
      });
  }

  async get(
    scope: "tenant" | "platform",
    tenantId: string | null,
  ): Promise<string | null> {
    const rows = await this.db
      .select({ reportJson: dataLifecycleRecreateReports.reportJson })
      .from(dataLifecycleRecreateReports)
      .where(
        and(
          eq(dataLifecycleRecreateReports.scope, scope),
          eq(
            dataLifecycleRecreateReports.tenantId,
            reportTenantId(scope, tenantId),
          ),
        ),
      )
      .limit(1);
    return rows[0]?.reportJson ?? null;
  }
}

/**
 * Production recreate-report store. An unbound AGENT_DB is a
 * configuration error and throws — there is no Durable Object
 * fallback for deterministic operator state.
 */
export function createRecreateReportStoreFromEnv(env: {
  AGENT_DB?: D1Database;
}): RecreateReportStore {
  if (!env.AGENT_DB) {
    throw new Error(
      "AGENT_DB is not bound: data-lifecycle recreate reports live on D1 (#7385)",
    );
  }
  return new D1RecreateReportStore(createD1DataLifecycleDb(env.AGENT_DB));
}
