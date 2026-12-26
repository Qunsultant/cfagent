# SupraReg design

Capability: SupraReg (`docs/supra/suprareg.md`). Ways:
`docs/supra/supraways/suprareg-supraway.md` where present.

## Default screener preset definitions (#8015)

Design: the catalogue holds the one declarative definition of the
default screener preset set
(`src/supra/suprareg/catalogue/screenerPresets.ts`, exported from
the catalogue barrel). SupraReg is definition-only here: it owns
the stable `system:<slug>` ids and criteria; SupraRes owns seeding
them into the D1 preset ledger as `scope='system'` rows,
clone/customize, and run-time resolution. No second preset
definition lives in SupraRes, the client, or seed SQL.

Snap doors (#8388): Browser snap/capture/scrape aggregate from
SUPRARSI_BROWSER_OPERATIONS, dispatch through the SupraPub
registry operation pub_slack_transaction_snap, approval ticket
through TRADING_OPERATIONS. No per-operation catalogue list edit.

## SupraPub uniform fields (#8446)

Design: aggregator reads uniform fields from SUPRAPUB_DOOR_OPERATIONS entries; scope read stays read, write/trade map write. CLO #8394 generator reads same fields.
## #8436 Clean+reseed chain design (2026-12-24)

Problem: no schedulable/UI-runnable full clean+reseed job
existed; partial pieces were scripts/YAML
(`regenerate-d1-from-master.mjs` + `ops-dispatch.yml` archived
in #8392; `scripts/ci/postdeploy-seed.mjs` still live until
smart-seeding equivalence, #7827).

Design: one SupraFlo chain job `suprareg-clean-reseed`
(R2 residency, schedule disabled) composing existing steps —
`clean.run -> seed.run -> verify.run` — seeded
beside `supraflo-seeding` in
`buildAllCatalogueJobDefinitions` extraRaws (definitions
52 -> 53) and ensured at both host ensure sites.

- Clean: CDO-owned semantics behind the named
  `CleanReseedCleanPort` (`src/supra/suprareg/core/cleanReseed.ts`);
  default D1 implementation drops all application tables
  including `__drizzle_migrations`, children before parents
  under foreign_keys ON, no row carried over. CDO can replace
  or claim the port implementation; no CDO interface comment
  existed on #8436 at build time.
- Migrate: inside the clean leg via CDO `cleanDatabase`
  (#8489): drop all, recreate by Drizzle Kit migration SQL in
  journal order, FK check zero. No `migrate.run` resurrection
  (#8439/#8440), no parallel drop implementation.
- Seed: existing `seed.run` / `runSeedingJob` unchanged
  (empty->insert after clean+schema-recreation is correct on the
  pristine path; smart seeding #7827 remains required for
  drift reconciliation and postdeploy-seed archival).
- Verify: expected-vs-actual read back from D1 — tables
  (pre-clean census carried through the step hand-off),
  `__drizzle_migrations` vs the journal asset
  (`src/data/migrations/meta/_journal.json`), providers 5,
  routes 5 (SEED_AREAS), definitions as generated (53),
  foreign_key_check 0. Mismatch fails
  `CLEAN_RESEED_VERIFY_COUNT_MISMATCH` naming each field.
- Guard: manual Run Now only. The run door
  (`POST /api/workflow-runs/run`) enforces platform-admin
  (real caller kind; role is not in step ctx) plus
  `confirmation="CLEAN_AND_RESEED"` before dispatch, refused
  by name with zero tables dropped, and stamps
  `{confirmation, role}` as door-stamped run params riding
  runInputs.params into ctx.params. The clean step
  re-evaluates the guard from ctx.trigger (JobRunTrigger:
  scheduled/manual/triggered/copilot/autopilot) and
  ctx.params before the clean port runs:
  `CLEAN_RESEED_MANUAL_ONLY`,
  `CLEAN_RESEED_PLATFORM_ADMIN_ONLY`,
  `CLEAN_RESEED_CONFIRMATION_REQUIRED`.

Known tension, named not guessed: clean drops the run's own
ledger/instance/definition tables mid-run (drop-all semantics);
stage checkpoint writes before the seed leg recreates
definitions may FK-fail in a live run. Owner Docker
delete-and-rerun proof after merge decides; exempting ledger
tables would violate the confirmed drop-all semantics and is
not done here.

Alternatives rejected: script/YAML mechanism (retired, owner
direction); parallel migrate implementation in SupraReg
(duplicates Drizzle Kit / resurrects the deprecated runner);
caller-supplied role param (forgeable — role is door-stamped
only); hardcoded expected table count (config zero-in-code,
drifts with migrations — pre-clean census + journal instead).
## Screener old-naming/door removal (#7949)

Capability document: [docs/supra/suprareg.md](../../supra/suprareg.md). The operation catalogue derives the 13 screener entries through OPERATION_CATALOGUE / operationEntries() from the one SupraRes definition (#7949 old-naming/door removal); screener door names are never hand-carried in the catalogue. SupraReg is information-only; generation is build-time from the one schema (CISO #8116, CTO consumes via #8157).

Catalogue note (#7793 suprasoc slice, 2026-12-25): the operation catalogue adapter derives entries from the suprasoc uniform door definitions; generation parity is pinned by the operation-generation contract test.
