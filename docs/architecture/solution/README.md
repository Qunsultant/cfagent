# Solution architecture

Solution architecture: how a specific capability is built to conform
to the enterprise architecture and its domain architectures. One
solution document per capability. Solutions conform; foundations
constrain; standards enforce; governance controls.

## What belongs here

- One `<capability>-solution.md` per capability: structure, sequence
  and class diagrams (diagram-as-code), conformance to enterprise and
  domain architecture, and the capability's consolidated design records.

## What does not belong here

- Domain architecture (structure of a whole domain) — domain folders.
- Capability definition/ownership — `docs/supra/<cap>.md`.
- Decisions — ADR by domain. Dated evidence — survey.

## Value

Value: a builder can implement a capability without inventing
structure or diverging from enterprise/domain architecture. Consumer:
the capability's implementing lane and reviewers. Failure without it:
each capability invents its own shape and conformance is asserted, not
shown.
