import { defineConfig } from "drizzle-kit";

// Vendor-agnostic migration config (SW-19 residency-agnostic; ADD
// technology/cloud/vendor-agnostic principle). Drizzle Kit generates
// and applies migrations; the target is configuration, not code:
//   DATABASE_URL=file:./local.db            -> any SQLite/libSQL file
//   CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_DATABASE_ID + CLOUDFLARE_API_TOKEN
//                                           -> D1 over HTTP (adapter)
const remote =
  process.env.CLOUDFLARE_ACCOUNT_ID &&
  process.env.CLOUDFLARE_DATABASE_ID &&
  process.env.CLOUDFLARE_API_TOKEN;

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/data/drizzleSchema.ts",
  out: "./src/data/migrations",
  tablesFilter: ["!_migrations"],
  // Owner directive 2026-12-13 (#7385): timestamp-prefixed migration
  // names so parallel lanes never collide on sequential numbers.
  migrations: { prefix: "timestamp" },
  ...(remote
    ? {
        driver: "d1-http" as const,
        dbCredentials: {
          accountId: process.env.CLOUDFLARE_ACCOUNT_ID!,
          databaseId: process.env.CLOUDFLARE_DATABASE_ID!,
          token: process.env.CLOUDFLARE_API_TOKEN!,
        },
      }
    : {
        dbCredentials: {
          url: process.env.DATABASE_URL ?? "file:./local.db",
        },
      }),
});
