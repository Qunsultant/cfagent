# Schema Management Lifecycle
One schema. One framework tool. One deliberate action. Nothing in application code.

> **Update 2026-12-23 (owner-directed):** the custom planner is deleted. Drizzle Kit generates (`drizzle-kit generate`) and applies (`drizzle-kit migrate`); the target is configuration in `drizzle.config.ts` (`DATABASE_URL` for any SQLite/libSQL file, D1-over-HTTP adapter credentials for Cloudflare) — vendor-agnostic per SW-19 residency-agnostic and the ADD technology/cloud/vendor-agnostic principle. Marker table is Drizzle's own `__drizzle_migrations`. Seeds run through the SupraFlo seeding job; clean/reseed is S7 (#6125/#6897). Sections below describing the custom script are historical.
> **Update 2026-12-25 (#8691):** a trailing `--> statement-breakpoint` is an empty chunk and libsql batch rejects it, rolling back the whole migrate (Docker fatal on every volume, S8 #8680; same class as S6 #8536). Migration files must not end with a breakpoint; the generated mirrored registry gate `tests/supra/suprarec/component/migration-registry.generated.functional.small.i2.test.ts` enforces no empty/comment-only chunk and is selected on any migration/config/entrypoint change.
9 December 2026
> **Governing rule:** the schema is defined once, changed only by a human edit in a pull request, generated into one versioned SQL file per change, and applied only by one script in pre-deploy or on demand by an operator. The application uses the schema; it never creates, changes, generates, records, or rolls back schema. No push. No runtime migrator.

## Verdict
The target shape is settled; the current implementation is not yet one-of-everything. Each step below names its one place, how it is created, used, and updated, an example, whether it is in one place today, and the action where it is not.
## Lifecycle at a glance
| Step | One place | One place today? | Action |
| --- | --- | --- | --- |
| **Define** | `src/data/drizzleSchema.ts` | No | Delete catalogue SQL, runner registry, count pins. |
| **Cause** | Human edit in a PR | Yes | None. Nothing else starts a change. |
| **Schema versions** | Git history of the schema file | Yes | None. Each merged PR is a version. |
| **Generate** | `drizzle-kit generate` | Yes | Framework tool, no custom script. |
| **Capture** | `src/data/migrations/<tag>.sql` | Partly | Schema DDL only; move data-only files out. |
| **SQL versions** | `src/data/migrations/meta/_journal.json` | No | Journal sole order; delete duplicate index list. |
| **Validate** | Same one script, check mode | Missing | Add destructive-statement gate (page 5). |
| **Apply** | `drizzle-kit migrate` | Yes | Done 2026-12-23; planner archived. |
| **Record** | `__drizzle_migrations` table | Yes | Drizzle Kit maintains its own marker. |
| **Verify** | Same one script, after apply | Partly | Add schema-fingerprint and integrity checks. |
| **Rollback** | Same one script | Missing | Add corrective-forward rollback mode. |
D1 is **not yet in 3NF** (S3-S8 pending; page 10). `generate`/`check`/`rollback` modes are the one script's target interface, to be added. Which Drizzle or other package does each step is mapped both ways in the appendix, pages 11-13.
## One worked example, threaded through every step
Illustrative change: add a nullable `archived_at` column to `job_run_records`. Every step below uses it, so the same change can be followed from edit to record. The destructive counter-example, on page 5, is removing a column.
| Step | What happens to this change |
| --- | --- |
| Define / Cause | Developer adds `archivedAt: integer('archived_at')` to the `job_run_records` definition in `src/data/drizzleSchema.ts`, in a PR. Nothing else is edited by hand. |
| Generate | One script diffs the edited schema against the last snapshot and writes the SQL. No hand-written SQL. |
| Capture | `src/data/migrations/0003_add_job_run_archived_at.sql` (illustrative next tag after `0002`), committed in the same PR. |
| SQL versions | Journal gains one entry: idx 3, tag `0003_add_job_run_archived_at`. A new schema snapshot is committed beside it. |
| Validate | Check mode re-generates into a temp directory, confirms byte-identical output, scans the SQL: one `ALTER TABLE ... ADD COLUMN`, nullable, no data loss. Passes. |
| Apply | Pre-deploy runs the one script. It computes pending = journal minus `d1_migrations` = [`0003`], applies it, and only then does the new application version deploy. |
| Record / Verify | One row for `0003_add_job_run_archived_at` is written to `d1_migrations`; live schema fingerprint matches the expected snapshot. |
| Rollback, if needed | Revert the schema edit, generate corrective `0004`, apply it the same way. Because dropping the column destroys its data, that corrective file is destructive and must pass the page-5 gate explicitly. |
## Step by step: place, process, example, gap, action
### 1. Define - `src/data/drizzleSchema.ts`

- Place: the Drizzle schema file, one per store. The only definition of every D1 table, for example `job_run_records`. The conceptual model document covers subject areas, not table-level schema; the old S0 census is stale since S2 landed.
- Created: authored once as code - table, column, type, nullability, primary key, foreign keys, unique and check constraints, indexes. Used: by the application to build queries and types (reading the definition is use, not schema management), and by the one script as the input to generation. Updated: only by a human edit in a PR (step 2). Never generated, never edited by a script, never changed at runtime.
- Example: adding `archivedAt` above. The column exists in the definition before it exists in any database; generation and apply close that gap.
- One place today? No. Tables are still written twice by hand: catalogue SQL plus the Drizzle mapping. The runner is still referenced in 173 places, the catalogue mechanism in 13, and the catalogue files and their tests remain. The #7279 config landed; the deletion did not.
- Action: delete the catalogues, the runner registry, and the count pins in one change. The Drizzle schema files remain as the sole definition.
### 2. Cause - a human edit in a pull request

- Place: the PR that edits `src/data/drizzleSchema.ts`. This is the only cause of a schema change: no application code, no schedule, no automatic push, no script invents a change.
- Created: a developer opens a branch, edits the schema file, runs the one script in generate mode, and commits schema edit + generated SQL + journal entry + snapshot together. Used: reviewers read the schema diff and the generated SQL diff side by side; the SQL is what will run, the schema diff is why. Updated: if review changes the design, the schema is edited again and the unmerged generated file is deleted and regenerated - never hand-patched. Once merged, the change is immutable; corrections are a new PR and a new file.
- Example: the `archived_at` PR contains four changed paths: `drizzleSchema.ts`, `0003_add_job_run_archived_at.sql`, `meta/_journal.json`, and the new snapshot. A PR that edits the schema without the generated files fails check mode.
- One place today? Yes. Action: none. Keep it that way.
### 3. Schema versions - git history of `src/data/drizzleSchema.ts`

- Place: git. Each merged PR editing the schema file is a new schema version; there is no separate version file for the schema itself, and no version number is maintained by hand.
- Created: automatically, by merging. Used: to answer "what did the schema look like before this change", to diff two versions, and as the target a rollback returns to. Updated: append-only; history is never rewritten for schema purposes.
- Example: the schema at the `archived_at` PR merge is that version; the previous merged state, without the column, is the previous version and the rollback target.
- One place today? Yes. Action: none.
### 4. Generate - `drizzle-kit migrate (drizzle.config.ts)` (generate mode, to be added)

- Place: the one script. It diffs the edited schema against the last committed schema snapshot and generates the change SQL. Generated, never hand-written. `drizzle.config.ts` only points at the schema and output (`out: ./src/data/migrations`); it defines nothing and is configuration, not a second place.
- Created: the developer runs the script deliberately during the PR, for example `node drizzle-kit migrate (drizzle.config.ts) generate`. Process: load schema, load last snapshot, compute semantic diff (tables/columns/constraints/indexes added, removed, renamed, retyped), emit SQL statements in dependency order, write the capture file, append the journal entry, write the new snapshot, run the destructive scan (page 5) and report its verdict in the same run. Used: only in the PR, before merge. Generation never runs in pre-deploy against production and never in the application. Updated: re-running after a further schema edit regenerates the unmerged file from scratch; identical schema produces no new file.
- Example: the `archived_at` edit produces one statement: `ALTER TABLE job_run_records ADD COLUMN archived_at integer;`
- One place today? No. The script does not generate; a developer runs Drizzle Kit generate manually, outside the one script.
- Action: fold generation into the one script as an explicit mode, so generate, check, apply, and rollback are one file with four deliberate modes.
### 5. Capture - `src/data/migrations/<tag>.sql`

- Place: one versioned SQL file per change, committed in the same PR as the schema edit. This file is the exact SQL that will be applied; there is no other copy of the change.
- Created: by generate mode only, named with the next index and a descriptive tag. Used: by reviewers (read), by check mode (scanned and compared against re-generation), and by apply (executed verbatim). Updated: never after merge. Before merge it may be deleted and regenerated; after merge it is immutable history, and any correction is the next numbered file. Hand-editing a capture file is prohibited and is caught by check mode re-generation mismatch.
- Examples:`0000_initial_schema.sql`, `0001_seeds.sql`, `0002_restore_stock_market_screen.sql`, and illustratively `0003_add_job_run_archived_at.sql`.
- One place today? Partly. One file per change, yes - but the files mix purposes: only `0000` is a schema change; `0001` and `0002` carry data, not DDL.
- Action: schema migration files carry DDL only. Seed and restore data moves out of the schema journal to the canonical seed mechanism, so the journal records schema changes and nothing else, and check mode rejects data statements in capture files.
- Ruling #7146 (owner-directed, 2026-12-10): the SQL seed migrations ARE the canonical seed mechanism — the seed data lives in the journal as versioned seed migrations (0001, 0004, 0007), applied by the migration runner, generated from the file-based sources by the one generator (`scripts/supraops/automate/generate-job-definition-seeds.mjs` for the job definitions). The Step 5 move-out action above is superseded for seed data: a wiped DB rebuilds from the files through the seed migrations, and no application code seeds. The generator, not a hand edit, is the only writer of a seed migration file.
### 6. SQL versions - `src/data/migrations/meta/_journal.json` plus snapshots

- Place: the journal holds the ordered entries; git holds the files themselves; one generated snapshot per version in `meta/` holds the full schema state after that version, which is what the next generation diffs against.
- Created: the journal and snapshots are written only by generate mode. Used: apply reads the journal for order and membership; generate reads the last snapshot; check mode verifies journal, files, and snapshots agree - no gaps, no duplicates, no orphan files, indexes strictly increasing. Updated: append-only, one entry per merged change. Entries are never reordered, renumbered, or deleted after merge.
- Example entries: idx 0 `0000_initial_schema`, idx 1 `0001_seeds`, idx 2 `0002_restore_stock_market_screen`, then illustratively idx 3 `0003_add_job_run_archived_at` with its snapshot.
- One place today? No. Order and membership are represented three ways: the journal, the numbered filenames, and `src/data/migrations/index.ts` importing them by tag. Apply ignores the journal and the index and derives order from filenames.
- Action: make the journal the sole ordered registry and have the one script read it. Delete the duplicate `index.ts` list; filenames carry the tag only.
> **Why three records are not three places:** git versions the schema definition, the journal orders the generated SQL, and `d1_migrations` records what one database has applied. Each answers a different question, each has exactly one home, and the one script is the only writer of the second and third.

## 7. Validate - how destructive statements are caught
Place: the one script, check mode, run in the PR pipeline and again inside apply before anything executes. One place today? Missing. No destructive gate exists in the script today; this section is the design to add, in that one file. It fails closed: anything it cannot parse or classify blocks the change.
### What counts as destructive or breaking
| Class | Statements and changes caught | Verdict |
| --- | --- | --- |
| **Destroys data** | `DROP TABLE / VIEW / INDEX / TRIGGER`; `ALTER TABLE ... DROP COLUMN`; table rebuild that drops or does not copy a column; any `DELETE`, `UPDATE`, `REPLACE` in a schema file (data does not belong there at all). | Blocked by default |
| **Ambiguous rename** | `ALTER TABLE ... RENAME TO / RENAME COLUMN`, and a removed-plus-added column or table in the snapshot diff, which is how a rename disguised as drop-and-add appears. | Blocked until proven a true rename |
| **Breaking, may reject data** | Type narrowing or retype; `NOT NULL` added without a default; new `UNIQUE`, primary-key, foreign-key, or `CHECK` constraint on existing data. | Blocked; needs data proof |
| **Guardrail removal** | `PRAGMA foreign_keys=OFF`, `PRAGMA writable_schema`, `ATTACH`, `VACUUM` in a capture file. | Blocked |
| **Safe** | `CREATE TABLE / INDEX`; `ADD COLUMN` nullable or with a constant default. | Passes |
### How it catches them - three checkpoints, same code

1. Generate time. The semantic snapshot diff is classified first: removed table/column, retype, tightened nullability, or added constraint is flagged before SQL is even written, so a destructive intent is named in schema terms, not only SQL terms.
2. PR check. Check mode re-generates into a temp directory and fails if committed SQL, journal, or snapshot differ by one byte (hand edits, stale generation). It then splits the capture file on `--> statement-breakpoint`, strips comments and string literals, parses each statement, and classifies it against the table above. A pattern screen runs first; the parse and snapshot diff decide, so a keyword inside a comment or string is not a false alarm, and an unparseable statement blocks rather than passes.
3. Pre-apply. Apply re-scans the exact files it is about to execute, compares the live database fingerprint with the expected pre-change snapshot, and aborts on drift - so what was reviewed is provably what runs, against the state it was reviewed for.
### Destructive examples
Blocked. A developer removes `archivedAt` from the schema. Generation emits:
```
ALTER TABLE job_run_records DROP COLUMN archived_at;
```
Check mode fails the PR, naming file, statement, and class: `0004_drop_archived_at.sql`, statement 1, destroys data. Nothing merges, nothing applies. The same verdict applies to a table rebuild whose copy step omits a column, even though no `DROP COLUMN` text appears - the snapshot diff sees the column disappear.
Passed. The original `ADD COLUMN archived_at integer` is nullable, removes nothing, and passes all three checkpoints with no approval beyond normal PR review.
Breaking. Making `archived_at``NOT NULL` without a default is blocked until the PR proves existing rows satisfy it or supplies a backfill through the data mechanism, separately from the schema file.
### When destruction is genuinely intended

- Preferred path - expand and contract: add the new shape in one release, backfill and switch reads/writes, verify, then drop the old shape in a later release. The drop is still destructive and still gated; it is simply safe by then because nothing uses it.
- Approval is two-key: explicit PR approval naming the destructive statement, plus the operator invoking apply with an explicit flag naming the tag, for example `--allow-destructive 0004_drop_archived_at` (target interface). Either key alone does nothing. In pre-deploy, that flag comes from a protected, manually approved pipeline step, never from a default.
- Before an approved destructive apply: the script takes a backup point (export or Time Travel bookmark), records affected-table row counts, and prints the exact statements. After apply, verify (step 10) must pass or the pipeline stops.
- No bypass in application code: there is no runtime path, flag, or environment variable in the app that can apply, approve, or skip the gate. The gate lives only in the one script.
> **Action:** add check mode with the classification above to `drizzle-kit migrate (drizzle.config.ts)`, wire it as a required PR check, and call the same code from apply. One gate, one file, three checkpoints.

### 8. Apply - `drizzle-kit migrate (drizzle.config.ts)`

- Place: the one script, run only in pre-deploy or on demand by an operator (`--local` / `--remote`). Never the application, never on startup, never on a schedule. A schema update is a deliberate action and that is it.
- Created: the script is the single entry point; its worker template and the second script fold into it (below). Used: by the pre-deploy pipeline step or an operator, once per deployment that carries a schema change. Updated: only by PR, like any code; its modes are generate, check, apply, rollback.
Full apply process, in order:

1. Read the journal; validate chain: indexes increasing, every tag has exactly one file and one snapshot, no orphans.
2. Read `d1_migrations` from the target database; pending = journal entries not recorded, in journal order. No pending entries: exit success, change nothing. This makes re-running apply safe and idempotent.
3. Re-run the destructive scan on the exact pending files; abort if blocked and not two-key approved (page 6).
4. Compare the live schema fingerprint with the expected pre-change snapshot; abort on drift rather than applying onto an unknown state.
5. Take a backup point and record affected-table row counts.
6. Apply each pending file in order, its statements as one batch. On any failure: stop, attempt no later file, write no record for the failed file, exit non-zero so the deployment stops.
7. Write the record (step 9), then verify (step 10). Only a fully verified apply lets the new application version deploy, so the app never runs against a schema it does not expect; schema changes are backward-compatible first (expand), contracted later.

- Example:`--remote` deploys the ephemeral migrator Worker, applies pending migrations over `env.AGENT_DB.batch()`, verifies `d1_migrations`, deletes the Worker. For the worked example, pending is exactly [`0003_add_job_run_archived_at`].
- Files apply uses today: the script itself; `src/data/migrations/*.sql` read directly from the directory; `wrangler.json`; and `scripts/supraops/d1-migrator-worker.mjs` (`--remote` only). It does not read the journal or `index.ts` today - reading the journal is part of the action below.
- One place today? No. A second script, `scripts/supraops/regenerate-d1-from-master.mjs`, also exists, and the worker template is a separate file. There is no `scripts/schema/` directory.
- Action: fold the worker template and the second script into the one script; make it read the journal. `wrangler.json` stays as platform binding configuration only; it holds no schema logic.
### 9. Record - `d1_migrations` table

- Why record in the DB at all: git knows what should be applied; only each environment's DB knows what has been applied to it. Local, preview, and production are at different versions at different times, and the record is how the script computes pending and never re-runs a change.
- Created: by the one script on first apply against a database, if absent. Used: read at the start of every apply (step 8.2) and by verify. Updated: append-only, one row per successfully applied tag, written by the script only after that file's batch succeeds. Rows are never edited or deleted by hand; a database restored from backup carries the record as of that backup, which is correct by construction.
- Who records: the one pre-deploy script, after applying. Example: it records the baseline tags in `d1_migrations` after applying them, and illustratively one row for `0003_add_job_run_archived_at`.
- One place today? No. The same fact is written to two tables: `d1_migrations` (Wrangler's) and `__drizzle_migrations` (Drizzle's). Two tables for one fact.
- Action: keep `d1_migrations` as the single applied-state record. Stop writing `__drizzle_migrations`, verify, then drop it.
### 10. Verify - same one script, immediately after apply

- Place: the tail of apply mode in the one script; also runnable on demand as a read-only check against any environment. One place today? Partly: apply verifies `d1_migrations` today; the fingerprint and integrity checks below are to be added.
- Process: re-read `d1_migrations` and confirm it now equals the journal up to the applied tag; fingerprint the live schema (tables, columns, constraints, indexes from the database catalogue) and compare with the expected post-change snapshot; run integrity and foreign-key checks; confirm affected-table row counts changed only as the change intended. Any mismatch exits non-zero and stops the deployment.
- Example: after `0003`, the fingerprint shows `job_run_records.archived_at` present and nullable, the record contains idx 0-3, and row counts are unchanged. A second apply run then reports zero pending and changes nothing.
- Created/used/updated: verify creates nothing and updates nothing; it reads the journal, the record, and the live schema, and its only output is pass or fail. That read-only property is what makes it safe to run on demand at any time.
### 11. Rollback - the same one script (rollback mode, to be added)

- Place: one path back through `drizzle-kit migrate (drizzle.config.ts)`: a corrective change generated from the previous schema version, captured as the next numbered file, applied the same way. There are no down-files, no second mechanism, and history is never rewritten - rollback is a new forward change that restores the earlier shape.
- Created: revert the schema edit in a PR (git supplies the previous version, step 3), run generate, review the corrective SQL, merge. Used: applied by the same pre-deploy/on-demand path, through the same destructive gate. Updated: the journal and record simply gain the corrective entry; the bad entry remains in history, superseded.
- One place today? Missing. The script has no rollback. Action: add rollback mode to the one script.
**Rollback goes to the last good version, one step back** - not to the initial version. If `0002` is the bad change, the target is the `0001` state, because `0001` was good; going to `0000` would undo good work as well. Staying at `0002` is not rollback; that is the broken state.

- Example 1 - not yet applied to production: do not apply it. Remove the unmerged file and journal entry, or revert the PR before pre-deploy runs. No DB change, no record change.
- Example 2 - applied, schema-only break:`0003` added `archived_at` and the new app version misbehaves. First roll the application back (the added nullable column is backward-compatible, so the old app runs safely against it). Then, if the column itself must go, revert the schema edit, generate corrective `0004`, and apply it. `0004` contains `DROP COLUMN`, so it is destructive: two-key approval, backup point, verify. No DB restore.
- Example 3 - applied with data lost (for example an approved drop removed data that turns out to be needed): the schema is still fixed forward as above; restoring the DB from the pre-apply backup point is only for recovering the lost data, then re-applying up to the desired version. A schema change alone never requires a restore.
- Example 4 - bad constraint: a new `CHECK` rejects valid writes. Corrective file drops or relaxes that constraint and applies forward; data written before the constraint is untouched, and no restore is involved.
## What is in a diff file
SQL statements, one per change, separated by `--> statement-breakpoint`. The file is the diff between the old and new state, expressed as SQL.

- `0000_initial_schema.sql` - the `CREATE TABLE` DDL for the initial schema.
- `0001_seeds.sql` (7,012 chars) - seed data: `INSERT OR IGNORE` into `agent_referral_rules`, `agent_free_run_allowances`, `agent_approved_free_quotas`, `agent_products`, plus `UPDATE`s to `agent_subscription_plans`.
- `0002_restore_stock_market_screen.sql` (733 chars, one statement) - an `INSERT OR IGNORE INTO unified_schedules` restoring the paused Nasdaq-100 screen schedule (id `36T9yF2WQ`, callback `autonomousMarketScreen`, cron `30 14 * * 1-5`).
## Is the entire D1 schema in 3NF?
> **No.** S1 and S2 are done. S3-S8 are pending and #6422, the end-state model document, is not assembled yet.

The remaining violations are the ones S3-S8 own:

- Composite keys encoded into single text columns (S3, key atomization).
- JSON arrays of foreign keys instead of join tables (S4).
- Derived counters stored instead of computed (S5).
- Missing CHECK constraints and unconstrained status/state/kind columns (S6).
- Vocabularies not yet mastered as tables, and the remaining primary-key gap (S7).
- The entity-attribute-value (EAV) decision and close-out (S8).
Until S3-S8 land, any claim that the whole D1 schema is in 3NF is false. Normalization changes go through the same lifecycle, one deliberate PR at a time.
## Consolidation checklist: what will be done
| # | Change | Result |
| --- | --- | --- |
| 1 | Delete catalogue SQL, runner registry, count pins, catalogue tests. | One definition: `drizzleSchema.ts`. |
| 2 | Fold Drizzle Kit generate into `drizzle-kit migrate`. | One script generates, in the PR. |
| 3 | Move seed/restore data out of the schema journal. | Capture files carry DDL only. |
| 4 | Journal becomes sole order; script reads it; delete `migrations/index.ts`. | One version registry. |
| 5 | Add check mode: re-generation match, destructive classification, fail closed; required PR check, re-run inside apply. | One gate catches destructive SQL. |
| 6 | Fold `d1-migrator-worker.mjs` and `regenerate-d1-from-master.mjs` into the one script. | One apply path, pre-deploy/on demand. |
| 7 | Stop writing `__drizzle_migrations`; verify; drop it. | One record table: `d1_migrations`. |
| 8 | Add verify fingerprint/integrity checks and corrective-forward rollback mode to the one script. | One proof, one path back. |
| 9 | Complete S3-S8, then assemble #6422. | Entire D1 schema in at least 3NF. |
> **End state:** one schema file defines, one human edit causes, git versions the schema, one script generates, one SQL file captures, one journal orders, the same script validates and catches destructive statements, applies in pre-deploy or on demand, one table records, the same script verifies and rolls back. Application code does none of it.

## Appendix A. Step to package: what does each step
Two Drizzle packages used today: `drizzle-orm` ^0.45.4 and `drizzle-kit` ^0.31.11 (dev). No `drizzle-config` package exists. **File class:***Hand* = human-created/updated in a PR; *Generated* = machine-created/updated, never hand-edited; *Script-written* = only by the one script. Future = not adopted (#7372).
| Step | Package / library / platform | Where it is used |
| --- | --- | --- |
| **1. Define** | `drizzle-orm` (Today); TypeScript | Schema definition API. **File:** `drizzleSchema.ts` - Hand-created, Hand-updated. |
| **2. Cause** | Git + GitHub pull request (Today). No Drizzle package. | Human PR edit. **File:** `drizzleSchema.ts` - Hand-updated. |
| **3. Schema versions** | Git (Today). No Drizzle package. | `drizzleSchema.ts` Hand-updated; Git history append-only. |
| **4. Generate** | `drizzle-kit` `generate` + `drizzle.config.ts` (Today, run manually); Node.js one script (Target) | Diffs schema vs last snapshot, emits SQL. **Files:** `drizzle.config.ts` and `drizzle-kit migrate` - Hand-created, Hand-updated. |
| **5. Capture** | `drizzle-kit` writes; Git stores; SQLite SQL (D1 dialect) | **File:** `migrations/<tag>.sql` - Generated-created, never Hand-updated (delete + regenerate pre-merge; immutable after). |
| **6. SQL versions** | `drizzle-kit` writes; Git versions (Today) | **Files:** `_journal.json` + snapshots Generated/Generated (append). `index.ts` Hand duplicate, delete. |
| **7. Validate** | None today (Missing). Node.js one script, check mode (Target); `drizzle-kit` check / pull-and-diff (Future, #7372) | Custom code in the one script (`drizzle-kit migrate` - Hand-created, Hand-updated); Kit drift checks feed it. |
| **8. Apply** | Node.js one script; Wrangler config; Cloudflare Workers + D1 `env.AGENT_DB.batch()` (Today) | Pre-deploy/on demand; no push. **Files:** script + `wrangler.json` Hand; worker + regenerate scripts Hand today, fold/delete. |
| **9. Record** | Node.js one script writes; Cloudflare D1 / SQLite tables (Today) | **Tables (not files):** `d1_migrations` - Script-created, Script-appended, survives; `__drizzle_migrations` - Script-appended today, dropped. |
| **10. Verify** | Node.js one script + D1/SQLite catalogue and PRAGMA checks (Partly today) | Reads journal (Generated) + record (Script-written); writes no file. Fingerprint + integrity in target. |
| **11. Rollback** | Git revert + `drizzle-kit` generate + Node.js one script apply (Target; missing today) | Schema revert Hand-updated; corrective `<tag>.sql` Generated-created, never Hand-updated. Backup only recovers data. |
| **Runtime use** (not a lifecycle step) | `drizzle-orm` core (184 places) + `drizzle-orm/d1` driver (84 places) (Today) | Queries/types only. **Files:** app code Hand/Hand; creates no schema file. |
| **Validation** (adjacent) | Zod, hand-written (Today); `drizzle-zod` (Future, #7372, not installed) | **File:** `screeningSchemas.ts` - Hand-created, Hand-updated today; future derived from schema, hand duplicate deleted. |
## Appendix B. Package to step: Drizzle packages
Every package the Drizzle team publishes, mapped back to the step(s) it serves. A package with no step is not used and is not adopted by default; adopting one is a deliberate decision under #7372. File classes as Appendix A: Hand / Generated / Script-written.
| Package | Status | Step(s) and where |
| --- | --- | --- |
| `drizzle-orm` ^0.45.4 | Used today | **1. Define** + **Runtime use**. **Files:** `drizzleSchema.ts` Hand/Hand; `package.json` Hand-updated, lockfile Generated-updated. Never applies schema. |
| `drizzle-orm/d1` (subpath of `drizzle-orm`, not a separate package) | Used today | **Runtime use** only: D1 driver, 84 places. **Files:** calling code Hand/Hand; no file generated. |
| `drizzle-kit` ^0.31.11 | Used today, dev only | **4, 5, 6, 11**. **Files:** `<tag>.sql`, `_journal.json`, snapshots - Generated-created/updated, never Hand-edited. `migrate`/`push` unused; check/pull-and-diff future for **7, 10** (#7372). |
| `drizzle.config.ts` (file, **not a package**; no `drizzle-config` package exists) | Used today | **4. Generate** config only (`defineConfig` from `drizzle-kit`). **File:** `drizzle.config.ts` - Hand-created, Hand-updated. Defines nothing. |
| `drizzle-zod` | Not installed; Future (#7372) | **Validation**: derives Zod from tables. **File:** `screeningSchemas.ts` Hand/Hand today, deleted when derived. No lifecycle step. |
| `drizzle-typebox` | Not used | No step, no files created or updated. TypeBox alternative; at most one validator generator. |
| `drizzle-valibot` | Not used | No step, no files created or updated. Valibot alternative; at most one validator generator. |
| `drizzle-arktype` | Not used | No step, no files created or updated. ArkType alternative; at most one validator generator. |
| `drizzle-seed` | Not used | No step, no files today. Test-data only if adopted; not the canonical seed mechanism. |
| `drizzle-graphql` | Not used | No step, no files created or updated. GraphQL; unrelated to schema management. |
| `eslint-plugin-drizzle` | Not used | No step today, no files. Future lint guardrail only, if adopted. |
> **Version note:** the repo is on the 0.x line, where the validator packages above are standalone. In Drizzle v1 (beta) they are deprecated as separate packages and move into `drizzle-orm` itself, e.g. `drizzle-zod` becomes `drizzle-orm/zod`, with a new `drizzle-orm/effect-schema`. Adopting `drizzle-zod` now means the standalone package; the subpath import comes with the v1 upgrade.

## Appendix C. Package to step: other libraries, frameworks, platforms
File classes as Appendix A: Hand / Generated / Script-written.
| Package / platform | Status | Step(s) and where |
| --- | --- | --- |
| Node.js | Used today | **8, 9** today; target hosts **4, 7, 10, 11**. **File:** `drizzle-kit migrate` - Hand-created, Hand-updated. |
| TypeScript | Used today | **1. Define**. **Files:** `drizzleSchema.ts`, `drizzle.config.ts` - Hand-created, Hand-updated. |
| Git | Used today | **2, 3, 5, 6, 11**. **Files:** schema Hand/Hand; SQL/journal/snapshots Generated, committed as-is; history append-only. |
| GitHub (pull requests and CI / pre-deploy pipeline) | Used today | **2, 7, 8**. **Files:** workflow/pipeline config Hand-created, Hand-updated; creates no schema file. |
| Wrangler (`wrangler.json`) | Used today | **8, 9** binding/record convention. **File:** `wrangler.json` - Hand-created, Hand-updated. No schema logic. |
| Cloudflare Workers (ephemeral migrator Worker) | Used today; folds into one script | **8. Apply** (`--remote`), deleted after. **File:** `d1-migrator-worker.mjs` - Hand/Hand today, folds into one script and is deleted. |
| Cloudflare D1 / SQLite | Used today | **5, 8, 9, 10, 11**. **Tables:** schema Script-applied; `d1_migrations` Script-created/appended. No hand-edited DB file. |
| Zod | Used today, hand-written | **Validation** only. **File:** `screeningSchemas.ts` - Hand-created, Hand-updated today; future derived via `drizzle-zod` (#7372). |
### Rules the mapping enforces

- One ORM, one generator:`drizzle-orm` defines and queries; `drizzle-kit` generates. No second ORM, no hand-written DDL, no `push`.
- One script runs it: every action goes through `drizzle-kit migrate`, pre-deploy or on demand, never application code.
- One validator generator at most:`drizzle-zod` or an alternative, never several. Today it is none; Zod is hand-written.
- Unused stays unused: adopted only by a deliberate decision naming its step, under #7372.
> **End state:**`drizzle-orm` defines, Git versions, `drizzle-kit` generates inside the one Node.js script, that script validates, applies through Workers to D1, records in one table, verifies, and rolls back. Everything else either has exactly one named step or no step at all.


## Data-layer mechanism (owner 2026-12-25)

Schema owner: capability owning the table, definition in its folder.
Drizzle: canonical table, query, migration generation.
Drizzle-Zod: derive validation schema from canonical table,
pick/omit/extend inside the one definition, never raw stored row;
table-less operations plain Zod. Implemented once in SupraOps
generation pipeline (#8163), consumed by every capability;
capabilities do not import drizzle-zod directly. Conformance:
pipeline CI drift gate. SupraTap is ingestion/normalization,
not the whole data layer.
