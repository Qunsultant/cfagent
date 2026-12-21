/**
 * #4282 P6a (#4384) — DML catalogue entries for the D1 family.
 *
 * Every migrated D1 operation is one entry here, keyed by its code
 * (dml.d1.<table>.<action>). The three forms:
 *
 * - "builder": the thunk runs the operation via Drizzle (a single
 *   statement, or a db.batch of several for the atomic multi-row
 *   writes). The adapter delegates and keeps its port mapping,
 *   error semantics, and control flow (re-checks, applied-checks).
 * - "fragment": the thunk returns a Drizzle SQL fragment the builder
 *   cannot express (an atomic counter increment/decrement, an
 *   excluded.* reference). The adapter resolves it by code and
 *   passes it into its own builder call.
 * - "build": the thunk assembles a whole Drizzle SQL object for a
 *   dynamically-shaped query (the marketplace repository, whose
 *   table and columns vary per port). The executor runs it through
 *   db.all (read shapes) or db.run (write shapes).
 *
 * Two deliberate shapes inside this file:
 * - A run thunk may use sql`` itself (the resource totals bucket:
 *   CAST(ts_ms / ? AS INTEGER)). That SQL is catalogued under the
 *   entry's own code — it is catalogue content, not an inline
 *   escape. The fragment ENTRY form is for fragments an ADAPTER
 *   needs (outside this file).
 * - The marketplace build thunks share one implementation per
 *   shape, bound per table (table name + column map closed over
 *   at registration). The column validation the adapter used to
 *   do (columnMap lookup + IDENT test) moves with the assembly.
 *
 * Parameter contract: every thunk validates the params it needs
 * (reqString / reqNumber / reqRecord / reqValues) and fails closed
 * on a missing or mistyped one — a caller passing the wrong shape
 * gets a typed EXECUTION_FAILED, never a malformed statement.
 */
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  isNull,
  lt,
  max,
  ne,
  sql,
  sum,
  type SQL,
} from "drizzle-orm";
import type { DmlCatalogueEntry, DmlParams } from "./dmlCatalogue";
import {
  AD_COLUMN_MAP,
  CATEGORY_COLUMN_MAP,
  EXTERNAL_AD_COLUMN_MAP,
  REFERRAL_COLUMN_MAP,
} from "../doSqliteOrmAdapters";
import {
  agentApprovedFreeQuotaCounts,
  agentAsyncJobs,
  agentBundleEntitlements,
  agentBundlePurchases,
  agentCodeRedemptionCounts,
  agentCodeRunBalances,
  agentFreeRunCounts,
  agentIdentityAttributeIndex,
  agentProfileIdempotencyKeys,
  agentProposalTransitions,
  agentProposals,
  agentReferralCodeRules,
  agentReferralCodes,
  agentRunsPackBalances,
  agentUserProfiles,
  masFeedDatasets,
  masIndexLists,
  masIndexMembers,
  quoteSourceSetting,
  unifiedScheduleSettings,
  resourceAlertState,
  resourceComparisonReports,
  resourceDailyRollups,
  resourceSqlOps,
} from "../drizzleSchema";

/* Parameter validation — fail closed on a missing or mistyped param. */

function reqString(params: DmlParams, name: string): string {
  const value = params[name];
  if (typeof value !== "string") {
    throw new Error(`DML param "${name}" must be a string`);
  }
  return value;
}

function reqNumber(params: DmlParams, name: string): number {
  const value = params[name];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`DML param "${name}" must be a finite number`);
  }
  return value;
}

function reqRecord(params: DmlParams, name: string): Record<string, unknown> {
  const value = params[name];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`DML param "${name}" must be an object`);
  }
  return value as Record<string, unknown>;
}

function reqValues(params: DmlParams): Record<string, unknown> {
  return reqRecord(params, "values");
}

/** The lookup-index rows for a profile save: an array (possibly empty) of index-row records. */
function reqIndexRows(params: DmlParams): (typeof agentIdentityAttributeIndex.$inferInsert)[] {
  const value = params["indexRows"];
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new Error(`DML param "indexRows" must be an array`);
  }
  for (const row of value) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`DML param "indexRows" must contain only objects`);
    }
    const r = row as Record<string, unknown>;
    for (const key of ["tenantId", "attributeName", "attributeValueNormalized", "internalUserId", "source"]) {
      if (typeof r[key] !== "string") {
        throw new Error(`DML param "indexRows" row field "${key}" must be a string`);
      }
    }
    if (typeof r["updatedAtMs"] !== "number" || !Number.isFinite(r["updatedAtMs"])) {
      throw new Error(`DML param "indexRows" row field "updatedAtMs" must be a finite number`);
    }
  }
  return value as (typeof agentIdentityAttributeIndex.$inferInsert)[];
}

/* ------------------------------------------------------------------ */
/* mas_feed_datasets — D1FeedDatasetStore (#3530 S1)                   */
/* ------------------------------------------------------------------ */

const FEED_DATASET_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.mas_feed_datasets.insert",
    table: "mas_feed_datasets",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      const values = reqValues(params);
      return db.insert(masFeedDatasets).values(
        values as typeof masFeedDatasets.$inferInsert,
      );
    },
  },
  {
    code: "dml.d1.mas_feed_datasets.list_ids",
    table: "mas_feed_datasets",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ id: masFeedDatasets.id })
        .from(masFeedDatasets)
        .where(
          and(
            eq(masFeedDatasets.sourceId, reqString(params, "sourceId")),
            eq(masFeedDatasets.dataset, reqString(params, "dataset")),
          ),
        )
        .orderBy(desc(masFeedDatasets.createdAt), desc(masFeedDatasets.id));
    },
  },
  {
    code: "dml.d1.mas_feed_datasets.prune_delete",
    table: "mas_feed_datasets",
    operation: "delete",
    form: "builder",
    // #4930: delete by primary key — re-deleting a missing row is a
    // no-op, so the entry is safe to retry under redelivery.
    idempotent: true,
    run: async (db, params) => {
      return db
        .delete(masFeedDatasets)
        .where(eq(masFeedDatasets.id, reqString(params, "id")));
    },
  },
  {
    code: "dml.d1.mas_feed_datasets.read_latest",
    table: "mas_feed_datasets",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ artifact_json: masFeedDatasets.artifactJson })
        .from(masFeedDatasets)
        .where(
          and(
            eq(masFeedDatasets.sourceId, reqString(params, "sourceId")),
            eq(masFeedDatasets.dataset, reqString(params, "dataset")),
          ),
        )
        .orderBy(desc(masFeedDatasets.createdAt), desc(masFeedDatasets.id))
        .limit(1);
    },
  },
  {
    code: "dml.d1.mas_feed_datasets.read_latest_usable",
    table: "mas_feed_datasets",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ artifact_json: masFeedDatasets.artifactJson })
        .from(masFeedDatasets)
        .where(
          and(
            eq(masFeedDatasets.sourceId, reqString(params, "sourceId")),
            eq(masFeedDatasets.dataset, reqString(params, "dataset")),
            ne(masFeedDatasets.status, "failed"),
            gt(masFeedDatasets.rowsPersisted, 0),
          ),
        )
        .orderBy(desc(masFeedDatasets.createdAt), desc(masFeedDatasets.id))
        .limit(1);
    },
  },
  {
    code: "dml.d1.mas_feed_datasets.read_list",
    table: "mas_feed_datasets",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ artifact_json: masFeedDatasets.artifactJson })
        .from(masFeedDatasets)
        .where(
          and(
            eq(masFeedDatasets.sourceId, reqString(params, "sourceId")),
            eq(masFeedDatasets.dataset, reqString(params, "dataset")),
          ),
        )
        .orderBy(desc(masFeedDatasets.createdAt), desc(masFeedDatasets.id))
        .limit(reqNumber(params, "limit"));
    },
  },
];

