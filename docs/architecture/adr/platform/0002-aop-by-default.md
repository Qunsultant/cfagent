# ADR 0002 — AOP by default for all work

- Formerly: ADR 0028 (flat numbering before 2026-12-20 categorization; now platform 0002, see ../README.md old-to-new mapping)

## Status

Accepted (issue #2363; owner mandate 2026-11-06: approved and mandated; promoted to the ADR record 2026-12-11).

## Context

Failure/success codes and messages were not externalized the AOP way, and
the 2026-10-27 morning cluster proved the cost at every layer (#1969):
cataloged codes surfaced different hand-written texts per channel, success
strings had no catalog at all, and audit payloads could not be read back.
The AOP fit-gap analysis (`docs/architecture/code/aop-fit-gap-analysis.md`)
scored the aspects non-uniform (logging 38/100, instrumentation 45/100,
exception handling 52/100, configuration 60/100, security 68/100,
auditing 78/100) and set a four-phase remediation roadmap (§5), now
tracked as #2847–#2850. The #1969 program delivered Phase 1 (outcome
catalog + single resolver, #2381) and Phase 2 (success catalog + audit
rendering, #2371). What remained was the policy default: whether AOP is
the rule for all new work or a per-slice choice. Owner directive
2026-10-29 (issue #2363) set the direction; owner mandate 2026-11-06
approved it.

## Decision

1. AOP is the DEFAULT for all new work. Every new slice externalizes its
   values (codes, messages, thresholds, windows, defaults) to
   configuration/catalogs. A hardcoded literal that belongs in config is
   a conformance failure.
2. No literal fallback values for configuration. Defaults live in the
   externalized surface; a failed config read fails closed with a coded
   outcome.
3. No new default surface is invented. Deployment config uses
   `wrangler.jsonc` vars / Flagship flags; codes/messages use
   `src/outcomes/outcomeCatalog.json`; runtime values use
   `src/config/environment.ts` + `createFeatureFlagPort()`.
4. Existing hardcoding is migrated slice by slice inside owning programs,
   per the migration inventory tracked under #2363. #2299 owns the
   ledger/gates for orphaned domains only.
5. The consolidated policy statement holds: design patterns (reuse before
   building), agentic design (allocation is a decision, not a default),
   and architecture standards (ADD.md as architecture of record, #488 as
   the SOLID/GRASP/GoF anchor, 15-factor as named in ADD.md) are policy,
   recorded in gitops.md §24 — the one rule home.
6. A cross-cutting policy change of this kind carries an ADR; this ADR is
   that record. It is never rewritten — a future change supersedes it
   with a new ADR.

## Consequences

- Every new slice must name its externalization surface; reviewers check
  the same conformance bar (Policy Gate check (k) + conformance pins).
- Migration slices are sequenced from the inventory, not from ad-hoc
  cleanup; orphaned domains surface in #2299 instead of staying
  ownerless.
- The 15-factor methodology is cited as named, not defined here. Its
  definition home has since landed (`docs/architecture/code/dbc-and-15-factor.md`)
  and #1449 is closed; this ADR's citation stands unchanged.

## Alternatives considered

- Per-slice opt-in AOP (rejected: the 2026-10-27 cluster proved opt-in
  re-scatters; the mandate chose default).
- Standalone cleanup program for migration (rejected: slices ride inside
  owning programs per the cross-program alignment rule; only orphaned
  domains go to #2299).
- A new default surface for all defaults (rejected: reuse before building;
  the three existing surfaces already cover deployment, codes, runtime).

## Status as of promotion (2026-12-11)

Accepted and in force (owner mandate 2026-11-06). This promotion is the
ADR's entry into the record; per decision 6 it is not rewritten — a future
change supersedes it with a new ADR. Enforcement rides the Policy Gate
check (k) and the conformance pins; the migration inventory remains
tracked under #2363 (open), with orphaned domains in #2299.
