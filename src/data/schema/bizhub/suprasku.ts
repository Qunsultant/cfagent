/** suprasku schema — bizhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  unique,
} from "drizzle-orm/sqlite-core";

export const productVersions = sqliteTable("product_versions", {
  id: text("id").primaryKey(),
  productId: text("product_id").notNull(),
  family: text("family").notNull(),
  segment: text("segment").notNull(),
  version: text("version"),
  runs: integer("runs"),
  priceUSD: real("price_usd"),
  effectiveFrom: text("effective_from"),
  effectiveTo: text("effective_to"),
  approvalStatus: text("approval_status"),
  active: integer("active"),
  createdAt: text("created_at").notNull(),
});

/**
 * Commercial product bundles (#2781, Monetization Phase 2.15)
 * on D1. Bundles are OPERATOR DATA, not code: operators create
 * them; no bundle, price, or combination is hardcoded anywhere.
 * Bundle members live in the `agent_bundle_members` join table
 * (one row per member product, ≥2, unique) — S4 (#6118) replaced
 * the `member_product_ids` JSON array. DDL authority is the
 * schema-first path: this file + generated migration SQL,
 * applied by `scripts/ci/predeploy-d1-migrate.mjs`.
 */
export const agentProductBundles = sqliteTable("agent_product_bundles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  priceUSD: real("price_usd").notNull(),
  periodDays: integer("period_days").notNull(),
  includedRunsPerMember: integer("included_runs_per_member").notNull(),
  approvalStatus: text("approval_status").notNull().default("proposed"),
  approvedBy: text("approved_by"),
  approvedAtMs: integer("approved_at_ms"),
  active: integer("active").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * S4 (#6118) — the bundle-member join table: one row per member
 * product of a bundle. Replaces
 * `agent_product_bundles.member_product_ids` (JSON array,
 * dropped — owner-ruled DROP, no backfill; the join table starts
 * empty). The PK `(bundle_id, product_id)` enforces uniqueness
 * (a product appears once per bundle); the reverse index serves
 * "which bundles contain this product" (the entitlement read).
 */
export const agentBundleMembers = sqliteTable(
  "agent_bundle_members",
  {
    bundleId: text("bundle_id")
      .notNull()
      .references(() => agentProductBundles.id),
    productId: text("product_id")
      .notNull()
      .references(() => agentProducts.id),
  },
  (table) => [
    primaryKey({ columns: [table.bundleId, table.productId] }),
    index("idx_agent_bundle_members_product_id").on(table.productId),
  ],
);

/**
 * Store-managed commercial operator list (#2680). One row per
 * store operator login; operator data, never code. This schema
 * MAPS the table; it does not create it — DDL authority lives
 * in migration 0032 (src/data/migrationRunner.ts). The env list
 * (COMMERCIAL_STORE_OPERATORS) is NOT in this table: env
 * operators are bootstrap fallback, merged at read time by the
 * route handler, and never written here.
 */
export const agentStoreOperators = sqliteTable("agent_store_operators", {
  login: text("login").primaryKey(),
  addedBy: text("added_by").notNull(),
  addedAtMs: integer("added_at_ms").notNull(),
});

/**
 * Per-run price catalogue (#2185, sub-issue of #2012) on D1.
 * One row per family; operator data, never code. This schema MAPS
 * the table; it does not create it — DDL authority lives in
 * migration 0011 (src/data/migrationRunner.ts), and a test pins
 * that this mapping and that DDL agree on columns.
 */
export const agentPriceCatalogue = sqliteTable(
  "agent_price_catalogue",
  {
    /**
     * Issue #3289: the catalogue is versioned (migration 0058
     * rebuilds the table). The PRIMARY KEY is the composite
     * (product_id, segment, version) (#6117 key atomization —
     * the `cat-<family>-<segment>-v<version>` encoded id is
     * gone; `family` is no longer the key — one family has many
     * versions across segments).
     * This schema MAPS the table; it does not create it — DDL
     * authority lives in migration 0058
     * (src/data/migrationRunner.ts), and a test pins that this
     * mapping and that DDL agree on columns.
     */
    family: text("family").notNull(),
    priceUSD: real("price_usd").notNull(),
    updatedAtMs: integer("updated_at_ms").notNull(),
    // Approval state (#2547): migration 0027 adds these columns to
    // the 0011 table; existing rows default to 'proposed'. Migration
    // 0058 rebuilds the table and carries them into the new DDL.
    approvalStatus: text("approval_status").notNull().default("proposed"),
    approvedBy: text("approved_by"),
    approvedAtMs: integer("approved_at_ms"),
    // Version columns (#3289, migration 0058): the product this
    // version belongs to, the segment it is sellable to, the
    // per-product per-segment version number, and the effective
    // window (effectiveToMs null = open-ended).
    productId: text("product_id").notNull(),
    segment: text("segment").notNull().default("default"),
    version: integer("version").notNull(),
    effectiveFromMs: integer("effective_from_ms").notNull(),
    effectiveToMs: integer("effective_to_ms"),
  },
  (table) => [
    primaryKey({
      columns: [table.productId, table.segment, table.version],
    }),
  ],
);

/**
 * Products (#3289, migration 0058): product identity. A product
 * is the thing customers buy; its versions (plan rows for
 * subscriptions, catalogue rows for per-run) are the immutable
 * terms snapshots. This schema MAPS the table; DDL authority
 * lives in migration 0058 (src/data/migrationRunner.ts).
 */
export const agentProducts = sqliteTable("agent_products", {
  // #7827 item 5: SupraSet smart-seeding provenance columns lead
  // (migration 20261225235900_supraset_seed_provenance_7827), one table.
  seedHash: text("seed_hash"),
  seedVersion: integer("seed_version"),
  operatorModified: integer("operator_modified").default(0).notNull(),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  description: text("description"),
  /**
   * Issue #3246 (migration 0062) — the explicit ladder position:
   * 1 = the lowest rung, larger = higher; NULL = unranked (the
   * derived order applies). prod-free is seeded to rank 1.
   */
  rank: integer("rank"),
  createdAtMs: integer("created_at_ms").notNull(),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

/**
 * Issue #2345 (#1976 step 3a) — the marketplace tables, moved
 * from per-DO mas_* storage to the shared D1 database
 * (migration 0021). Column-for-column mirrors of the DO tables
 * (mas_categories / mas_referrals / mas_ads / mas_external_ads)
 * so the same records flow over both residencies; the DDL
 * authority is migration 0021 and a parity pin holds the two
 * together.
 */
export const agentCategories = sqliteTable("agent_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull(),
  isActive: integer("is_active").default(1),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const masCategories = sqliteTable("mas_categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  description: text("description").notNull(),
  icon: text("icon").notNull(),
  isActive: integer("is_active").default(1),
  sortOrder: integer("sort_order").default(0),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});
