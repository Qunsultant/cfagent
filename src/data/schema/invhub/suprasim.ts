/** suprasim schema — invhub capability tables (split from drizzleSchema.ts, #7895). One owner per table; non-owners consume via gateway. */
import { foreignKey, index, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { masGoals } from "./suprares";
import { tenants, users } from "../sechub/suprawho";

export const masComparisonArmOutcomes = sqliteTable("mas_comparison_arm_outcomes", {
  id: text("id").primaryKey(),
  runId: text("run_id").notNull(),
  arm: text("arm").notNull(),
  candidateId: text("candidate_id").notNull(),
  structure: text("structure").notNull(),
  symbol: text("symbol").notNull(),
  status: text("status").notNull(),
  provenance: text("provenance").notNull(),
  createdAt: text("created_at").notNull(),
});

export const masScenarios = sqliteTable(
  "mas_scenarios",
  {
    id: text("id").primaryKey(),
    userLogin: text("user_login").notNull(),
    goalId: text("goal_id")
      .notNull()
      .references(() => masGoals.id),
    portfolioRefKind: text("portfolio_ref_kind").notNull(),
    portfolioRef: text("portfolio_ref"),
    shocksJson: text("shocks_json").notNull(),
    constraintsJson: text("constraints_json").notNull(),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    tenantId: text("tenant_id").references(() => tenants.id),
  },
  (table) => [
    foreignKey({
      name: "fk_mas_scenarios_user_login",
      columns: [table.tenantId, table.userLogin],
      foreignColumns: [users.tenantId, users.userLogin],
    }),
    index("idx_mas_scenarios_user_goal").on(table.userLogin, table.goalId),
    index("idx_mas_scenarios_goal_id").on(table.goalId),
    index("idx_mas_scenarios_tenant_id").on(table.tenantId),
    index("idx_mas_scenarios_tenant_user_login").on(table.tenantId, table.userLogin),
  ],
);