/* ------------------------------------------------------------------ */
/* mas_index_lists — D1IndexListStore (#1980)                          */
/* ------------------------------------------------------------------ */

const INDEX_LIST_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.mas_index_lists.insert",
    table: "mas_index_lists",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      const raw = reqValues(params) as Record<string, unknown>;
      const { membersJson: rawMembersJson, ...headerValues } = raw;
      const listId = typeof headerValues.id === "string" ? headerValues.id : "";
      const membersInput = Array.isArray(params.members)
        ? (params.members as Array<Record<string, unknown>>)
        : typeof rawMembersJson === "string"
          ? (JSON.parse(rawMembersJson) as Array<Record<string, unknown>>)
          : [];
      const insertList = db.insert(masIndexLists).values(
        headerValues as typeof masIndexLists.$inferInsert,
      );
      if (membersInput.length === 0) {
        return insertList;
      }
      const memberRows: Array<typeof masIndexMembers.$inferInsert> =
        membersInput.map((member, position) => ({
          listId,
          position,
          symbol: String(member.symbol ?? ""),
          name: typeof member.name === "string" ? member.name : null,
          sector: typeof member.sector === "string" ? member.sector : null,
          exchange: typeof member.exchange === "string" ? member.exchange : null,
        }));
      // #7523 — D1 binds at most 100 parameters per STATEMENT
      // (Cloudflare's limit); a batch is one atomic query whose
      // statements each obey it. One row per insert statement, all
      // in the same batch: parameters per statement equal that
      // row's columns, so no universe size and no ordinary column
      // addition can cross the limit. No chunk size, no knob. The
      // old single multi-row insert bound 101 x 6 = 606 for
      // a 101-member index and failed every cold or stale feed run.
      return db.batch([
        insertList,
        ...memberRows.map((row) => db.insert(masIndexMembers).values(row)),
      ] as unknown as Parameters<typeof db.batch>[0]);
    },
  },
  {
    code: "dml.d1.mas_index_lists.list_ids",
    table: "mas_index_lists",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ id: masIndexLists.id })
        .from(masIndexLists)
        .where(eq(masIndexLists.indexId, reqString(params, "indexId")))
        .orderBy(desc(masIndexLists.createdAt), desc(masIndexLists.id));
    },
  },
  {
    code: "dml.d1.mas_index_lists.prune_delete",
    table: "mas_index_lists",
    operation: "delete",
    form: "builder",
    // #4930: delete children then parent by primary key — idempotent under redelivery.
    idempotent: true,
    run: async (db, params) => {
      const id = reqString(params, "id");
      return db.batch([
        db.delete(masIndexMembers).where(eq(masIndexMembers.listId, id)),
        db.delete(masIndexLists).where(eq(masIndexLists.id, id)),
      ]);
    },
  },
  {
    code: "dml.d1.mas_index_lists.read_latest",
    table: "mas_index_lists",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      const rows = await db
        .select({
          id: masIndexLists.id,
          snapshot_date: masIndexLists.snapshotDate,
          source: masIndexLists.source,
          source_label: masIndexLists.sourceLabel,
          derived_from_holdings: masIndexLists.derivedFromHoldings,
          created_at: masIndexLists.createdAt,
        })
        .from(masIndexLists)
        .where(eq(masIndexLists.indexId, reqString(params, "indexId")))
        .orderBy(desc(masIndexLists.createdAt), desc(masIndexLists.id))
        .limit(1);
      const header = rows[0];
      if (!header) {
        return [];
      }
      const members = await db
        .select({
          symbol: masIndexMembers.symbol,
          name: masIndexMembers.name,
          sector: masIndexMembers.sector,
          exchange: masIndexMembers.exchange,
        })
        .from(masIndexMembers)
        .where(eq(masIndexMembers.listId, header.id))
        .orderBy(asc(masIndexMembers.position));
      return [
        {
          ...header,
          members: members.map((m) => ({
            symbol: m.symbol,
            ...(m.name != null ? { name: m.name } : {}),
            ...(m.sector != null ? { sector: m.sector } : {}),
            ...(m.exchange != null ? { exchange: m.exchange } : {}),
          })),
        },
      ];
    },
  },
];

/* ------------------------------------------------------------------ */
/* quote_source_setting — D1QuoteSourceAdapter (#2362 step 4f)         */
/* ------------------------------------------------------------------ */

const QUOTE_SOURCE_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.quote_source_setting.read",
    table: "quote_source_setting",
    operation: "read",
    form: "builder",
    run: async (db) => {
      return db
        .select({ source: quoteSourceSetting.source })
        .from(quoteSourceSetting)
        .where(eq(quoteSourceSetting.id, 1));
    },
  },
  {
    code: "dml.d1.quote_source_setting.upsert",
    table: "quote_source_setting",
    operation: "upsert",
    form: "builder",
    run: async (db, params) => {
      const source = reqString(params, "source");
      const updatedAt = reqNumber(params, "updatedAt");
      return db
        .insert(quoteSourceSetting)
        .values({ id: 1, source, updatedAt })
        .onConflictDoUpdate({
          target: quoteSourceSetting.id,
          set: { source, updatedAt },
        });
    },
  },
];

/* ------------------------------------------------------------------ */
/* resource_sql_ops — D1ResourceUsageAdapter (#1819)                   */
/* ------------------------------------------------------------------ */

const RESOURCE_USAGE_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.resource_sql_ops.insert",
    table: "resource_sql_ops",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      const values = reqValues(params);
      return db.insert(resourceSqlOps).values(
        values as typeof resourceSqlOps.$inferInsert,
      );
    },
  },
  {
    code: "dml.d1.resource_sql_ops.read_totals",
    table: "resource_sql_ops",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      const bucketMs = reqNumber(params, "bucketMs");
      const fromMs = reqNumber(params, "fromMs");
      const toMs = reqNumber(params, "toMs");
      // The CAST bucket is the one SQL shape the builder cannot
      // express; it lives here, catalogued under this entry's
      // code, built once and reused in select/group/order so all
      // three positions render identically.
      const bucket =
        sql<number>`CAST(${resourceSqlOps.tsMs} / ${bucketMs} AS INTEGER)`;
      return db
        .select({
          bucket,
          ns: resourceSqlOps.ns,
          op: resourceSqlOps.op,
          caller: resourceSqlOps.caller,
          trigger: resourceSqlOps.trigger,
          ops: count(),
          rows_read: sum(resourceSqlOps.rowsRead),
          rows_written: sum(resourceSqlOps.rowsWritten),
        })
        .from(resourceSqlOps)
        .where(
          and(
            gte(resourceSqlOps.tsMs, fromMs),
            lt(resourceSqlOps.tsMs, toMs),
          ),
        )
        .groupBy(
          bucket,
          resourceSqlOps.ns,
          resourceSqlOps.op,
          resourceSqlOps.caller,
          resourceSqlOps.trigger,
        )
        .orderBy(
          bucket,
          resourceSqlOps.ns,
          resourceSqlOps.op,
          resourceSqlOps.caller,
          resourceSqlOps.trigger,
        );
    },
  },
];

