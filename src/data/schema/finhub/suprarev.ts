/** suprarev schema — finhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import {
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { agentProducts, productVersions } from "../bizhub/suprasku";
import { tenants, users } from "../sechub/suprawho";

/**
 * Minimal double-entry journal (#2155, sub-issue of #2012). This
 * schema MAPS tables; it does not create them — DDL authority
 * lives in migration 0009 (src/data/migrationRunner.ts), and a
 * test pins that this mapping and that DDL agree on columns.
 * The chart is global (same codes for all tenants); entries are
 * tenant-scoped. This is a projection of the DO ledger, not a
 * second financial record.
 */
export const agentJournalAccounts = sqliteTable("agent_journal_accounts", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const agentJournalEntries = sqliteTable(
  "agent_journal_entries",
  {
    id: text("id").primaryKey(),
    transactionRef: text("transaction_ref").notNull(),
    accountCode: text("account_code")
      .notNull()
      .references(() => agentJournalAccounts.code),
    debitUSD: real("debit_usd").notNull(),
    creditUSD: real("credit_usd").notNull(),
    currency: text("currency").notNull(),
    tenantId: text("tenant_id").notNull(),
    runRequestId: text("run_request_id").notNull(),
    family: text("family").notNull(),
    /** Issue #3289: per-charge product/version/price recording (migration 0058). NULL on legacy rows; the mapping layer requires them for new per-run events. */
    productId: text("product_id").references(() => agentProducts.id),
    versionId: text("version_id").references(() => productVersions.id),
    priceUSD: real("price_usd"),
    createdAtMs: integer("created_at_ms").notNull(),
  },
  (table) => [
    index("agent_journal_entries_tenant_account_idx").on(table.tenantId, table.accountCode),
    index("agent_journal_entries_ref_idx").on(table.transactionRef),
    index("agent_journal_entries_account_code_fk_idx").on(table.accountCode),
    index("agent_journal_entries_product_id_fk_idx").on(table.productId),
    index("agent_journal_entries_version_id_fk_idx").on(table.versionId),
  ],
);

export const agentReferralEarnings = sqliteTable(
  "agent_referral_earnings",
  {
    id: text("id").primaryKey(),
    referrerUserId: text("referrer_user_id").notNull(),
    referredUserId: text("referred_user_id").notNull(),
    tenantId: text("tenant_id").notNull(),
    amountUSD: real("amount_usd").notNull(),
    redeemedAmountUSD: real("redeemed_amount_usd").notNull(),
    earnedAtMs: integer("earned_at_ms").notNull(),
    vestedAtMs: integer("vested_at_ms").notNull(),
    redeemedByRunId: text("redeemed_by_run_id"),
    redeemedAtMs: integer("redeemed_at_ms"),
  },
  (table) => [
    foreignKey({
      name: "fk_agent_referral_earnings_referrer",
      columns: [table.tenantId, table.referrerUserId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),
    foreignKey({
      name: "fk_agent_referral_earnings_referred",
      columns: [table.tenantId, table.referredUserId],
      foreignColumns: [users.tenantId, users.userLogin],
    })
      .onDelete("no action")
      .onUpdate("no action"),

    uniqueIndex("agent_referral_earnings_referred_idx").on(table.referredUserId),
    index("agent_referral_earnings_referrer_idx").on(table.referrerUserId, table.earnedAtMs),
    index("agent_referral_earnings_tenant_id_referrer_user_id_fk_idx").on(
      table.tenantId,
      table.referrerUserId,
    ),
    index("agent_referral_earnings_tenant_id_referred_user_id_fk_idx").on(
      table.tenantId,
      table.referredUserId,
    ),
  ],
);
