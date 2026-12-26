# #2091 build design — scheduled options report with all-strategy logic

**Status as of promotion (2026-12-11):** design record, built and closed:
#2091 is closed at promotion. The designed pieces are in the promoted tree
(`src/trading/optionsReportMatrix.ts`;
`tests/options_all_strategies_2091.test.ts`,
`tests/options_report_matrix_2091.test.ts`,
`tests/options_chain_record_2091.test.ts`). The header line below ("issue
stays OPEN pending live proof") is the 2026-10-28 plan and is superseded by
the closure. Out-of-scope items below (far-expiry widening, generationId
unification, CSV matrix views) were not built here and need their own issue
if pursued.

Owner-assigned 2026-10-28. Status update on #2091 posts after merge + post-merge
verification; the issue stays OPEN pending live proof (a scheduled firing showing
artifacts in Docs).

## What already exists (verified on main 274c8f3, do NOT rebuild)

- Strategy catalog: ~80 definitions in `src/trading/options/strategies/catalog.ts`,
  `defaultRegistry.ids()` = `ALL_STRATEGY_TYPES`.
- Scanner matrix (issue #22): `OpportunityScanResult.matrix` = one row per symbol,
  cells = one per strategy type with a built candidate (best, counts, rejections).
- Rollup (issue #26): `typeRollup` = per-strategy cross-symbol aggregates
  (symbols passed/evaluated, best overall). Collation recomputes both.
- Chain machine: feed → generate(assemble) → generate(pdf/xlsx/csv) → store →
  serve (`followup.report`, outcome already carries all three keys). Serve adopts
  artifacts for delivery but writes NO canonical row and NO scan-row keys.
- Monolithic scheduled path already generates PDF/XLSX/CSV and writes a service
  canonical row WITH keys; the orchestrator then writes a SECOND canonical row
  WITHOUT keys (different generationId) and returns only reportUrl.
- Existing options reports render ONLY contracts/opportunities (PDF capped at 50).
  The adapter drops matrix/typeRollup entirely.

## The gap (precise)

1. The scan evaluates only thesis-matching strategies
   (`recommendOptionStrategies` skips defs whose theses exclude the request thesis;
   scanner fetch bands are thesis-gated too). "All strategies" is not today's behavior.
2. The reports never surface the matrix/rollup — neither direction is readable.
3. Sharded runs (every 100-symbol production schedule) produce blobs but no record:
   no canonical row, no scan-row keys → Docs shows nothing.
4. `ScanRunSummary` has `pdfKey` only — no xlsx/csv fields.

## Design

### All-strategy evaluation (no fetch/budget change)

- `StrategyRequest.evaluateAllStrategies?: boolean` (default false — every existing
  caller unchanged). When true, the engine skips ONLY the wanted-set filter, NOT
  the thesis filter: every wanted strategy is judged against the chain. The
  schedule thesis still orients `thesisAlignment` scoring; it no longer excludes.
- Fetch bands stay thesis-gated (the #1785 budget model is untouched). A strategy
  whose required expiries were not fetched builds no candidate and lands in the
  coverage block as not-evaluated, with the reason named — never silently dropped.
  The engine already ledger-skips such defs ("no contracts inside the DTE window").
- Scanner stamps `fetchedMaxDte` (the `dataMaxDte` used for the snapshot load) and
  `strategyCoverage` on the scan result; collation recomputes coverage from the
  merged matrix + the first shard's fetchedMaxDte. Coverage builder is pure:
  evaluated = union of matrix cell types (= def ids, since `candidate.type = def.id`);
  not-evaluated = wanted defs with no cell; reason = horizon when
  `requiredMaxDte > fetchedMaxDte`, else "built no candidate on the fetched chain".
- Threading: `evaluateAllStrategies: true` for SCHEDULED runs only — monolithic
  `unifiedService.execute()` call, sharded `chain.options`, feed-shard
  `scanOpportunities` call. Manual runs keep the thesis default.

### Report surfaces (both directions)

- New pure module `src/trading/optionsReportMatrix.ts`:
  `buildStrategiesByNameRows(matrix)`, `buildNamesByStrategyRows(typeRollup)`,
  `buildStrategyCoverage(matrix, wantedIds, fetchedMaxDte)`.
- PDF (portrait, existing style): sections "Strategies fit my name" (per symbol,
  top 5 passing types + count of the rest; symbols capped at 50 with an
  "... and N more" line) and "Names fit my strategy" (per strategy, symbols
  passed/evaluated + best overall; capped at 25 types), plus a coverage note.
  Rendered only when matrix data is present (manual/back-compat safe).
- XLSX: new tabs "Strategies by Name" (full cell rows) and "Names by Strategy"
  (full rollup rows); coverage rows appended to "Run Summary & Methodology".
- CSV: UNCHANGED (contracts table). Stated in the status update.
- Adapter carries matrix/typeRollup/strategyCoverage/fetchedMaxDte through to
  `OptionScreenResult` (new optional fields on the type).

### Record wiring (the #2091 core)

- `ScanRunSummary` gains `xlsxKey?`, `csvKey?` (mirroring the `pdfKey` pattern).
- `planServeJob` outcome gains `timestamp` + `symbols`.
- New helper `recordOptionsServeReport({orm, storage}, outcome)` (pure-ish,
  unit-tested with fake orm/storage): writes ONE canonical row
  (`options:<timestamp>`, body with all three keys + summary + symbols +
  withTrades + opportunities slice) and upserts the scan row with the keys
  (recordOptionsRun is timestamp-keyed, so re-recording updates, never duplicates).
  Called from the serve executor's key-adoption path, ONLY for kind === "options"
  with a timestamp present; failures warn, never fail the serve job.
- Monolithic: service return data gains pdfKey/xlsxKey/csvKey + canonicalReportId;
  orchestrator writer carries the keys and SKIPS its canonical write when the
  service already wrote one (kills the duplicate row); its recordOptionsRun gains
  the keys. `runSummaryFromScanRun` maps xlsx/csv keys (mirroring #2088).

## Out of scope (stated, not hidden)

- Far-expiry fetch widening (LEAPS/calendar far legs stay horizon-limited in this
  build; a follow-up with a budget analysis can widen bands).
- Unifying the two monolithic canonical rows' generationIds beyond the skip rule.
- CSV matrix views; manual-run behavior change; any new bindings/queues/crons.
- The two monolithic canonical rows' pre-existing duplication is reduced (skip
  rule), not fully migrated.

## Tests (TDD, red first)

- `tests/options_all_strategies_2091.test.ts`: engine all-scope evaluates a
  bearish strategy under a bullish request; default scope still thesis-skips.
- `tests/options_report_matrix_2091.test.ts`: builders exact; adapter carry-through;
  PDF valid + larger with sections; XLSX tabs + rows; CSV unchanged.
- `tests/options_chain_record_2091.test.ts`: serve outcome fields; record helper
  writes canonical + scan row once, skips non-options/without timestamp, warns on
  failure; scan-run mapper keys; monolithic return keys.