/* ------------------------------------------------------------------ */
/* resource rollups — D1ResourceRollupStore (#2362 step 4f)            */
/* INSERT OR REPLACE becomes insert().onConflictDoUpdate() setting    */
/* every column (row content identical).                              */
/* ------------------------------------------------------------------ */

const RESOURCE_ROLLUP_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.resource_daily_rollups.upsert",
    table: "resource_daily_rollups",
    operation: "upsert",
    form: "builder",
    run: async (db, params) => {
      const values = reqValues(params) as typeof resourceDailyRollups.$inferInsert;
      return db
        .insert(resourceDailyRollups)
        .values(values)
        .onConflictDoUpdate({
          target: [
            resourceDailyRollups.day,
            resourceDailyRollups.ns,
            resourceDailyRollups.op,
            resourceDailyRollups.caller,
            resourceDailyRollups.trigger,
          ],
          set: {
            day: values.day,
            ns: values.ns,
            op: values.op,
            caller: values.caller,
            trigger: values.trigger,
            ops: values.ops,
            rowsRead: values.rowsRead,
            rowsWritten: values.rowsWritten,
          },
        });
    },
  },
  {
    code: "dml.d1.resource_daily_rollups.read_day",
    table: "resource_daily_rollups",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({
          day: resourceDailyRollups.day,
          ns: resourceDailyRollups.ns,
          op: resourceDailyRollups.op,
          caller: resourceDailyRollups.caller,
          trigger: resourceDailyRollups.trigger,
          ops: resourceDailyRollups.ops,
          rows_read: resourceDailyRollups.rowsRead,
          rows_written: resourceDailyRollups.rowsWritten,
        })
        .from(resourceDailyRollups)
        .where(eq(resourceDailyRollups.day, reqString(params, "day")))
        .orderBy(
          resourceDailyRollups.ns,
          resourceDailyRollups.op,
          resourceDailyRollups.caller,
          resourceDailyRollups.trigger,
        );
    },
  },
  {
    code: "dml.d1.resource_daily_rollups.latest_day",
    table: "resource_daily_rollups",
    operation: "read",
    form: "builder",
    run: async (db) => {
      return db
        .select({ day: max(resourceDailyRollups.day) })
        .from(resourceDailyRollups);
    },
  },
  {
    code: "dml.d1.resource_alert_state.read",
    table: "resource_alert_state",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({
          budget: resourceAlertState.budget,
          day: resourceAlertState.day,
          alerted_at: resourceAlertState.alertedAt,
          delivered: resourceAlertState.delivered,
          note: resourceAlertState.note,
        })
        .from(resourceAlertState)
        .where(
          and(
            eq(resourceAlertState.budget, reqString(params, "budget")),
            eq(resourceAlertState.day, reqString(params, "day")),
          ),
        );
    },
  },
  {
    code: "dml.d1.resource_alert_state.upsert",
    table: "resource_alert_state",
    operation: "upsert",
    form: "builder",
    run: async (db, params) => {
      const values = reqValues(params) as typeof resourceAlertState.$inferInsert;
      return db
        .insert(resourceAlertState)
        .values(values)
        .onConflictDoUpdate({
          target: [resourceAlertState.budget, resourceAlertState.day],
          set: {
            budget: values.budget,
            day: values.day,
            alertedAt: values.alertedAt,
            delivered: values.delivered,
            note: values.note,
          },
        });
    },
  },
  {
    code: "dml.d1.resource_comparison_reports.read",
    table: "resource_comparison_reports",
    operation: "read",
    form: "builder",
    run: async (db, params) => {
      return db
        .select({ report_json: resourceComparisonReports.reportJson })
        .from(resourceComparisonReports)
        .where(eq(resourceComparisonReports.day, reqString(params, "day")));
    },
  },
  {
    code: "dml.d1.resource_comparison_reports.upsert",
    table: "resource_comparison_reports",
    operation: "upsert",
    form: "builder",
    run: async (db, params) => {
      const values = reqValues(params) as typeof resourceComparisonReports.$inferInsert;
      return db
        .insert(resourceComparisonReports)
        .values(values)
        .onConflictDoUpdate({
          target: resourceComparisonReports.day,
          set: {
            day: values.day,
            generatedAt: values.generatedAt,
            reportJson: values.reportJson,
          },
        });
    },
  },
];

/* ------------------------------------------------------------------ */
/* Batch adapters — one db.batch per entry, atomic or not at all       */
/* (the D1 batch contract). The adapter keeps its race re-checks.     */
/* ------------------------------------------------------------------ */

