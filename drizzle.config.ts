import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/data/drizzleSchema.ts",
  out: "./src/data/migrations",
  tablesFilter: ["!_migrations"],
});
