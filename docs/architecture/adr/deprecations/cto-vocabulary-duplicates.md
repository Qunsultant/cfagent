# Deprecation: duplicate vocabulary definitions (sectors, filters, panels' hand lists)

- Status: accepted — retirement in progress, not yet archived
- Date: 2026-12-20 (state refreshed 2026-12-21)
- Deciders: owner (direction 2026-12-20: vocabulary singularity and
  filter/preset parity are must-do; one definition consumed from multiple
  places), CTO-mbshr lane
- Issue: Qunsultant/cfagent#8016 (vocabulary singularity),
  Qunsultant/cfagent#8015 (filter/preset parity), under the legacy-exit
  census Qunsultant/cfagent#7949
- Implementing PR: Qunsultant/cfagent#8080 (open, behind `main` at
  2026-12-21; not merged, not live-proven)
- Deprecations home: Qunsultant/cfagent#8051 (README, required fields, and
  numbering are that issue's mechanism; this entry adopts its fields and
  takes its numbering when it lands)

## What is deprecated

Every second definition of screener vocabulary that duplicates the one
catalogue definition, including at the 2026-12-20 census:

- The sector list defined three times: in SupraReg, in `sectorIds.ts`
  (which itself exists in two homes, `src/data/sectorIds.ts` and
  `src/trading/sectorIds.ts`, with live importers in both trees), and in
  the vocabulary data file.
- Filter definitions hand-carried in the client criteria panels while the
  server defines the same filters in the trading schemas (type-only
  import; the values are defined twice).
- The provider list narrowed by a hardcoded list in the Stock Screener v2
  page while the provider catalogue lives in SupraReg, and the hardcoded
  data-mode and delivery-off values beside it.

## Why

One definition consumed from multiple places is the governing rule: a
registry change must change server and client mechanically. Duplicate
definitions drift — the sector count, filter set, and provider list each
had to be corrected in more than one place, and a count taken from one
file was reported as a system count and was wrong. Duplicates are the
redundant/parallel class that archives on evidence; the unique definition
moves to its one home and is never archived.

## Successor

The one catalogue definition in SupraReg, derived consumers everywhere
else (Qunsultant/cfagent#8080), with the singularity pin-enforced so a
second definition fails CI rather than drifting. Client panels consume the
generated definition (see
[`cto-hand-built-criteria-panels.md`](../deprecations/cto-hand-built-criteria-panels.md));
preset vocabulary follows the same definition (see
[`cto-preset-adapters.md`](../deprecations/cto-preset-adapters.md)).

## Zero-caller proof

Required before archiving, per
[`../../../agents/deprecation-process.md`](../../../agents/deprecation-process.md)
§2: grep evidence in the retiring PR that nothing imports, registers, or
routes to each duplicate (no calls to it) and the duplicate owns no data,
configuration, or door (no calls from it).

Current state, stated plainly: **not yet proven.** At 2026-12-21 the
duplicates still have live callers (code search shows importers of both
`sectorIds.ts` homes) and #8080 is unmerged. This entry records the
decision; it does not claim the retirement. The proof lands in #8080 (or
its successor PR) and this entry is updated with it the same day.

## Archive path

Path-mirrored under repo-root `archive/`, pure rename, marker header naming
the SupraReg successor, #8016, and the deprecation date — for example
`src/trading/sectorIds.ts` →
`archive/src/trading/sectorIds.deprecated.ts`. Whichever `sectorIds.ts`
home survives as the derived consumer is not archived; only the duplicate
definitions are. No bridge, alias, or re-export is kept.

## Ledger cross-link

Recorded against the legacy-exit census in Qunsultant/cfagent#7949 and the
deprecations home in Qunsultant/cfagent#8051. No transition-ledger file
exists in the repo at 2026-12-20 (code search: no `transition-ledger`
path); if #8051 establishes one, this entry links it then rather than
inventing a second ledger here.