const BATCH_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.agent_bundle_purchases.record_purchase",
    table: "agent_bundle_purchases",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      // The purchase row + its full entitlement set land in ONE
      // batch (the #2781 atomicity rule); the entry is keyed on
      // the purchase table, the batch's primary row.
      const purchase = reqValues(params) as typeof agentBundlePurchases.$inferInsert;
      const entitlements = params.entitlements;
      if (!Array.isArray(entitlements) || entitlements.length === 0) {
        throw new Error('DML param "entitlements" must be a non-empty array');
      }
      return db.batch([
        db.insert(agentBundlePurchases).values(purchase),
        ...entitlements.map((e) =>
          db.insert(agentBundleEntitlements).values(
            e as typeof agentBundleEntitlements.$inferInsert,
          ),
        ),
      ]);
    },
  },
  {
    code: "dml.d1.agent_user_profiles.save_once",
    table: "agent_user_profiles",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      // The profile upsert + the idempotency-key insert land in
      // ONE batch (the #3261 Idempotent Receiver rule); the entry
      // is keyed on the profile table, the batch's primary row.
      // #5160 — the lookup-index rewrite rides the same batch:
      // a user save that changes a contact value must re-index
      // it, or the lookup would keep resolving the old value.
      const profile = reqValues(params) as typeof agentUserProfiles.$inferInsert;
      const idempotencyKey = reqString(params, "idempotencyKey");
      const createdAtMs = reqNumber(params, "createdAtMs");
      const indexRows = reqIndexRows(params);
      type BatchStatement = Parameters<typeof db.batch>[0][number];
      const statements: BatchStatement[] = [
        // #5160 — a keyed save supersedes the legacy login row
        // for the same login (a save after the refresh re-keyed
        // the identity must not leave two rows behind). The
        // delete runs first in the same batch; it deletes 0 rows
        // when no legacy row exists.
        db
          .delete(agentUserProfiles)
          .where(
            and(
              eq(agentUserProfiles.userLogin, profile.userLogin),
              isNull(agentUserProfiles.internalUserId),
            ),
          ),
        db
          .insert(agentUserProfiles)
          .values(profile)
          .onConflictDoUpdate({
            // #5160 — the upsert target is the (internalUserId,
            // tenantId) key. The save carries the FULL merged
            // row (the route reads the stored row first), so the
            // set writes the IDP columns too: a user save that
            // dropped them would silently un-record the
            // provenance a later refresh relies on. The route —
            // not the upsert — owns which columns a user edit
            // may change.
            target: [agentUserProfiles.internalUserId, agentUserProfiles.tenantId],
            set: {
              userLogin: profile.userLogin,
              displayName: profile.displayName,
              phone: profile.phone,
              email: profile.email,
              updatedAtMs: profile.updatedAtMs,
              idpIssuer: profile.idpIssuer,
              idpAttributes: profile.idpAttributes,
              provenance: profile.provenance,
              idpUpdatedAtMs: profile.idpUpdatedAtMs,
            },
          }),
        db.insert(agentProfileIdempotencyKeys).values({
          idempotencyKey,
          userLogin: profile.userLogin,
          createdAtMs,
        }),
      ];
      if (profile.internalUserId && profile.tenantId) {
        statements.push(
          db
            .delete(agentIdentityAttributeIndex)
            .where(
              and(
                eq(agentIdentityAttributeIndex.tenantId, profile.tenantId),
                eq(agentIdentityAttributeIndex.internalUserId, profile.internalUserId),
              ),
            ),
        );
        if (indexRows.length > 0) {
          // #7523 — one row per statement (D1 100 bound
          // parameters per statement); same atomic batch.
          statements.push(
            ...indexRows.map((row) =>
              db.insert(agentIdentityAttributeIndex).values(row),
            ),
          );
        }
      }
      return db.batch(statements as unknown as Parameters<typeof db.batch>[0]);
    },
  },
  {
    code: "dml.d1.agent_proposals.propose",
    table: "agent_proposals",
    operation: "insert",
    form: "builder",
    run: async (db, params) => {
      // The proposal row + its creation transition land in ONE
      // batch; the entry is keyed on the proposal table.
      const id = reqString(params, "id");
      const title = reqString(params, "title");
      const summary = reqString(params, "summary");
      const proposerAgent = reqString(params, "proposerAgent");
      const principal = reqString(params, "principal");
      const atMs = reqNumber(params, "atMs");
      return db.batch([
        db.insert(agentProposals).values({
          id,
          title,
          summary,
          proposerAgent,
          principal,
          state: "proposed",
          createdAtMs: atMs,
          updatedAtMs: atMs,
        }),
        db.insert(agentProposalTransitions).values({
          id: `${id}:created`,
          proposalId: id,
          fromState: null,
          toState: "proposed",
          actor: proposerAgent,
          gateRef: null,
          createdAtMs: atMs,
        }),
      ]);
    },
  },
  {
    code: "dml.d1.agent_proposals.transition",
    table: "agent_proposals",
    operation: "update",
    form: "builder",
    run: async (db, params) => {
      // The state update + the transition row land in ONE batch.
      const proposalId = reqString(params, "proposalId");
      const fromState = reqString(params, "fromState");
      const toState = reqString(params, "toState");
      const actor = reqString(params, "actor");
      const atMs = reqNumber(params, "atMs");
      const transitionId = reqString(params, "transitionId");
      const gateRef = params.gateRef;
      if (gateRef !== null && gateRef !== undefined && typeof gateRef !== "string") {
        throw new Error('DML param "gateRef" must be a string or null');
      }
      return db.batch([
        db
          .update(agentProposals)
          .set({ state: toState, updatedAtMs: atMs })
          .where(eq(agentProposals.id, proposalId)),
        db.insert(agentProposalTransitions).values({
          id: transitionId,
          proposalId,
          fromState,
          toState,
          actor,
          gateRef: (gateRef as string | null) ?? null,
          createdAtMs: atMs,
        }),
      ]);
    },
  },
];

/* ------------------------------------------------------------------ */
/* Marketplace — D1MarketplaceRepository (#2345 step 3a)               */
/* The assembly moves here verbatim (columnMap lookup with prop      */
/* fallback + IDENT test, null/undefined skipping in WHERE, boolean  */
/* 0/1 mapping, orderBy allow-list of map keys AND values). The      */
/* adapter keeps row mapping (fromRow), the D-E.2 verification, and   */
/* the existed/post-delete orchestration.                             */
/* ------------------------------------------------------------------ */

const MARKETPLACE_IDENT = /^[a-z][a-z0-9_]*$/;
type MarketplaceColumnMap = Record<string, string>;

function marketplaceCol(
  table: string,
  columnMap: MarketplaceColumnMap,
  prop: string,
): string {
  const col = columnMap[prop] || prop;
  if (!MARKETPLACE_IDENT.test(col)) {
    throw new Error(`Invalid column for ${table}: ${prop}`);
  }
  return col;
}

function marketplaceWhere(
  table: string,
  columnMap: MarketplaceColumnMap,
  where?: Record<string, unknown>,
): SQL | null {
  if (!where) return null;
  const clauses: SQL[] = [];
  for (const [key, value] of Object.entries(where)) {
    if (value === undefined || value === null) continue;
    const bound = typeof value === "boolean" ? (value ? 1 : 0) : value;
    clauses.push(
      sql`${sql.identifier(marketplaceCol(table, columnMap, key))} = ${bound}`,
    );
  }
  return clauses.length > 0 ? sql.join(clauses, sql` AND `) : null;
}

function marketplaceOrder(
  table: string,
  columnMap: MarketplaceColumnMap,
  orderBy?: string,
): SQL | null {
  if (!orderBy) return null;
  const allowed = new Set([
    ...Object.values(columnMap),
    ...Object.keys(columnMap),
  ]);
  const terms: SQL[] = [];
  for (const part of orderBy.split(",")) {
    const m = part.trim().match(/^([a-z][a-z0-9_]*)(?:\s+(ASC|DESC))?$/i);
    if (!m || !allowed.has(m[1])) {
      throw new Error(`Invalid orderBy for ${table}: ${orderBy}`);
    }
    terms.push(
      sql`${sql.identifier(m[1])} ${sql.raw((m[2] || "ASC").toUpperCase())}`,
    );
  }
  return sql.join(terms, sql`, `);
}

function marketplaceFindMany(
  table: string,
  columnMap: MarketplaceColumnMap,
): (params: DmlParams) => SQL {
  return (params) => {
    let query = sql`SELECT * FROM ${sql.identifier(table)}`;
    const where = marketplaceWhere(
      table,
      columnMap,
      params.where as Record<string, unknown> | undefined,
    );
    if (where) query = sql`${query} WHERE ${where}`;
    const order = marketplaceOrder(
      table,
      columnMap,
      params.orderBy as string | undefined,
    );
    if (order) query = sql`${query} ORDER BY ${order}`;
    const limit = params.limit as number | undefined;
    if (limit) query = sql`${query} LIMIT ${limit}`;
    const offset = params.offset as number | undefined;
    if (offset) query = sql`${query} OFFSET ${offset}`;
    return query;
  };
}

