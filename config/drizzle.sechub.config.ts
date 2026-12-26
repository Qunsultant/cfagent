import { defineConfig } from "drizzle-kit";
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/supra/suprasec/data/drizzleSchema.ts",
  out: "./src/supra/suprasec/data/migrations",
  tablesFilter: ["!_migrations"],
  migrations: { prefix: "timestamp" },
});
