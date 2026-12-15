import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/data/drizzleSchema.ts",
  out: "./src/data/migrations",
  tablesFilter: ["!_migrations"],
  // Owner directive 2026-12-13 (#7385): timestamp-prefixed migration
  // names so parallel lanes never collide on sequential numbers.
  // Existing migrations keep their names; new ones are timestamped.
  migrations: { prefix: "timestamp" },
});
