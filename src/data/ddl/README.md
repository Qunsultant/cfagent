# Externalized DDL & Provisioning by Data Source

Every persistence store has a **single canonical externalized source** so test, staging, and production environments can be created and upgraded reproducibly with zero hardcoded DDL in application code.

| Data Source | Canonical Definition / DDL Location | Apply / Provision Mechanism |
|---|---|---|
| **D1 (`AGENT_DB`)** | Schema: per-capability files under [`src/data/schema/`](../schema/) (3NF; barrel [`src/data/drizzleSchema.ts`](../drizzleSchema.ts))<br>Generated SQL & seeds: [`src/data/migrations/`](../migrations/) (`0000_initial_schema.sql`, `0001_seeds.sql`)<br>Bookkeeping SQL: [`src/data/ddl/d1/bookkeeping.sql`](./d1/bookkeeping.sql) | Pre-deploy only (`drizzle-kit migrate (drizzle.config.ts)` / `npx wrangler d1 migrations apply AGENT_DB --local \| --remote`); zero runtime D1 DDL (#7331) |
| **Durable Object SQLite (`cf_agents_jobs` / framework & compat)** | Indexes: [`src/data/ddl/do/do_framework_indexes.sql`](./do/do_framework_indexes.sql)<br>Legacy compat: [`src/data/ddl/do/do_legacy_compat.sql`](./do/do_legacy_compat.sql) | Applied per DO instance via `src/data/externalDdl.ts` / `doSchemaMigrations.ts` |
| **R2 (`REPORTS_BUCKET`)** | Declarative binding in [`wrangler.jsonc`](../../../wrangler.jsonc) (`iros`) | `npx wrangler r2 bucket create <bucket-name>` |
| **Vectorize (`VECTOR_MEMORY`)** | Declarative binding in [`wrangler.jsonc`](../../../wrangler.jsonc) (`vector-memory`) | `npx wrangler vectorize create <index-name> --dimensions=768 --metric=cosine` |
| **AI Search (`AI_SEARCH`) & Queues** | Declarative bindings in [`wrangler.jsonc`](../../../wrangler.jsonc) | `npx wrangler queues create <queue-name>` / Cloudflare AI Search namespace provisioning |

## Updating D1 Schema
1. Edit the owning capability's schema file under [`src/data/schema/<hub>/`](../schema/) (maintaining 3NF; one owner per table).
2. Run `npx drizzle-kit generate --name <change>` to emit the next SQL migration into `src/data/migrations/`.
3. Verify locally (`node:sqlite` + Vitest) and apply to target D1 environments via `npx wrangler d1 migrations apply AGENT_DB --remote`.