function marketplaceFindById(
  table: string,
  columnMap: MarketplaceColumnMap,
  idField: string,
): (params: DmlParams) => SQL {
  return (params) =>
    sql`SELECT * FROM ${sql.identifier(table)} WHERE ${sql.identifier(marketplaceCol(table, columnMap, idField))} = ${reqString(params, "id")} LIMIT 1`;
}

function marketplaceCreate(
  table: string,
  columnMap: MarketplaceColumnMap,
): (params: DmlParams) => SQL {
  return (params) => {
    const record = reqRecord(params, "record");
    const cols: string[] = [];
    const values: unknown[] = [];
    for (const [prop, val] of Object.entries(record)) {
      cols.push(marketplaceCol(table, columnMap, prop));
      values.push(typeof val === "boolean" ? (val ? 1 : 0) : val);
    }
    const placeholders = sql.join(
      values.map((v) => sql`${v}`),
      sql`, `,
    );
    return sql`INSERT INTO ${sql.identifier(table)} (${sql.raw(cols.join(", "))}) VALUES (${placeholders})`;
  };
}

/**
 * #7252 — the seed insert: INSERT OR IGNORE, mirroring
 * marketplaceCreate exactly except the verb. A concurrent second
 * seed of the same row is a no-op instead of a UNIQUE failure, so
 * two concurrent ensures converge instead of racing. Registered
 * as operation "upsert" per the #6699 precedent (INSERT OR IGNORE
 * is the upsert form).
 */
function marketplaceCreateIfNotExists(
  table: string,
  columnMap: MarketplaceColumnMap,
): (params: DmlParams) => SQL {
  return (params) => {
    const record = reqRecord(params, "record");
    const cols: string[] = [];
    const values: unknown[] = [];
    for (const [prop, val] of Object.entries(record)) {
      cols.push(marketplaceCol(table, columnMap, prop));
      values.push(typeof val === "boolean" ? (val ? 1 : 0) : val);
    }
    const placeholders = sql.join(
      values.map((v) => sql`${v}`),
      sql`, `,
    );
    return sql`INSERT OR IGNORE INTO ${sql.identifier(table)} (${sql.raw(cols.join(", "))}) VALUES (${placeholders})`;
  };
}

function marketplaceUpdate(
  table: string,
  columnMap: MarketplaceColumnMap,
  idField: string,
): (params: DmlParams) => SQL {
  return (params) => {
    const id = reqString(params, "id");
    const updates = reqRecord(params, "updates");
    const sets: SQL[] = [];
    for (const [prop, val] of Object.entries(updates)) {
      if (prop === idField || val === undefined) continue;
      const bound = typeof val === "boolean" ? (val ? 1 : 0) : val;
      sets.push(
        sql`${sql.identifier(marketplaceCol(table, columnMap, prop))} = ${bound}`,
      );
    }
    // The adapter refuses an empty set before calling (returns
    // findById); an empty set reaching the thunk is a caller error.
    if (sets.length === 0) {
      throw new Error(`No updatable fields for ${table}`);
    }
    return sql`UPDATE ${sql.identifier(table)} SET ${sql.join(sets, sql`, `)} WHERE ${sql.identifier(marketplaceCol(table, columnMap, idField))} = ${id}`;
  };
}

function marketplaceDelete(
  table: string,
  columnMap: MarketplaceColumnMap,
  idField: string,
): (params: DmlParams) => SQL {
  return (params) =>
    sql`DELETE FROM ${sql.identifier(table)} WHERE ${sql.identifier(marketplaceCol(table, columnMap, idField))} = ${reqString(params, "id")}`;
}

function marketplaceCount(
  table: string,
  columnMap: MarketplaceColumnMap,
): (params: DmlParams) => SQL {
  return (params) => {
    let query = sql`SELECT COUNT(*) AS count FROM ${sql.identifier(table)}`;
    const where = marketplaceWhere(
      table,
      columnMap,
      params.where as Record<string, unknown> | undefined,
    );
    if (where) query = sql`${query} WHERE ${where}`;
    return query;
  };
}

function marketplaceTableEntries(
  table: string,
  columnMap: MarketplaceColumnMap,
  idField: string,
): DmlCatalogueEntry[] {
  return [
    {
      code: `dml.d1.${table}.find_many`,
      table,
      operation: "read",
      form: "build",
      mode: "all",
      build: marketplaceFindMany(table, columnMap),
    },
    {
      code: `dml.d1.${table}.find_one`,
      table,
      operation: "read",
      form: "build",
      mode: "all",
      build: marketplaceFindById(table, columnMap, idField),
    },
    {
      code: `dml.d1.${table}.create`,
      table,
      operation: "insert",
      form: "build",
      mode: "run",
      build: marketplaceCreate(table, columnMap),
    },
    {
      // #7252: the seed insert — INSERT OR IGNORE, so a concurrent
      // second ensure is a no-op instead of a UNIQUE failure.
      // operation "upsert" per the #6699 precedent; upserts are
      // fully retryable by kind, so no idempotent flag.
      code: `dml.d1.${table}.create_if_not_exists`,
      table,
      operation: "upsert",
      form: "build",
      mode: "run",
      build: marketplaceCreateIfNotExists(table, columnMap),
    },
    {
      code: `dml.d1.${table}.update`,
      table,
      operation: "update",
      form: "build",
      mode: "run",
      // #4930: pure-assignment SET (column = bound literal) by id —
      // re-setting the same values is a no-op, so the entry is safe
      // to retry under redelivery. (The counter step below is NOT
      // flagged: col = col + delta double-counts on re-execution.)
      idempotent: true,
      build: marketplaceUpdate(table, columnMap, idField),
    },
    {
      code: `dml.d1.${table}.delete`,
      table,
      operation: "delete",
      form: "build",
      mode: "run",
      // #4930: delete by id — re-deleting a missing row is a no-op,
      // so the entry is safe to retry under redelivery.
      idempotent: true,
      build: marketplaceDelete(table, columnMap, idField),
    },
    {
      code: `dml.d1.${table}.count`,
      table,
      operation: "read",
      form: "build",
      mode: "all",
      build: marketplaceCount(table, columnMap),
    },
    {
      // The generic counter step the old adapter performed with a
      // raw UPDATE (one mechanism for every counter column, on
      // every marketplace table). The counter name is validated
      // through the table's column map (prop fallback + IDENT
      // test) exactly as the old col() lookup did, so an unknown
      // counter is rejected fail-closed instead of interpolated.
      code: `dml.d1.${table}.increment_counter`,
      table,
      operation: "update",
      form: "build",
      mode: "run",
      build: (params) => {
        const col = marketplaceCol(table, columnMap, reqString(params, "counter"));
        const idCol = marketplaceCol(table, columnMap, idField);
        return sql`UPDATE ${sql.identifier(table)} SET ${sql.identifier(col)} = ${sql.identifier(col)} + ${reqNumber(params, "delta")} WHERE ${sql.identifier(idCol)} = ${reqString(params, "id")}`;
      },
    },
  ];
}

