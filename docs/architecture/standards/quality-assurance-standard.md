---
type: standards
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [ISTQB-CTFL-4, ISO-IEC-IEEE-29119, IEEE-1012, OWASP-ASVS, DORA]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Quality Assurance and Independent Verification and Validation Standard

**Owner capability:** SupraIVV (classification, selection, independence, verdict), each capability (its tests), SupraOps (execution mechanism).

## Purpose

Passing tests must mean releasable. Every test is classified by level, type, size, and integrity; selection is risk-based; verdicts name failures; the full suite proves the platform nightly.

## Standards adopted

| Standard | Role here |
|---|---|
| ISTQB CTFL v4 | Levels: component, component-integration, system, system-integration, acceptance, static. Types and techniques: functional, non-functional, equivalence, boundary, decision-table, state-transition |
| ISO/IEC/IEEE 29119 | Organizational, management, and dynamic test processes; completion verdict with named failures and waivers |
| IEEE 1012 | Verification (built right) and validation (right product); independence technical, managerial, financial; rigor scaled by integrity level |
| Industry test-size model | Small: one process, no network or database. Medium: one machine, hermetic database. Large: multi-service environment |
| OWASP ASVS and WSTG | Security type requirements and procedures; level 2 floor, level 3 high-integrity |
| DORA | Throughput and instability measured together; continuous testing feedback under ten minutes |

## Normative requirements

1. Naming grammar is machine-parseable: tests/supra/<capability>/generated|custom|hybrid/<level>/<subject>.<type>.<size>.<integrity>.test.ts, mirroring src/supra/<capability>/generated|custom|hybrid — class homes are per capability, never top-level generated/custom/hybrid folders, mirroring the capability home, where level is component, component-integration, system, system-integration, acceptance, or static, and subject is the kebab-case operation or code subject. No issue or pull-request number appears in a test filename, ever; an issue or pull-request reference lives only as a code comment where needed, and traceability (requirement, operation identity, technique) lives in the generated test catalogue. The generated segment appears only on a truly generated test carrying an @generated header naming its definition source; a generated marker without that header, or drift from the generator, fails. Flat root tests and unclassified grammar fail Policy Gate check (r). Existing flat issue-named tests convert in dedicated slices: rename to the derived capability path, convert to automated generated or mirrored tests, archive the manual original in the same pull request, and the manual census falls.
2. Classification is picked by rule: level is the widest boundary actually exercised, type is the quality proven, size is resources touched, integrity is harm if wrong (i1 routine, i2 important, i3 critical: identity, authorization, audit, payments, execution, signing). Generator defaults come from the operation definition; overrides state a reason.
3. Minimum per tier: i1 component functional plus regression for every defect fixed; i2 adds component-integration, contract tests for both doors, and data or migration tests where touched; i3 adds negative and security tests, property tests on invariants, a system-integration journey, and independent review where builder is not sole approver.
4. Whole-platform aspects are tested, not security only: functional, contract and compatibility, data integrity, performance, resilience and fault, accessibility and usability, observability emission, operability including rollback, configuration, and disabled-by-default seeds.
5. Selection: presubmit runs affected small, hermetic medium, contracts, and static pins with feedback under ten minutes and failures named; nightly runs the full suite plus large and acceptance as a real job whose failure is a named defect the next morning. One selector serves local, continuous integration, and merge queue.
6. No retry-to-green. Flaky tests are quarantined with owner and expiry, keep running non-blocking, and are fixed or deleted. Legacy unclassified tests are a shrink-only census: the count may only fall.
7. Every test belongs to exactly one of three classes, the same generated/manual-custom/hybrid model as every capability aspect: generated (derived from the capability definition by a named generator, resident in the capability generated home, `@generated` header naming generator and definition source with DO NOT EDIT, drift-checked; hand-editing fails), custom (authored judgment, resident in the capability custom home of exactly one owning capability, header naming rationale, owner, and migration target), or hybrid (generated base plus custom extension as a declared pair in the capability hybrid home through a named seam, never mixed in one file: the generated base is never edited and the custom extension consumes it through the seam). Pair rule: a hybrid test is exactly one generated base plus one custom extension sharing subject and classification grammar; a hybrid without its pair or seam, custom content inside a generated file, or a generated marker without its header fails. The generated test catalogue records provenance per test and the census reports generated/custom/hybrid split with unclassified at zero.
8. Exit verdict records named failures, skips, flakes, waivers with owner and expiry, residual defects, environment, and artifact identity. A green percentage alone is never a verdict.

## Enforcement

- Policy Gate rejects unclassified or misnamed test files and i2 or i3 operations missing their minimum test types.
- Generated test catalogue and classification census; hand registries retired.
- SupraIVV audits classification and evidence and can reject; it does not write every lane's tests.

## Evidence

- Verdict record per change and release, retained via audit and records capabilities.
- Nightly full-suite result reported by name in daily governance.
- Flake, selection-mode, and delivery metrics per capability.

## Conformance and named gaps

Today the suite is largely flat and unclassified and the full suite must be restored as a nightly job; migration pilots and mechanism slices are tracked under SupraIVV. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
