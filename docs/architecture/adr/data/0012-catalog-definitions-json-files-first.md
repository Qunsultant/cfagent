# 0012. Catalog definitions as JSON files first; D1 keeps the versions

- Formerly: ADR 0041 (flat numbering before 2026-12-20 categorization; now data 0012, see ../README.md old-to-new mapping)

- Status: Accepted (owner direction 2026-11-29, #6604)
- Date: 2026-11-29
- Deciders: owner (Investment Program #6593), CIO-prot (RSI-CIO agent, `cio`)
- Issue: #6593 (sub-issue #6604)
- Implementing PR: (to be linked when the amendment PR merges)

## Context

ADR 0040 (2026-11-26, Accepted) made D1 the system of record for all durable application data, including catalog definitions. P0 implemented that literally: the 5 stock entries were seeded from a test fixture (`tests/fixtures/catalog-p0-seed-entries.ts`) through the Patterns panel into D1, and D1 held the only live copy.

Verified 2026-11-29, that shape has a failure mode the owner named unacceptable: the fixture is a snapshot of the first 5 entries, not a living backup. A pattern created through the UI writes to D1 only — the fixture is never updated — so a wiped database loses every UI-added pattern, and only the first 5 are re-seedable. The seed going stale is exactly what drove this revision.

The owner direction (2026-11-29, decided): keep all built P0 capability (Patterns panel UI management, CatalogService, the D1 tables, versioning); all patterns are JSON files stored locally in the repo first, then loaded into D1; D1 keeps the versions; any new pattern must be added as a JSON file first; a pattern may also be added through the UI for testing and, if it works, gets added as a JSON file; the UI keeps creating new versions in the DB. Hard requirement: ALL patterns ever created must be re-creatable from the JSON files — a wiped DB loses nothing.

The same day the owner extended the direction to ALL layers: indicators, strategies, signals, etc. are each built as a catalog the same way, with the relationships between them first-class.

## Decision

**Catalog definitions live as JSON files in the repo first (`config/catalog/<layer>/<id>.json`, one file per entry); D1 keeps the versions.**

- The file shape is exactly the `CatalogEntryInput` shape the UX form sends (id, kind, name, status, owner, definition{parameters, dataRequirements, outputContract, details}, gates). The layer is `definition.details.entryKind` — one of indicator, pattern, strategy, signal.
- A loader module (`src/data/catalogDefinitions.ts`) imports the files so they are bundled into the Worker at build/deploy time and exposes them as the definition source. No new D1 migration: the P0 tables already exist. The old seed fixture is deleted — tests read the JSON files, so there is exactly one source of truth.
- Loading is through the UX, on demand, with no seed script and no DML/DDL in code at startup: the Patterns panel's one-click load follows the server-computed sync state (`GET /api/catalog/definitions`): file id missing in D1 → create as draft; present with a different definition → new version as draft (PUT, via `updateDefinition`); identical → skip. Drafts are reviewed in the panel, then activated — activation is a lifecycle flip, not a new version.
- Relationships are first-class references by id, resolvable through the catalog; an unknown referenced id is the same named error as an unknown entry id (`catalog_unknown_id`): a pattern references its indicators (`details.indicators`), a strategy references its pattern, a signal is emitted by an evaluation (`details.emittedBy`), paired strategies (`details.pairedStrategies`), canonical retirement (`canonicalFor`).
- Indicators stay computed in code (functions in `technicals.ts` and friends). The catalog holds the indicator DEFINITION (id, name, parameters, outputs, data requirements), referencing the computation; the computation itself does not move.
- The panel distinguishes file-backed entries from UI-only test entries (`fileBacked` on the list response) and exports any entry as JSON — the exact file content to add to the repo. The UI cannot write to the repo: export is the bridge, and adding the file goes through a PR.
- The catalog-route 404 fix rides with this change (the Worker strips `/api` before forwarding; `handleCatalogRoutes` now matches the DO-facing stripped paths, with a regression test invoking the handler with the live shape). It is a bug fix, not a decision in this ADR.

**What ADR 0040 still says:** D1 remains the system of record for versions, usage, lifecycle state, and all other durable application data. Only the DEFINITIONS' system of record moves — from D1 to the JSON files. ADR 0040's definitions wording is superseded by this ADR; the rest of ADR 0040 stands.

## Consequences

- A wiped database loses nothing: every pattern ever created is re-creatable from the files, including UI-tested ones that worked (they are exported and filed).
- The file is the review surface: a new or changed definition is a PR, with git history, instead of an untraceable D1 write.
- File ↔ D1 drift is visible, not silent: the definitions route reports per-id sync state (in D1? definition matches? current version/status), and the load reports created / new-version / skipped counts.
- Options strategies: 9 of 74 converted in this PR (the single-leg category + the two verticals the stock patterns pair with); the remaining 65 are a follow-up, converted mechanically from `src/trading/options/strategies/catalog.ts` the same way — the count is recorded in the build log, not silently left out.
- The ORB pattern has no file yet: it is a pattern whose data requirements need minute bars, and no minute-bar caller is wired (#6639).
- Indicators and signals load into the catalog through the same one-click load, but the Patterns panel only displays patterns + strategies; indicators and signals need their own views (open item).
- The P0 "7 rows" wording question is unchanged by this ADR: the list returns the 5 file-backed stock entries (3 patterns + 2 strategies); the 2 retired dip-rule ids still return `catalog_unknown_id`.

## Alternatives considered

1. **D1-only definitions (status quo, ADR 0040 as written).** Rejected by the owner: the stale-fixture failure mode — a DB wipe loses every UI-added pattern.
2. **Definitions as code literals (the pre-P0 shape).** Rejected: same staleness as the fixture, with no review surface and no load path.
3. **A seed script that writes the files into D1.** Rejected: the owner requires seeding through the UX, one click, no seed script.
4. **Amend ADR 0040 in place.** Rejected: ADRs are never rewritten (gitops §5; ADR 0040's own text). This ADR supersedes the definitions part; ADR 0040's Status line is updated to point here.