const MARKETPLACE_ENTRIES: DmlCatalogueEntry[] = [
  ...marketplaceTableEntries("agent_categories", CATEGORY_COLUMN_MAP, "id"),
  ...marketplaceTableEntries("agent_external_ads", EXTERNAL_AD_COLUMN_MAP, "id"),
  ...marketplaceTableEntries("agent_ads", AD_COLUMN_MAP, "id"),
  {
    code: "dml.d1.agent_ads.increment_all_impressions",
    table: "agent_ads",
    operation: "update",
    form: "build",
    mode: "run",
    build: (params) =>
      sql`UPDATE ${sql.identifier("agent_ads")} SET ${sql.identifier("impressions")} = ${sql.identifier("impressions")} + ${reqNumber(params, "delta")}`,
  },
  ...marketplaceTableEntries("agent_referrals", REFERRAL_COLUMN_MAP, "id"),
];

/* ------------------------------------------------------------------ */
/* mas_events — D1AuditEventStore (#6102)                               */
/* ------------------------------------------------------------------ */

/**
 * #6102 — the nullable-string param: envelope columns and the
 * expected tail are explicitly null (never undefined, never
 * invented — the #6100 rule), so the thunk requires the key and
 * accepts a string or null.
 */
function reqNullableString(params: DmlParams, name: string): string | null {
  const value = params[name];
  if (value !== null && typeof value !== "string") {
    throw new Error(`DML param "${name}" must be a string or null`);
  }
  return value as string | null;
}

/**
 * #6102 — the chained insert: one statement that inserts only
 * while the tail is still the tail the caller read. The WHERE
 * clause compares the live tail (rowid order) against the
 * expected tail with IS, so genesis works too: an empty table's
 * tail subquery is NULL, and NULL IS NULL. When another writer
 * lands first the WHERE matches nothing, the statement writes 0
 * rows (meta.changes 0), and the adapter re-reads the tail and
 * retries — the cross-instance no-fork mechanism. A duplicate id
 * throws (PRIMARY KEY), never a silent 0.
 */
function masEventsInsertChained(params: DmlParams): SQL {
  const id = reqString(params, "id");
  const sessionId = reqString(params, "sessionId");
  const type = reqString(params, "type");
  const agent = reqString(params, "agent");
  const payload = reqString(params, "payload");
  const createdAt = reqString(params, "createdAt");
  const previousEventHash = reqNullableString(params, "previousEventHash");
  const eventHash = reqString(params, "eventHash");
  const platformId = reqNullableString(params, "platformId");
  const tenantId = reqNullableString(params, "tenantId");
  const principalId = reqNullableString(params, "principalId");
  const correlationId = reqNullableString(params, "correlationId");
  const traceId = reqNullableString(params, "traceId");
  const expectedTail = reqNullableString(params, "expectedTail");
  return sql`INSERT INTO mas_events (id, session_id, type, agent, payload, created_at, previous_event_hash, event_hash, platform_id, tenant_id, principal_id, correlation_id, trace_id) SELECT ${id}, ${sessionId}, ${type}, ${agent}, ${payload}, ${createdAt}, ${previousEventHash}, ${eventHash}, ${platformId}, ${tenantId}, ${principalId}, ${correlationId}, ${traceId} WHERE (SELECT event_hash FROM mas_events ORDER BY rowid DESC LIMIT 1) IS ${expectedTail}`;
}

/** #6102 — the chain tail: the newest row's event_hash by insertion order. */
function masEventsReadTailHash(): SQL {
  return sql`SELECT event_hash FROM mas_events ORDER BY rowid DESC LIMIT 1`;
}

/**
 * #6102 — the chain window for the checkpointed verifier: rows
 * after a rowid, in insertion order. rowid is the chain's order
 * and the builder cannot express it, so the window lives here.
 */
function masEventsReadChainWindow(params: DmlParams): SQL {
  const afterRowId = reqNumber(params, "afterRowId");
  let query = sql`SELECT rowid, id, session_id, type, agent, payload, created_at, previous_event_hash, event_hash FROM mas_events WHERE rowid > ${afterRowId} ORDER BY rowid ASC`;
  const limit = params.limit;
  if (typeof limit === "number" && Number.isFinite(limit)) {
    query = sql`${query} LIMIT ${limit}`;
  }
  return query;
}

const MAS_EVENTS_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.mas_events.insert_chained",
    table: "mas_events",
    operation: "insert",
    form: "build",
    mode: "run",
    build: masEventsInsertChained,
  },
  {
    code: "dml.d1.mas_events.read_tail_hash",
    table: "mas_events",
    operation: "read",
    form: "build",
    mode: "all",
    build: masEventsReadTailHash,
  },
  {
    code: "dml.d1.mas_events.read_chain_window",
    table: "mas_events",
    operation: "read",
    form: "build",
    mode: "all",
    build: masEventsReadChainWindow,
  },
];

/* ------------------------------------------------------------------ */
/* mas_messages — D1 message adapter (#7977)                            */
/* ------------------------------------------------------------------ */

/**
 * #7977 — transcript/message-log reads order by rowid (insertion
 * order; upsert-by-id preserves the first-insert rowid). The
 * builder cannot express rowid, so both reads live here per the
 * #4384 pin, exactly as the mas_events chain reads do.
 */
function masMessagesReadActorTranscript(params: DmlParams): SQL {
  const sessionId = reqString(params, "sessionId");
  const agent = reqString(params, "agent");
  return sql`SELECT content FROM mas_messages WHERE session_id = ${sessionId} AND agent = ${agent} ORDER BY rowid ASC`;
}

function masMessagesReadHistory(params: DmlParams): SQL {
  const sessionId = reqString(params, "sessionId");
  const agent = reqString(params, "agent");
  const limit = reqNumber(params, "limit");
  return sql`SELECT id, session_id, role, content, agent, created_at FROM mas_messages WHERE session_id = ${sessionId} AND agent <> ${agent} ORDER BY created_at DESC, rowid DESC LIMIT ${limit}`;
}

const MAS_MESSAGES_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.mas_messages.read_actor_transcript",
    table: "mas_messages",
    operation: "read",
    form: "build",
    mode: "all",
    build: masMessagesReadActorTranscript,
  },
  {
    code: "dml.d1.mas_messages.read_history",
    table: "mas_messages",
    operation: "read",
    form: "build",
    mode: "all",
    build: masMessagesReadHistory,
  },
];

/* ------------------------------------------------------------------ */
/* Fragments — SQL shapes the builder cannot express, resolved by     */
/* code and passed into the adapter's own builder call.               */
/* ------------------------------------------------------------------ */

