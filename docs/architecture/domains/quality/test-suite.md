# Test suite — kinds, counts, and improvement plan

Living quality record for the cfagent test suite. Counts below were
verified on `main` on 2026-12-12 (tree counted at the then-current
`main` tip); recount and update this document in any PR that changes
the suite's shape materially. The improvement plan is a plan, not a
statement of current state — each item names the evidence that proves
it done.

## What exists today

**2,578 test files** under `tests/`:

| Kind | Count | What it proves |
|---|---|---|
| Behavior tests (`.test.ts`) | 2,276 | Unit and integration behavior of services, routes, agents, pipelines, stores — run with vitest (`npm test`) |
| Client component tests (`.test.tsx`) | 302 | React UI behavior and rendering |
| Pin suite (`npm run test:pins`) | 32 files, 527 tests | Architecture and governance guards that fail the build when a rule is broken — neutrality census, thin-router inventory, D1 transaction pin, SupraHub conformance, gitops title governance. The fast gate every PR runs first |
| Workers-pool tests (`npm run test:workers`) | 0 `.test.ts` files | `vitest.workers.config.mts` exists; `tests/workers/` holds only a proof worker and one `.workers.ts` transaction proof — the runtime-true pool is effectively unpopulated |
| Flaky quarantine (`npm run test:quarantine`) | list currently empty | `tests/flaky-quarantine.json` plus its runner, so a known-flaky suite can be isolated without blocking the main run |

**Named guard families** across the suite (filename patterns; they
overlap, so they do not sum to the total): ledger 39, audit 39,
parity 31, conformance 28, pin 24, census 17, boundary 10,
inventory 6, governance 6, ratchet 3. Census and ratchet tests count
things — `sql.exec` sites, `console.*` uses, provider-brand rows —
and only let the count move one way: toward zero, or toward one home.

**CI shape:** Fast gates (typecheck + build + related tests, incl. the
blocking screener tests), the Policy Gate, nightly full-suite shards,
and advisory jobs (coverage ratchet, Playwright rendered-page
tracking — generated route universe from the one nav catalogue,
nightly all configured routes, PR related routes + critical smoke,
params/duration budget/fail-fast in `config/quality-gates.json`
`ci.playwright`, #8168) that never block the required check. The merge queue reuses shard results for an
identical tree within its dedup window instead of re-running cold.
The auto-merge bot judges the required checks by name
(`config/ci/enrollment.json` `requiredChecks`, one mechanism
`scripts/supraops/deliver/enrollment/verdict.mjs`, #8168): advisory checks
(Playwright shards, coverage) never block enrollment, and a required
check missing from the rollup fails closed.

## How we improve these tests

1. **Populate the workers pool.** Runtime-true tests for the paths
   only the Workers runtime can prove — Durable Object lifecycle,
   D1 transactions, queue delivery, alarms. Done when
   `tests/workers/` carries real `.test.ts` suites wired into CI,
   not only proofs.
2. **Quarantine with owner and expiry.** The list is empty today;
   keep it that way by rule — an entry requires a named owner lane
   and an expiry date, and expiry without a fix escalates instead of
   silently renewing. Done when the runner enforces both fields.
3. **Pin suite grows per capability home.** Every capability that
   lands in `src/supra/<capability>/` brings its barrel/alias/
   registry pins with it, so Principle 6 (one barrel, one alias map,
   one registry, no deep imports) is machine-checked per capability,
   not sampled. Done when each capability home has a pin in
   `test:pins`.
4. **Census/ratchet discipline.** Counts only move toward zero or
   one home; a PR that raises a census fixes the change to comply
   rather than amending the census. New debt classes get a census at
   introduction, not after spread. Done when every ratchet baseline
   is trending down release over release.
5. **Coverage blind spots named.** Coverage is measured (v8, per
   shard, aggregated ratchet) but advisory. Name the blind spots —
   client components, doors, error paths, coded-failure outcomes
   (SW-54) — and set floors per area before raising the global one.
   Done when the ratchet report names per-area floors.
6. **Flaky policy.** A flaky failure is diagnosed from logs and
   reproduced locally before any re-run is trusted; re-running CI
   reuses the original merge commit and never re-syncs to current
   main, so a stale-base red is fixed by a fresh push, not a re-run.
   Shard failures name the failing test in the PR record.
7. **Test ownership follows capability ownership.** As code moves
   into capability homes, its tests move with it and the owning hub
   owns the failures. No orphan suites for deprecated code beyond
   the §22 frozen-body tests, which keep running until deletion.
8. **Shard balance and speed.** Keep the four shards balanced by
   duration, not file count; the pin suite stays the fast first
   gate. Done when shard durations are within a stated band and
   `test:pins` stays in the low minutes.
