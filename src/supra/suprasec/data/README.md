# SupraSec data/

SecHub's own-D1 schema subset (#7781): `drizzleSchema.ts`
re-exports the 36 security tables from the one Drizzle schema
truth (`src/data/drizzleSchema.ts`) — no second schema definition
— and `migrations/` carries the generated initial migration for
the standalone `sechubdb` database (`drizzle.sechub.config.ts`,
`wrangler.sechub.jsonc`). Regenerate with drizzle-kit against
`drizzle.sechub.config.ts`; never hand-write migrations.
