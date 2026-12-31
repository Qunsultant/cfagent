---
type: standards
hub: <hub>
owner: <lane>
status: draft
version: 0.1.0
standards: [ISTQB-CTFL-4, ISO-IEC-IEEE-29119, IEEE-1012, OWASP-ASVS]
links:
  master-entry: ../../index.md
  quality-assurance: ../../architecture/standards/quality-assurance-standard.md
  catalogue: ../../architecture/standards/standards.md
issue: "#<tracking issue>"
---

# Test Plan — <Capability / operation>

<!--
Template: docs/documentation/templates/test-plan.md
Normative standard: ../../architecture/standards/quality-assurance-standard.md
Replace every <placeholder>. "Not applicable" is stated with a reason.
-->

## Requirement and operation

- Requirement identity and business outcome:
- Operation identity (immutable) and gateway (API name, tool name):
- One schema definition location in the capability folder:
- Integrity tier: i1 routine | i2 important | i3 critical — harm if wrong:

## Classified test list

Naming: `tests/supra/<capability>/<level>/<subject>.<type>.<size>.<integrity>.test.ts`
Level = widest boundary exercised; type = quality proven; size = resources
touched; integrity = harm if wrong.

| Test file | Level | Type | Technique | Size | Integrity | Requirement |
|---|---|---|---|---|---|---|
| | component / component-integration / system / system-integration / acceptance / static | functional / security / contract / property / performance / resilience / accessibility / data / regression / static-pin | equivalence / boundary / decision-table / state-transition | small / medium / large | i1 / i2 / i3 | |

Minimum: i1 component functional + regression per defect; i2 adds
component-integration, contract (both gateway), data/migration where touched;
i3 adds negative/security, property on invariants, system-integration
journey, independent review (builder is not sole approver).

## Environment and data

- Environment (hermetic, seeded disabled-by-default, no production data):
- Test data ownership, classification, retention, cleanup:
- External services behind ports/adapters, fakes named:

## Entry criteria

- [ ] Requirement and acceptance criteria stated
- [ ] Integrity tier declared, test plan classified
- [ ] Environment and data ready, entry defects named

## Exit criteria and verdict

- Failures named: zero, or waiver with owner and expiry:
- Requirement coverage proven (not line percentage alone):
- No retry-to-green; flakes quarantined with owner and expiry or deleted:
- Evidence recorded via audit/records capabilities, linked from the issue:
- Selection: presubmit affected set result; nightly full-suite result:

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8187 -->
#CISO-bhdm — Issue #8187
