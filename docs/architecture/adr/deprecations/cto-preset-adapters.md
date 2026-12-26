# Deprecation: DO-SQLite and in-memory screener preset adapters

- Status: accepted — retirement in progress, not yet archived
- Date: 2026-12-20 (state refreshed 2026-12-21)
- Deciders: owner (direction 2026-12-20: one D1 preset ledger; default
  presets defined once in SupraReg, seeded system-scope, cloned
  user-scope), CTO-mbshr lane
- Issue: Qunsultant/cfagent#8015 (filter/preset parity), under the
  legacy-exit census Qunsultant/cfagent#7949
- Implementing PR: Qunsultant/cfagent#8026 (open, blocked at 2026-12-20;
  not merged, not live-proven)
- Deprecations home: Qunsultant/cfagent#8051 (README, required fields, and
  numbering are that issue's mechanism; this entry adopts its fields and
  takes its numbering when it lands)

## What is deprecated

The parallel preset storage adapters beside the D1 ledger, including at
the 2026-12-20 census:

- `src/data/doSqliteScreenerPresetAdapter.ts` — preset storage inside a
  Durable Object's SQLite, deterministic data in a DO.
- The in-memory preset adapter used as a resolution path.
- Any preset resolution route that reads a store other than the one D1
  table (`mas_screener_presets`) — resolution reading two stores is two
  ledgers, whatever the adapters are named.

Already archived and not re-recorded here:
`archive/src/server/routes/handlers/screenerPresets.deprecated.ts`.

## Why

One ledger: preset resolution must read exactly one store, or system
defaults, user clones, and delivery disagree about which preset ran.
Deterministic data does not live in Durable Objects (Worker + D1; DOs for
agent turns only), and an in-memory resolution path loses presets across
restarts while presenting as a store. These adapters are the
redundant/parallel class that archives on evidence; the D1 ledger is the
unique successor and is never archived.

## Successor

The one D1 preset ledger (Qunsultant/cfagent#8026): default presets
defined once in SupraReg, seeded into system scope in
`mas_screener_presets`; users clone to user scope in the same table
(`cloned_from`), customize, and save there. SupraSet holds configuration
only, never preset definitions. No default preset set exists yet; the
proposed list lives with #8015. Vocabulary inside presets follows the one
catalogue definition (see
[`cto-vocabulary-duplicates.md`](../deprecations/cto-vocabulary-duplicates.md)).

## Zero-caller proof

Required before archiving, per
[`../../../agents/deprecation-process.md`](../../../agents/deprecation-process.md)
§2: grep evidence in the retiring PR that nothing imports, binds, or
routes to the DO-SQLite and in-memory adapters (no calls to them) and they
own no data, configuration, or door (no calls from them). No DO-to-D1 data
migration: logic and schema move, data never does; old DO preset data
stays frozen, never dual-read.

Current state, stated plainly: **not yet proven.** At 2026-12-21 #8026 is
open and blocked, and preset resolution on `main` still reaches the
parallel adapters. This entry records the decision; it does not claim the
retirement. The proof lands in #8026 (or its successor PR) and this entry
is updated with it the same day.

## Archive path

Path-mirrored under repo-root `archive/`, pure rename, marker header naming
the D1 successor, #8015, and the deprecation date — for example
`src/data/doSqliteScreenerPresetAdapter.ts` →
`archive/src/data/doSqliteScreenerPresetAdapter.deprecated.ts`. No
fallback read, bridge, or alias is kept; a missing D1 preset is a coded
error, not a silent DO/in-memory read.

## Ledger cross-link

Recorded against the legacy-exit census in Qunsultant/cfagent#7949 and the
deprecations home in Qunsultant/cfagent#8051. No transition-ledger file
exists in the repo at 2026-12-20 (code search: no `transition-ledger`
path); if #8051 establishes one, this entry links it then rather than
inventing a second ledger here.
