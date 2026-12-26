---
type: blueprint
owner: CPO-dhmp
status: active
issue: "#8823"
---

# PR metadata producer — blueprint §5 producer gates

Part of the general lifecycle in
`docs/architecture/blueprints/blueprint-consumption-proof.md`
(definition → generation → consumption → proof → producer gates →
merge → legacy ratchet → security → observability/deployment).
This document defines the producer mechanism for stage 5.

## Problem

Policy Gate body checks (a) linked issue, (b) lane label,
(c) agent hashtag, (h) process documentation, (k) out of scope,
(l) reuse class + dependencies, (m3) ADD.md conformance,
(o) doc-sync relevant documents, (q) generation + decision
documentation, (r) generated-family/manual-retirement pairing are
detective: they fail hand-authored prose after the fact. PR #8825
failed exactly there — missing body lines and a sixth generated
family whose named retired manual was not in the diff.

## Mechanism

`scripts/ci/pr-metadata.mjs` generates title, body, and labels
from issue + diff:

- Input: issue number/title/body, lane, `git diff --name-status -M`
  base...head, `config/doc-sync-map.json`.
- Generated families: added/renamed-to `tests/**/*.generated.*`
  test files in the diff.
- Actual retired manuals: deleted non-generated tests plus
  rename old→generated, deduplicated. Producer fails closed
  (exit 2, named counts) when generated families outnumber actual
  retired manuals — it never fabricates a Generation line.
- Generation line pairs each generated family with one actual
  retired manual, single line, ending
  `no new manual pin/census` (checks q+r by construction).
- Relevant documents: doc-sync rules matched against touched
  code; only documents actually in the diff are named (check o);
  required-but-missing documents are reported as warnings.
- Decision documentation / process documentation impact: first
  document in the diff, or explicit `none — <reason>`.
- SupraOne identification: parsed from the issue body when
  present, otherwise generated consolidate block naming survivor.
- Labels: `lane:<lane>` + `auto-merge`; title carries `(#issue)`.

## CI/CD wiring

| Component | Trigger | Fail condition | Owner |
|---|---|---|---|
| `scripts/ci/pr-metadata.mjs` | PR creation/update (producer) | generated > actual retired; no issue | CPO builder, CFO gate |
| Policy Gate (a)(b)(c)(h)(k)(l)(m3)(o)(q)(r) | every PR | produced body regresses vs gate format | CFO |
| Generated contract `tests/supra/supraops/component/pr-metadata.generated.contract.small.i2.test.ts` | SupraOps QA every PR | planted failures pass; #8825 fixture body fails a gate regex | CPO |
| Enrollment wait-not-fail | gate completion | missing checks terminal-fail instead of pending | COO |

## Metrics

PR metadata generated % (target 100%), Policy Gate body-check
failures per PR (target 0), generated families without actual
retired manual (target 0, producer-enforced).

#CPO-dhmp — Issue #8823