const FRAGMENT_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.agent_code_redemption_counts.increment_redemption_count",
    table: "agent_code_redemption_counts",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentCodeRedemptionCounts.redemptionCount} + 1`,
  },
  {
    code: "dml.d1.agent_referral_codes.increment_redemption_count",
    table: "agent_referral_codes",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentReferralCodes.redemptionCount} + 1`,
  },
  {
    code: "dml.d1.agent_referral_code_rules.increment_redemption_count",
    table: "agent_referral_code_rules",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentReferralCodeRules.redemptionCount} + 1`,
  },
  {
    code: "dml.d1.agent_code_run_balances.increment_runs",
    table: "agent_code_run_balances",
    operation: "update",
    form: "fragment",
    fragment: (params) =>
      sql`${agentCodeRunBalances.runsRemaining} + ${reqNumber(params, "delta")}`,
  },
  {
    code: "dml.d1.agent_code_run_balances.decrement_run",
    table: "agent_code_run_balances",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentCodeRunBalances.runsRemaining} - 1`,
  },
  {
    code: "dml.d1.agent_approved_free_quota_counts.increment_used",
    table: "agent_approved_free_quota_counts",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentApprovedFreeQuotaCounts.used} + 1`,
  },
  {
    code: "dml.d1.agent_free_run_counts.increment_used",
    table: "agent_free_run_counts",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentFreeRunCounts.used} + 1`,
  },
  {
    code: "dml.d1.agent_runs_pack_balances.increment_runs",
    table: "agent_runs_pack_balances",
    operation: "update",
    form: "fragment",
    fragment: (params) =>
      sql`${agentRunsPackBalances.runsRemaining} + ${reqNumber(params, "delta")}`,
  },
  {
    code: "dml.d1.agent_runs_pack_balances.decrement_run",
    table: "agent_runs_pack_balances",
    operation: "update",
    form: "fragment",
    fragment: () => sql`${agentRunsPackBalances.runsRemaining} - 1`,
  },
  {
    code: "dml.d1.agent_async_jobs.stale_guard",
    table: "agent_async_jobs",
    operation: "read",
    form: "fragment",
    // The conditional-upsert staleness guard: the stored row wins
    // unless the incoming row is newer. The builder cannot name
    // the excluded.* row; this fragment is the only place that
    // reference lives.
    fragment: () => sql.raw("excluded.updated_at"),
  },
];

/* ------------------------------------------------------------------ */
/* user_request_quota_charges — D1UserRequestQuota (#6699)             */
/* ------------------------------------------------------------------ */

/**
 * #6699 — the conditional quota charge: one statement that inserts
 * the run's charge only while the window is below its limit (or
 * the run is already counted), so the #2842 one-pool limit holds
 * under concurrency without a DO thread. INSERT OR IGNORE on the
 * (tenant, user, window, run) PK makes a redelivery a no-op.
 */
function userRequestQuotaChargeIfBelowLimit(params: DmlParams): SQL {
  const tenantId = reqString(params, "tenantId");
  const userLogin = reqString(params, "userLogin");
  const windowKind = reqString(params, "windowKind");
  const windowKey = reqString(params, "windowKey");
  const kind = reqString(params, "kind");
  const runId = reqString(params, "runId");
  const nowMs = reqNumber(params, "nowMs");
  const limit = reqNumber(params, "limit");
  return sql`INSERT OR IGNORE INTO user_request_quota_charges (tenant_id, user_login, window_kind, window_key, kind, run_id, charged_at) SELECT ${tenantId}, ${userLogin}, ${windowKind}, ${windowKey}, ${kind}, ${runId}, ${nowMs} WHERE EXISTS (SELECT 1 FROM user_request_quota_charges WHERE tenant_id = ${tenantId} AND user_login = ${userLogin} AND window_kind = ${windowKind} AND window_key = ${windowKey} AND run_id = ${runId}) OR (SELECT COUNT(*) FROM user_request_quota_charges WHERE tenant_id = ${tenantId} AND user_login = ${userLogin} AND window_kind = ${windowKind} AND window_key = ${windowKey}) < ${limit}`;
}

const USER_REQUEST_QUOTA_ENTRIES: DmlCatalogueEntry[] = [
  {
    code: "dml.d1.user_request_quota_charges.charge_if_below_limit",
    table: "user_request_quota_charges",
    operation: "upsert",
    form: "build",
    mode: "run",
    build: userRequestQuotaChargeIfBelowLimit,
  },
];


/* ------------------------------------------------------------------ */
/* mas_async_jobs — D1AsyncJobStore (#7505)                            */
/* ------------------------------------------------------------------ */

/**
 * The async-job ledger's statements, carried verbatim from the
 * retired DO adapter. Build form with the exact legacy SQL text:
 * the guarded transitions (claim above all) keep their single-
 * statement atomicity, and the changes count verifies them.
 * Params are named per statement; nullable columns bind null.
 */
function asyncJobEntry(
  action: string,
  operation: DmlCatalogueEntry["operation"],
  mode: "all" | "run",
  build: (params: DmlParams) => SQL,
): DmlCatalogueEntry {
  return {
    code: `dml.d1.mas_async_jobs.${action}`,
    table: "mas_async_jobs",
    operation,
    form: "build",
    mode,
    build,
  };
}

