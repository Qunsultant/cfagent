---
type: blueprint
owner: CPO-dhmp
status: active
issue: "#8823"
---

# PR preflight producer — anticipate the gate, fix once, push once

Companion to `blueprint-consumption-proof.md` §5 (producer gates / PR
metadata) and §17 (mechanical implementation). The Policy Gate
(`scripts/ci/policy_gate.py`) is the authoritative verifier in CI. This
producer is its anticipatory twin: it simulates the gate's constraints
locally, before push, and outputs the complete fix plan in one pass —
instead of one predicted failure per CI round-trip.

## Why: the #8825 loop

PR #8825 failed Policy Gate repeatedly, each failure predictable from the
diff: missing body lines (h)/(k)/(l)/(m3) → check (r) generated-family
pairing count → check (i) deleted manual whose titles were preserved only
in a rename-paired file (the gate credits ADDED files only) → archive
identical copy excused (i) but did not count as actual retired for (r) →
count short again. Reporting each failure after CI is the process defect;
anticipating all of them before push is the mechanism.

## What it simulates

`scripts/ci/pr-preflight.mjs` (pure `analyze()` + git CLI deriving the
fixture exactly as the gate sees it: merge-base diff `-M`, rename pairing
at 20%, tree-derived manual census, doc-sync map from base):

- Body lines: (a) linked issue, (b) lane label, (c) hashtag, (d)
  changelog fragment, (h) process documentation, (k) out of scope, (l)
  reuse class + dependencies, (m3) ADD.md conformance, (q) Generation +
  Decision documentation (named doc in diff), (o) Relevant documents.
- Generation pairing (r): generated families added/renamed vs named ∩
  actual retired manuals; shortfall named with the archive-copy warning.
- Rename-pairing simulation (i): added vs rename-paired files, exact
  title coverage as distinct multiset, fuzzy distinct assignment
  (ratio ≥ 0.55), archive pairing (identical / deprecation-header copy),
  already-archived and identical-blob allowances, batched delete-only
  commit guard (>5 unpaired).
- Census shrink (r): manual total strictly down on code/generated PRs,
  per-family never up.
- Doc-sync (o): mapped code requires mapped docs in the same diff.
- Structure: flat manual tests, mirrored QA grammar, root ratchet,
  archive `.deprecated` filename.

## Fix plan output

Every predicted failure carries a `FIX:` line: which manual to retire
into which truly-added file, archive copies needed (with the warning
that archive renames do not satisfy (r)), body lines to add verbatim.
Exit 0 predicted green, 1 predicted failures + plan, 2 cannot evaluate
(fail-closed — unknown is never green).

## Lifecycle position

Author definition → generate → consume → **preflight (this)** → push →
CI Policy Gate verifies → serial queue enroll → merge → proof journeys.
The metadata producer (`pr-metadata.mjs`, companion slice) generates the
body; preflight verifies body + diff together before either is pushed.
Definitions mirror `policy_gate.py` semantically; when the gate changes,
the planted contract
(`tests/supra/supraops/component/pr-preflight.generated.contract.small.i2.test.ts`)
must change in the same PR — drift between producer and gate is a defect
class, planted cases are its proof.
