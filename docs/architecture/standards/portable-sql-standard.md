# Portable SQL Standard — ANSI/ISO SQL, no dialect lock-in

**Status:** Standard, 2026-12-15 (owner directive). **Owner:** WisHub (CDO).
**Enforcement:** pin test under #7533 (zero SQLite-specific SQL in the data
layer, alongside zero DO application data/logic). **Referenced by:** ADD.md
(data architecture), the data-layer SupraWay, #6422 data architecture
document. Issues reference this document; the rule lives here, not in issues.

## Rule

All SQL in the platform is pure, portable ANSI/ISO SQL (ISO/IEC 9075,
SQL:2023): the standard subset implemented by both SQLite/D1 (today) and
Postgres (the portability target — Postgres tracks the standard closest).
No dialect-specific constructs in new code. A future SQLite/D1 → Postgres
move must be a schema-layer regeneration via Drizzle Kit, never a rewrite.

## Banned in new code (SQLite-specific)

- `INSERT OR IGNORE` / `INSERT OR REPLACE` → `ON CONFLICT ... DO NOTHING`
  / `DO UPDATE`.
- SQLite functions: `strftime`, `json_extract`, `iif`, `glob`, etc. →
  standard equivalents or application-layer logic behind the adapter.
- `PRAGMA` dependence in application code (connection setup excepted,
  owned by the adapter seam).
- Reliance on AUTOINCREMENT/rowid semantics, type affinity coercion, or
  SQLite's permissive typing.

## Required shape

- Standard joins, CTEs, window functions; standard types that map cleanly
  (INTEGER primary keys, ISO-8601 TEXT timestamps in UTC `Z`, JSON only for
  transactional tables and never as PK/FK).
- At least 3NF, zero denormalization exceptions; integrity in the database,
  validation in code.
- DDL/DML externalized in one place; schema generated per dialect by
  Drizzle Kit; schema creation pre-deploy only, never application code.
- Dialect lives behind capability adapters/ports only
  (`src/supra/<capability>/adapters/`); consumers never see SQL.

## Residuals

Pre-existing dialect-specific SQL is a tracked residual with an elimination
path, removed as slices touch the code (single-pass rule). The #7533 pin
allowlists only named residuals; the list shrinks, never grows.