const MAS_ASYNC_JOB_ENTRIES: DmlCatalogueEntry[] = [
  asyncJobEntry("prune_terminal_before", "delete", "run", (p) =>
    sql`DELETE FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status IN ('completed', 'failed') AND created_at < ${p.cutoffIso}`),
  asyncJobEntry("prune_terminal_to_cap", "delete", "run", (p) =>
    sql`DELETE FROM mas_async_jobs WHERE job_id IN (SELECT job_id FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status IN ('completed', 'failed') ORDER BY created_at DESC LIMIT -1 OFFSET ${reqNumber(p, "cap")})`),
  asyncJobEntry("insert_queued", "insert", "run", (p) =>
    sql`INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, created_at, updated_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, trigger, triggered_by, schedule_id, tenant_id) VALUES (${p.jobId}, ${p.sessionId}, ${p.capability}, ${p.displayName}, 'queued', ${p.payloadJson}, ${p.nowIso}, ${p.nowIso}, ${p.parentJobId ?? null}, ${p.jobKind ?? "main"}, ${p.channel ?? null}, ${p.notBefore ?? null}, ${p.stage ?? null}, ${p.chainId ?? null}, ${p.trigger ?? null}, ${p.triggeredBy ?? null}, ${p.scheduleId ?? null}, ${p.tenantId ?? null})`),
  asyncJobEntry("fail_queued", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET status = 'failed', error = ${p.error}, error_code = ${p.errorCode ?? null}, last_activity_at = ${p.nowIso}, updated_at = ${p.nowIso}, completed_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'queued'`),
  asyncJobEntry("insert_terminal", "insert", "run", (p) =>
    sql`INSERT INTO mas_async_jobs (job_id, session_id, capability, display_name, status, payload_json, result_json, error, created_at, updated_at, completed_at, job_kind, stage, chain_id, trigger, triggered_by, schedule_id, last_activity_at) VALUES (${p.jobId}, ${p.sessionId}, ${p.capability}, ${p.displayName}, ${p.status}, ${p.payloadJson}, ${p.resultJson}, ${p.error}, ${p.nowIso}, ${p.nowIso}, ${p.nowIso}, ${p.jobKind ?? "main"}, ${p.stage ?? null}, ${p.chainId ?? null}, ${p.trigger ?? null}, ${p.triggeredBy ?? null}, ${p.scheduleId ?? null}, ${p.nowIso})`),
  asyncJobEntry("claim", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET status = 'running', started_at = ${p.nowIso}, last_activity_at = ${p.nowIso}, updated_at = ${p.nowIso}, host_version = ${p.hostVersion ?? null} WHERE job_id = ${p.jobId} AND session_id = ${p.sessionId} AND status = 'queued'`),
  asyncJobEntry("complete", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET status = 'completed', result_json = ${p.resultJson}, response_status = ${p.responseStatus ?? null}, last_activity_at = ${p.nowIso}, updated_at = ${p.nowIso}, completed_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'running'`),
  asyncJobEntry("fail_running", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET status = 'failed', error = ${p.error}, error_code = ${p.errorCode ?? null}, last_activity_at = ${p.nowIso}, updated_at = ${p.nowIso}, completed_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'running'`),
  asyncJobEntry("reap_stale_running", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET status = 'failed', error = ${p.error}, error_code = ${p.errorCode ?? null}, updated_at = ${p.nowIso}, completed_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'running'`),
  asyncJobEntry("attempts_json_for_job", "read", "all", (p) =>
    sql`SELECT attempts_json FROM mas_async_jobs WHERE job_id = ${p.jobId}`),
  asyncJobEntry("set_attempts_json", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET attempts_json = ${p.attemptsJson} WHERE job_id = ${p.jobId}`),
  asyncJobEntry("chain_attempt_rows", "read", "all", (p) =>
    sql`SELECT job_id, attempts_json FROM mas_async_jobs WHERE chain_id = ${p.chainId} AND session_id = ${p.sessionId}`),
  asyncJobEntry("mark_stuck_alerted", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET stuck_alerted_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'running' AND stuck_alerted_at IS NULL`),
  asyncJobEntry("heartbeat", "update", "run", (p) =>
    sql`UPDATE mas_async_jobs SET last_activity_at = ${p.nowIso} WHERE job_id = ${p.jobId} AND status = 'running'`),
  asyncJobEntry("get_row", "read", "all", (p) =>
    sql`SELECT job_id, session_id, capability, display_name, status, result_json, response_status, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version FROM mas_async_jobs WHERE job_id = ${p.jobId} AND session_id = ${p.sessionId}`),
  asyncJobEntry("list_rows", "read", "all", (p) =>
    sql`SELECT job_id, session_id, capability, display_name, status, result_json, error, created_at, updated_at, started_at, completed_at, parent_job_id, job_kind, channel, not_before, stage, chain_id, stuck_alerted_at, trigger, triggered_by, schedule_id, tenant_id, last_activity_at, error_code, host_version FROM mas_async_jobs WHERE session_id = ${p.sessionId} ORDER BY created_at DESC LIMIT ${reqNumber(p, "limit")}`),
  asyncJobEntry("list_queued", "read", "all", (p) =>
    sql`SELECT job_id, not_before FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status = 'queued' ORDER BY created_at ASC LIMIT 100`),
  asyncJobEntry("get_execution_state", "read", "all", (p) =>
    sql`SELECT status, not_before FROM mas_async_jobs WHERE job_id = ${p.jobId} AND session_id = ${p.sessionId}`),
  asyncJobEntry("get_claimed", "read", "all", (p) =>
    sql`SELECT capability, payload_json, stage, chain_id, tenant_id FROM mas_async_jobs WHERE job_id = ${p.jobId} AND session_id = ${p.sessionId}`),
  asyncJobEntry("get_retry_source", "read", "all", (p) =>
    sql`SELECT job_id, capability, display_name, status, payload_json, parent_job_id, job_kind, channel, stage, chain_id, trigger, triggered_by, schedule_id FROM mas_async_jobs WHERE job_id = ${p.jobId} AND session_id = ${p.sessionId}`),
  asyncJobEntry("list_session_payloads", "read", "all", (p) =>
    sql`SELECT job_id, status, payload_json, capability FROM mas_async_jobs WHERE session_id = ${p.sessionId}`),
  asyncJobEntry("chain_rows", "read", "all", (p) =>
    sql`SELECT job_id, stage, status, payload_json, result_json, error, created_at, parent_job_id, attempts_json FROM mas_async_jobs WHERE chain_id = ${p.chainId} AND session_id = ${p.sessionId} ORDER BY created_at ASC`),
  asyncJobEntry("workflow_run_rows", "read", "all", (p) =>
    sql`SELECT * FROM mas_async_jobs WHERE session_id = ${p.sessionId} ORDER BY created_at DESC LIMIT ${reqNumber(p, "limit")}`),
  asyncJobEntry("list_running", "read", "all", (p) =>
    sql`SELECT job_id, session_id, capability, display_name, payload_json, status, started_at, stuck_alerted_at, last_activity_at, host_version, created_at FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status = 'running' ORDER BY created_at ASC LIMIT ${reqNumber(p, "limit")}`),
  asyncJobEntry("active_job_payloads", "read", "all", () =>
    sql`SELECT payload_json FROM mas_async_jobs WHERE status IN ('queued', 'running')`),
  asyncJobEntry("count_by_status", "read", "all", (p) =>
    sql`SELECT status, COUNT(*) AS n FROM mas_async_jobs WHERE session_id = ${p.sessionId} GROUP BY status`),
  asyncJobEntry("delete_by_statuses", "delete", "run", (p) => {
    const statuses = p.statuses;
    if (!Array.isArray(statuses) || statuses.length === 0) {
      throw new Error(`DML param "statuses" must be a non-empty array`);
    }
    return sql`DELETE FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status IN (${sql.join(statuses.map((s) => sql`${s}`), sql`, `)})`;
  }),
  asyncJobEntry("delete_all_non_running", "delete", "run", (p) =>
    sql`DELETE FROM mas_async_jobs WHERE session_id = ${p.sessionId} AND status <> 'running'`),
];

/** Every D1 builder-DML entry, in registration order. */
const UNIFIED_SCHEDULE_SETTINGS_ENTRIES: DmlCatalogueEntry[] = [ { code: "dml.d1.unified_schedule_settings.read", table: "unified_schedule_settings", operation: "read", form: "builder", run: async (db, params) => db.select({ value: unifiedScheduleSettings.value }).from(unifiedScheduleSettings).where(eq(unifiedScheduleSettings.key, reqString(params, "key"))).limit(1) }, { code: "dml.d1.unified_schedule_settings.upsert", table: "unified_schedule_settings", operation: "upsert", form: "builder", run: async (db, params) => { const values = { key: reqString(params, "key"), value: reqString(params, "value"), updatedAt: reqString(params, "updatedAt") }; await db.insert(unifiedScheduleSettings).values(values).onConflictDoUpdate({ target: unifiedScheduleSettings.key, set: { value: values.value, updatedAt: values.updatedAt } }); } }, ];
export const DML_CATALOGUE_ENTRIES: DmlCatalogueEntry[] = [
  ...FEED_DATASET_ENTRIES,
  ...INDEX_LIST_ENTRIES,
  ...QUOTE_SOURCE_ENTRIES,
  ...UNIFIED_SCHEDULE_SETTINGS_ENTRIES,
  ...RESOURCE_USAGE_ENTRIES,
  ...RESOURCE_ROLLUP_ENTRIES,
  ...BATCH_ENTRIES,
  ...MARKETPLACE_ENTRIES,
  ...MAS_EVENTS_ENTRIES,
  ...MAS_MESSAGES_ENTRIES,
  ...MAS_ASYNC_JOB_ENTRIES,
  ...USER_REQUEST_QUOTA_ENTRIES,
  ...FRAGMENT_ENTRIES,
];
