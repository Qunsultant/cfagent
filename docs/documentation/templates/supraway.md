---
type: supraway
hub: <hub or platform>
owner: <lane>
status: draft
version: 0.1.0
standards: [TOGAF-10, COBIT-2019]
links:
  master-entry: ../../index.md
  catalogue: <relative link to SupraWay catalogue entry>
  architecture: ../../architecture/<domain>/<hub>-architecture.md
  design: ../../architecture/solution/<hub>-design.md
issue: "#<tracking issue>"
---

# SupraWay — <Name>

<!--
Template: docs/documentation/templates/supraway.md
Home: docs/supra/ with the SupraWay catalogue. A SupraWay is a binding
platform way of working: rule + mechanism + enforcement. A rule without a
mechanism is a named failure.
Rules: ../../agents/document-index.md
Standards: ../standards.md
Replace every <placeholder>.
-->

## The way, in one paragraph

The rule, stated plainly, in business and technical terms. What conforming
looks like; what violating looks like.

## Problem it solves

The failure class this way prevents, with the incident/evidence that
motivated it (issue links; evidence stays on the issue).

## Scope

Where it applies (hubs, capabilities, change types) and where it does not.
Specialization (the specific problem) and generalization (platform-wide
effect).

## Mechanism

How the way is implemented once and consumed uniformly — framework/library,
registry, gate, lint, census/pin test, template, checklist. Build once,
consume uniformly: an improvement propagates to every consumer without
changing any of them.

## Enforcement

What mechanically enforces it (Policy Gate rule, CI check, census ratchet,
PR update matrix row), where that enforcement lives, and what happens on
violation. If enforcement does not yet exist, that gap is named here with
its tracking issue — never presented as enforced.

## Conformance

How a lane/hub/capability demonstrates conformance, how conformance is
measured (measured outcome, not mechanism-as-outcome), and where the
measurement is reported.

## Exceptions

How an exception is requested, who approves it, how it is recorded (ADR in
`docs/architecture/adr/<domain>/`, never flat), and when it expires.
Configurable paths behind config switches, default fail-closed, are
preferred over exceptions.

## Catalogue entry

Catalogue identifier, referencing capabilities/hubs, and the PR update
matrix row that keeps this document true (same PR or explicit no-change).

---

#<lane> — Issue #<tracking issue>

<!-- Template authored for Issue #8003 -->
#CISO-bhdm — Issue #8003
